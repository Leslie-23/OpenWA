import { Repository } from 'typeorm';
import { HookContext, HookManager } from '../../core/hooks';
import { IncomingMessage } from '../../engine/interfaces/whatsapp-engine.interface';
import { MessageService } from '../message/message.service';
import { Message } from '../message/entities/message.entity';
import { AutoReplyService } from './auto-reply.service';
import { AutoReplyMatchType, AutoReplyRule } from './entities/auto-reply-rule.entity';
import { AutoReplySettings, DEFAULT_BUSINESS_HOURS } from './entities/auto-reply-settings.entity';
import { AutoReplyContact } from './entities/auto-reply-contact.entity';
import { AutoReplyAiService } from './auto-reply.ai';

const OPEN = new Date('2026-12-01T10:00:00Z'); // Tuesday 10:00 UTC
const CLOSED = new Date('2026-12-01T22:00:00Z');

function makeSettings(overrides: Partial<AutoReplySettings> = {}): AutoReplySettings {
  return {
    sessionId: 'sess-1',
    enabled: true,
    welcomeEnabled: true,
    welcomeMessage: 'Welcome {{name}}!',
    awayEnabled: true,
    awayMessage: "We're closed.",
    awayCooldownMinutes: 60,
    timezone: 'UTC',
    businessHours: DEFAULT_BUSINESS_HOURS,
    ignoreGroups: true,
    ...overrides,
  } as unknown as AutoReplySettings;
}

function makeMessage(overrides: Partial<IncomingMessage> = {}): IncomingMessage {
  return {
    id: 'wa-1',
    from: '233201234567@c.us',
    to: 'me@c.us',
    chatId: '233201234567@c.us',
    body: 'hello',
    type: 'text',
    timestamp: 0,
    fromMe: false,
    isGroup: false,
    contact: { pushName: 'Ama' },
    ...overrides,
  };
}

const priceRule = {
  id: 'r1',
  name: 'Price',
  matchType: AutoReplyMatchType.CONTAINS,
  keywords: ['price'],
  reply: 'Prices: ...',
  enabled: true,
  priority: 100,
} as AutoReplyRule;

describe('AutoReplyService.processMessage', () => {
  let settings: AutoReplySettings | null;
  let contact: AutoReplyContact | null;
  let hasHistory: boolean;
  let sent: string[];
  let service: AutoReplyService;
  let hookManager: { register: jest.Mock; unregister: jest.Mock };
  let ai: { reply: jest.Mock; isConfigured: jest.Mock };

  beforeEach(() => {
    settings = makeSettings();
    contact = null;
    hasHistory = false;
    sent = [];

    const settingsRepo = { findOne: jest.fn(() => Promise.resolve(settings)) };
    const ruleRepo = { find: jest.fn(() => Promise.resolve([priceRule])) };
    const contactRepo = {
      findOne: jest.fn(() => Promise.resolve(contact)),
      create: jest.fn((data: Partial<AutoReplyContact>) => ({ id: 'c1', ...data })),
      save: jest.fn((c: AutoReplyContact) => {
        contact = c;
        return Promise.resolve(c);
      }),
    };
    const messageRepo = {
      exists: jest.fn(() => Promise.resolve(hasHistory)),
      find: jest.fn(() => Promise.resolve([])),
    };
    ai = {
      reply: jest.fn(() => Promise.resolve({ text: 'AI answer', handoff: false })),
      isConfigured: jest.fn(() => true),
    };
    const messageService = {
      sendText: jest.fn((_s: string, dto: { text: string }) => {
        sent.push(dto.text);
        return Promise.resolve({ messageId: 'x', timestamp: 0 });
      }),
    };
    hookManager = { register: jest.fn(() => 'hook-1'), unregister: jest.fn() };

    service = new AutoReplyService(
      ruleRepo as unknown as Repository<AutoReplyRule>,
      settingsRepo as unknown as Repository<AutoReplySettings>,
      contactRepo as unknown as Repository<AutoReplyContact>,
      messageRepo as unknown as Repository<Message>,
      messageService as unknown as MessageService,
      hookManager as unknown as HookManager,
      ai as unknown as AutoReplyAiService,
    );
  });

  it('does nothing when disabled', async () => {
    settings = makeSettings({ enabled: false });
    await service.processMessage('sess-1', makeMessage({ body: 'price' }), OPEN);
    expect(sent).toEqual([]);
  });

  it('welcomes a brand-new contact with their name, then answers the keyword', async () => {
    await service.processMessage('sess-1', makeMessage({ body: 'what is the price' }), OPEN);
    expect(sent).toEqual(['Welcome Ama!', 'Prices: ...']);
  });

  it('does not welcome contacts with earlier message history', async () => {
    hasHistory = true;
    await service.processMessage('sess-1', makeMessage(), OPEN);
    expect(sent).toEqual([]);
  });

  it('welcomes only once', async () => {
    await service.processMessage('sess-1', makeMessage(), OPEN);
    await service.processMessage('sess-1', makeMessage({ id: 'wa-2' }), OPEN);
    expect(sent).toEqual(['Welcome Ama!']);
  });

  it('sends the away message outside hours, respecting the cooldown', async () => {
    settings = makeSettings({ welcomeEnabled: false });
    await service.processMessage('sess-1', makeMessage(), CLOSED);
    await service.processMessage('sess-1', makeMessage({ id: 'wa-2' }), new Date(CLOSED.getTime() + 30 * 60_000));
    expect(sent).toEqual(["We're closed."]);
    await service.processMessage('sess-1', makeMessage({ id: 'wa-3' }), new Date(CLOSED.getTime() + 61 * 60_000));
    expect(sent).toEqual(["We're closed.", "We're closed."]);
  });

  it('skips groups and status broadcasts by default', async () => {
    await service.processMessage('sess-1', makeMessage({ chatId: '123@g.us', isGroup: true, body: 'price' }), OPEN);
    await service.processMessage('sess-1', makeMessage({ chatId: 'status@broadcast', body: 'price' }), OPEN);
    expect(sent).toEqual([]);
  });

  it('falls back to "there" when the contact name is unknown', async () => {
    await service.processMessage('sess-1', makeMessage({ contact: undefined }), OPEN);
    expect(sent).toEqual(['Welcome there!']);
  });

  it('AI answers only when no keyword rule matches, and replaces the away message', async () => {
    settings = makeSettings({ welcomeEnabled: false, aiEnabled: true });
    await service.processMessage('sess-1', makeMessage({ body: 'price?' }), OPEN);
    expect(ai.reply).not.toHaveBeenCalled();
    await service.processMessage('sess-1', makeMessage({ id: 'wa-2', body: 'do you deliver to Kumasi?' }), CLOSED);
    expect(ai.reply).toHaveBeenCalledTimes(1);
    expect(sent).toEqual(['Prices: ...', 'AI answer']);
  });

  it('pauses the AI in a chat after a handoff', async () => {
    settings = makeSettings({ welcomeEnabled: false, awayEnabled: false, aiEnabled: true });
    ai.reply.mockResolvedValueOnce({ text: 'A team member will follow up.', handoff: true });
    await service.processMessage('sess-1', makeMessage({ body: 'I want to order' }), OPEN);
    await service.processMessage('sess-1', makeMessage({ id: 'wa-2', body: 'hello?' }), OPEN);
    expect(sent).toEqual(['A team member will follow up.']);
    expect(ai.reply).toHaveBeenCalledTimes(1);
  });

  it('keeps working when the AI call fails', async () => {
    settings = makeSettings({ aiEnabled: true });
    ai.reply.mockRejectedValueOnce(new Error('groq down'));
    await service.processMessage('sess-1', makeMessage({ body: 'question' }), CLOSED);
    expect(sent).toEqual(['Welcome Ama!', "We're closed."]);
  });

  it('hook handler never blocks the pipeline and ignores own messages', async () => {
    service.onModuleInit();
    const calls = hookManager.register.mock.calls as unknown as [
      string,
      string,
      (ctx: HookContext) => Promise<unknown>,
    ][];
    const handler = calls[0][2];
    const spy = jest.spyOn(service, 'processMessage');
    const ctx = (data: IncomingMessage) => ({ data, sessionId: 'sess-1' }) as HookContext;

    await expect(handler(ctx(makeMessage({ fromMe: true })))).resolves.toEqual({ continue: true });
    expect(spy).not.toHaveBeenCalled();

    await expect(handler(ctx(makeMessage()))).resolves.toEqual({ continue: true });
    await new Promise(resolve => setImmediate(resolve));
    expect(spy).toHaveBeenCalledTimes(1);
  });
});
