import { BadRequestException, Injectable, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Not, Repository } from 'typeorm';
import { HookContext, HookManager, HookResult } from '../../core/hooks';
import { IncomingMessage } from '../../engine/interfaces/whatsapp-engine.interface';
import { createLogger } from '../../common/services/logger.service';
import { renderTemplate } from '../../common/utils/template-render';
import { MessageService } from '../message/message.service';
import { Message } from '../message/entities/message.entity';
import { AutoReplyMatchType, AutoReplyRule } from './entities/auto-reply-rule.entity';
import { AutoReplySettings, DEFAULT_BUSINESS_HOURS } from './entities/auto-reply-settings.entity';
import { AutoReplyContact } from './entities/auto-reply-contact.entity';
import {
  CreateAutoReplyRuleDto,
  TestAutoReplyResultDto,
  UpdateAutoReplyRuleDto,
  UpdateAutoReplySettingsDto,
} from './dto';
import { findMatchingRule, isWithinBusinessHours } from './auto-reply.matcher';

const HOOK_OWNER = 'builtin-auto-reply';
/** Chats that are never auto-replied to (status updates, channels, broadcast lists). */
const IGNORED_CHAT_SUFFIXES = ['status@broadcast', '@broadcast', '@newsletter'];
/** Message types whose `body` is the user's text (captions included). */
const TEXT_TYPES = new Set(['chat', 'text', 'image', 'video', 'document']);

export type AutoReplySettingsView = Omit<AutoReplySettings, 'session' | 'createdAt' | 'updatedAt'>;

@Injectable()
export class AutoReplyService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = createLogger('AutoReplyService');
  private hookId: string | null = null;
  /** Serialises processing per chat so a burst of messages can't double-welcome. */
  private readonly chatQueues = new Map<string, Promise<void>>();

  constructor(
    @InjectRepository(AutoReplyRule, 'data')
    private readonly ruleRepository: Repository<AutoReplyRule>,
    @InjectRepository(AutoReplySettings, 'data')
    private readonly settingsRepository: Repository<AutoReplySettings>,
    @InjectRepository(AutoReplyContact, 'data')
    private readonly contactRepository: Repository<AutoReplyContact>,
    @InjectRepository(Message, 'data')
    private readonly messageRepository: Repository<Message>,
    private readonly messageService: MessageService,
    private readonly hookManager: HookManager,
  ) {}

  onModuleInit(): void {
    this.hookId = this.hookManager.register(HOOK_OWNER, 'message:received', ctx => this.onMessageReceived(ctx), 50);
  }

  onModuleDestroy(): void {
    if (this.hookId) this.hookManager.unregister(this.hookId);
  }

  // ── Incoming message handling ─────────────────────────────────────────────

  /**
   * Hook handler. Never blocks or alters the normal pipeline (persistence,
   * webhooks, websocket): the reply work is queued and the chain continues.
   */
  private onMessageReceived(ctx: HookContext): Promise<HookResult> {
    const message = ctx.data as IncomingMessage;
    const sessionId = ctx.sessionId;
    if (sessionId && message && !message.fromMe) {
      const chatId = message.chatId || message.from;
      const key = `${sessionId}:${chatId}`;
      const previous = this.chatQueues.get(key) ?? Promise.resolve();
      const next = previous
        .then(() => this.processMessage(sessionId, message))
        .catch(err => this.logger.error(`Auto-reply failed for ${chatId}`, String(err)))
        .finally(() => {
          if (this.chatQueues.get(key) === next) this.chatQueues.delete(key);
        });
      this.chatQueues.set(key, next);
    }
    return Promise.resolve({ continue: true });
  }

  /** Decide which replies (welcome, keyword, away) a message earns and send them. */
  async processMessage(sessionId: string, message: IncomingMessage, now = new Date()): Promise<void> {
    const settings = await this.settingsRepository.findOne({ where: { sessionId } });
    if (!settings?.enabled) return;

    const chatId = message.chatId || message.from;
    if (!chatId || IGNORED_CHAT_SUFFIXES.some(suffix => chatId.endsWith(suffix))) return;
    if ((message.isGroup || chatId.endsWith('@g.us')) && settings.ignoreGroups) return;

    const { contact, isNewContact } = await this.getOrCreateContact(sessionId, chatId, message.id, now);

    const replies: string[] = [];

    if (isNewContact && settings.welcomeEnabled && settings.welcomeMessage?.trim()) {
      replies.push(settings.welcomeMessage);
    }

    if (message.body && TEXT_TYPES.has(message.type)) {
      const rules = await this.getEnabledRules(sessionId);
      const rule = findMatchingRule(rules, message.body);
      if (rule) replies.push(rule.reply);
    }

    if (settings.awayEnabled && settings.awayMessage?.trim()) {
      const open = isWithinBusinessHours(settings.businessHours, settings.timezone, now);
      const cooldownMs = settings.awayCooldownMinutes * 60_000;
      const cooledDown = !contact.lastAwayAt || now.getTime() - contact.lastAwayAt.getTime() >= cooldownMs;
      if (!open && cooledDown) {
        replies.push(settings.awayMessage);
        contact.lastAwayAt = now;
        await this.contactRepository.save(contact);
      }
    }

    const vars = {
      name: message.contact?.pushName || message.contact?.name || 'there',
      phone: (message.author || message.from || chatId).split('@')[0],
    };

    for (const reply of new Set(replies)) {
      const text = renderTemplate(reply, vars).trim();
      if (!text) continue;
      await this.messageService.sendText(sessionId, { chatId, text });
      this.logger.log('Auto-reply sent', { sessionId, chatId, action: 'auto_reply_sent' });
    }
  }

  private async getOrCreateContact(
    sessionId: string,
    chatId: string,
    currentMessageId: string,
    now: Date,
  ): Promise<{ contact: AutoReplyContact; isNewContact: boolean }> {
    const existing = await this.contactRepository.findOne({ where: { sessionId, chatId } });
    if (existing) return { contact: existing, isNewContact: false };

    // Customers who wrote before auto-reply was enabled are not "new". Exclude
    // the current message, which the session pipeline may have already saved.
    const hasHistory = await this.messageRepository.exists({
      where: { sessionId, chatId, waMessageId: Not(currentMessageId) },
    });

    const contact = await this.contactRepository.save(
      this.contactRepository.create({ sessionId, chatId, firstSeenAt: now, lastAwayAt: null }),
    );
    return { contact, isNewContact: !hasHistory };
  }

  private getEnabledRules(sessionId: string): Promise<AutoReplyRule[]> {
    return this.ruleRepository.find({
      where: { sessionId, enabled: true },
      order: { priority: 'ASC', createdAt: 'ASC' },
    });
  }

  // ── Settings ──────────────────────────────────────────────────────────────

  async getSettings(sessionId: string): Promise<AutoReplySettingsView> {
    const settings = await this.settingsRepository.findOne({ where: { sessionId } });
    if (settings) return this.toView(settings);
    return {
      sessionId,
      enabled: false,
      welcomeEnabled: false,
      welcomeMessage: null,
      awayEnabled: false,
      awayMessage: null,
      awayCooldownMinutes: 240,
      timezone: 'UTC',
      businessHours: DEFAULT_BUSINESS_HOURS,
      ignoreGroups: true,
    };
  }

  async updateSettings(sessionId: string, dto: UpdateAutoReplySettingsDto): Promise<AutoReplySettingsView> {
    const current = await this.getSettings(sessionId);
    const merged = { ...current };
    for (const [key, value] of Object.entries(dto)) {
      if (value !== undefined) (merged as Record<string, unknown>)[key] = value;
    }
    if (merged.businessHours) {
      merged.businessHours = merged.businessHours.map(({ open, start, end }) => ({ open, start, end }));
    }
    const saved = await this.settingsRepository.save(this.settingsRepository.create(merged));
    this.logger.log('Auto-reply settings updated', { sessionId, enabled: saved.enabled });
    return this.toView(saved);
  }

  private toView(s: AutoReplySettings): AutoReplySettingsView {
    return {
      sessionId: s.sessionId,
      enabled: s.enabled,
      welcomeEnabled: s.welcomeEnabled,
      welcomeMessage: s.welcomeMessage,
      awayEnabled: s.awayEnabled,
      awayMessage: s.awayMessage,
      awayCooldownMinutes: s.awayCooldownMinutes,
      timezone: s.timezone,
      businessHours: s.businessHours,
      ignoreGroups: s.ignoreGroups,
    };
  }

  // ── Rules ─────────────────────────────────────────────────────────────────

  findRules(sessionId: string): Promise<AutoReplyRule[]> {
    return this.ruleRepository.find({ where: { sessionId }, order: { priority: 'ASC', createdAt: 'ASC' } });
  }

  async findRule(sessionId: string, id: string): Promise<AutoReplyRule> {
    const rule = await this.ruleRepository.findOne({ where: { id, sessionId } });
    if (!rule) throw new NotFoundException(`Auto-reply rule with id '${id}' not found`);
    return rule;
  }

  async createRule(sessionId: string, dto: CreateAutoReplyRuleDto): Promise<AutoReplyRule> {
    const matchType = dto.matchType ?? AutoReplyMatchType.CONTAINS;
    const keywords = this.cleanKeywords(dto.keywords, matchType);
    const rule = await this.ruleRepository.save(
      this.ruleRepository.create({
        sessionId,
        name: dto.name.trim(),
        matchType,
        keywords,
        reply: dto.reply,
        enabled: dto.enabled ?? true,
        priority: dto.priority ?? 100,
      }),
    );
    this.logger.log('Auto-reply rule created', { sessionId, ruleId: rule.id });
    return rule;
  }

  async updateRule(sessionId: string, id: string, dto: UpdateAutoReplyRuleDto): Promise<AutoReplyRule> {
    const rule = await this.findRule(sessionId, id);
    if (dto.name !== undefined) rule.name = dto.name.trim();
    if (dto.matchType !== undefined) rule.matchType = dto.matchType;
    if (dto.reply !== undefined) rule.reply = dto.reply;
    if (dto.enabled !== undefined) rule.enabled = dto.enabled;
    if (dto.priority !== undefined) rule.priority = dto.priority;
    rule.keywords = this.cleanKeywords(dto.keywords ?? rule.keywords, rule.matchType);
    return this.ruleRepository.save(rule);
  }

  async deleteRule(sessionId: string, id: string): Promise<void> {
    const rule = await this.findRule(sessionId, id);
    await this.ruleRepository.remove(rule);
    this.logger.log('Auto-reply rule deleted', { sessionId, ruleId: id });
  }

  private cleanKeywords(keywords: string[], matchType: AutoReplyMatchType): string[] {
    const cleaned = Array.from(new Set(keywords.map(k => k.trim()).filter(Boolean)));
    if (cleaned.length === 0) throw new BadRequestException('At least one keyword is required');
    if (matchType === AutoReplyMatchType.REGEX) {
      for (const pattern of cleaned) {
        try {
          new RegExp(pattern, 'i');
        } catch {
          throw new BadRequestException(`Invalid regular expression: ${pattern}`);
        }
      }
    }
    return cleaned;
  }

  // ── Dry run ───────────────────────────────────────────────────────────────

  /** Which rule would answer `text` right now, without sending anything. */
  async test(sessionId: string, text: string): Promise<TestAutoReplyResultDto> {
    const settings = await this.getSettings(sessionId);
    const rule = findMatchingRule(await this.getEnabledRules(sessionId), text);
    return {
      ruleId: rule?.id ?? null,
      ruleName: rule?.name ?? null,
      reply: rule?.reply ?? null,
      isOpen: isWithinBusinessHours(settings.businessHours, settings.timezone),
    };
  }
}
