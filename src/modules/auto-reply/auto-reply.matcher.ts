import { AutoReplyMatchType } from './entities/auto-reply-rule.entity';
import { BusinessHours } from './entities/auto-reply-settings.entity';

export interface MatchableRule {
  matchType: AutoReplyMatchType;
  keywords: string[];
}

/** Lower-case, trim and collapse whitespace so "  Price  LIST " matches "price list". */
export function normalizeText(text: string): string {
  return text.toLowerCase().replace(/\s+/g, ' ').trim();
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Does `text` match any keyword of `rule`? Matching is case-insensitive.
 * `contains` matches whole words/phrases only, so the keyword "hi" does not
 * fire on "this" or "shipping".
 */
export function ruleMatches(rule: MatchableRule, text: string): boolean {
  const normalized = normalizeText(text);
  if (!normalized) return false;

  return rule.keywords.some(rawKeyword => {
    if (rule.matchType === AutoReplyMatchType.REGEX) {
      try {
        return new RegExp(rawKeyword, 'i').test(text);
      } catch {
        return false;
      }
    }

    const keyword = normalizeText(rawKeyword);
    if (!keyword) return false;

    switch (rule.matchType) {
      case AutoReplyMatchType.EXACT:
        return normalized === keyword;
      case AutoReplyMatchType.STARTS_WITH:
        return normalized.startsWith(keyword);
      case AutoReplyMatchType.CONTAINS:
      default:
        return new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRegex(keyword)}($|[^\\p{L}\\p{N}])`, 'iu').test(normalized);
    }
  });
}

/** Returns the first rule (in the given order) that matches `text`. */
export function findMatchingRule<T extends MatchableRule>(rules: T[], text: string): T | undefined {
  return rules.find(rule => ruleMatches(rule, text));
}

export function isValidTimezone(timezone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone });
    return true;
  } catch {
    return false;
  }
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Weekday (0 = Sunday) and minutes since midnight for `date` in `timezone`. */
export function localTime(date: Date, timezone: string): { day: number; minutes: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const get = (type: string) => parts.find(part => part.type === type)?.value ?? '';
  return {
    day: WEEKDAYS.indexOf(get('weekday')),
    minutes: Number(get('hour')) * 60 + Number(get('minute')),
  };
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

/**
 * Is the business open at `date`? Hours are per weekday in the given timezone.
 * A range whose end is at or before its start (e.g. 20:00–02:00) runs past
 * midnight, so the early-morning tail is checked against the previous day.
 */
export function isWithinBusinessHours(hours: BusinessHours, timezone: string, date = new Date()): boolean {
  const { day, minutes } = localTime(date, timezone);

  const today = hours[day];
  if (today?.open) {
    const start = toMinutes(today.start);
    const end = toMinutes(today.end);
    if (end > start ? minutes >= start && minutes < end : minutes >= start) return true;
  }

  const yesterday = hours[(day + 6) % 7];
  if (yesterday?.open) {
    const start = toMinutes(yesterday.start);
    const end = toMinutes(yesterday.end);
    if (end <= start && minutes < end) return true;
  }

  return false;
}
