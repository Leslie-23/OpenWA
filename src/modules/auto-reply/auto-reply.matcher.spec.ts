import { AutoReplyMatchType } from './entities/auto-reply-rule.entity';
import { DEFAULT_BUSINESS_HOURS } from './entities/auto-reply-settings.entity';
import { findMatchingRule, isValidTimezone, isWithinBusinessHours, ruleMatches } from './auto-reply.matcher';

const rule = (matchType: AutoReplyMatchType, keywords: string[]) => ({ matchType, keywords });

describe('ruleMatches', () => {
  it('contains: matches whole words case-insensitively', () => {
    const r = rule(AutoReplyMatchType.CONTAINS, ['price', 'how much']);
    expect(ruleMatches(r, 'What is the PRICE?')).toBe(true);
    expect(ruleMatches(r, 'How   much for 2?')).toBe(true);
    expect(ruleMatches(r, 'priceless')).toBe(false);
  });

  it('contains: short keywords do not fire inside other words', () => {
    const r = rule(AutoReplyMatchType.CONTAINS, ['hi']);
    expect(ruleMatches(r, 'hi there')).toBe(true);
    expect(ruleMatches(r, 'what is shipping like')).toBe(false);
  });

  it('contains: handles accented / non-latin text', () => {
    expect(ruleMatches(rule(AutoReplyMatchType.CONTAINS, ['café']), 'Is the café open?')).toBe(true);
  });

  it('exact and startsWith', () => {
    expect(ruleMatches(rule(AutoReplyMatchType.EXACT, ['menu']), ' Menu ')).toBe(true);
    expect(ruleMatches(rule(AutoReplyMatchType.EXACT, ['menu']), 'menu please')).toBe(false);
    expect(ruleMatches(rule(AutoReplyMatchType.STARTS_WITH, ['order']), 'Order #123 status?')).toBe(true);
    expect(ruleMatches(rule(AutoReplyMatchType.STARTS_WITH, ['order']), 'my order')).toBe(false);
  });

  it('regex, ignoring invalid patterns', () => {
    expect(ruleMatches(rule(AutoReplyMatchType.REGEX, ['^order\\s*#?\\d+']), 'ORDER #42')).toBe(true);
    expect(ruleMatches(rule(AutoReplyMatchType.REGEX, ['(']), 'anything')).toBe(false);
  });

  it('findMatchingRule returns the first match in order', () => {
    const rules = [
      { id: 'a', ...rule(AutoReplyMatchType.CONTAINS, ['delivery']) },
      { id: 'b', ...rule(AutoReplyMatchType.CONTAINS, ['price']) },
    ];
    expect(findMatchingRule(rules, 'price of delivery')?.id).toBe('a');
    expect(findMatchingRule(rules, 'hello')).toBeUndefined();
  });
});

describe('isWithinBusinessHours', () => {
  // 2026-12-01 is a Tuesday.
  const tue = (utcHHmm: string) => new Date(`2026-12-01T${utcHHmm}:00Z`);

  it('uses the configured timezone', () => {
    expect(isWithinBusinessHours(DEFAULT_BUSINESS_HOURS, 'UTC', tue('10:00'))).toBe(true);
    expect(isWithinBusinessHours(DEFAULT_BUSINESS_HOURS, 'UTC', tue('17:00'))).toBe(false);
    expect(isWithinBusinessHours(DEFAULT_BUSINESS_HOURS, 'UTC', tue('08:59'))).toBe(false);
    // 07:30 UTC is 09:30 in Johannesburg (UTC+2)
    expect(isWithinBusinessHours(DEFAULT_BUSINESS_HOURS, 'Africa/Johannesburg', tue('07:30'))).toBe(true);
  });

  it('closed days are always closed', () => {
    const sunday = new Date('2026-11-29T12:00:00Z');
    expect(isWithinBusinessHours(DEFAULT_BUSINESS_HOURS, 'UTC', sunday)).toBe(false);
  });

  it('supports ranges past midnight', () => {
    const hours = DEFAULT_BUSINESS_HOURS.map(() => ({ open: false, start: '00:00', end: '00:00' }));
    hours[1] = { open: true, start: '20:00', end: '02:00' }; // Monday night
    expect(isWithinBusinessHours(hours, 'UTC', new Date('2026-11-30T22:00:00Z'))).toBe(true); // Mon 22:00
    expect(isWithinBusinessHours(hours, 'UTC', tue('01:30'))).toBe(true); // Tue 01:30
    expect(isWithinBusinessHours(hours, 'UTC', tue('02:30'))).toBe(false);
  });

  it('validates timezones', () => {
    expect(isValidTimezone('Africa/Accra')).toBe(true);
    expect(isValidTimezone('Mars/Base')).toBe(false);
  });
});
