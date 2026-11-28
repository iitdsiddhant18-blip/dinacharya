/**
 * @jest-environment node
 */
import {
  buildRepeatRuleFromSpec,
  computeFirstOccurrenceOnOrAfter,
  computeNextOccurrence,
  formatRecurrenceSummary,
  formatStoredRepeatRule,
  getOccurrencesInWindow,
  parseStoredRepeatRule,
  validateRRule,
} from '@/services/recurrence-service';

function localDate(
  year: number,
  month1: number,
  day: number,
  hour = 23,
  minute = 59,
  second = 59,
  ms = 999
): number {
  return new Date(year, month1 - 1, day, hour, minute, second, ms).getTime();
}

describe('Part 3a-i: RecurrenceService (RFC 5545, edge cases & guardrails)', () => {
  // 1. Daily preset
  it('computes next daily occurrence preserving exact local all-day 23:59:59.999', () => {
    const due = localDate(2026, 11, 29);
    const next = computeNextOccurrence({
      repeatRule: 'FREQ=DAILY;INTERVAL=1',
      dueAt: due,
      completedAt: due,
      hasTime: false,
    });
    expect(next).toBe(localDate(2026, 11, 30));
  });

  // 2. Weekdays preset skips Saturday & Sunday
  it('skips weekend on weekdays rule (Friday -> Monday)', () => {
    const fri = localDate(2026, 11, 27, 9, 0, 0, 0); // Friday 09:00
    const next = computeNextOccurrence({
      repeatRule: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR;INTERVAL=1',
      dueAt: fri,
      completedAt: fri,
      hasTime: true,
    });
    expect(next).toBe(localDate(2026, 11, 30, 9, 0, 0, 0)); // Monday 09:00
  });

  // 3. Weekly multi-day custom rule
  it('computes next occurrence for custom multi-weekday rule (Mon/Wed/Fri)', () => {
    const rule = buildRepeatRuleFromSpec({
      freq: 'weekly',
      weekdays: ['MO', 'WE', 'FR'],
      interval: 1,
    });
    const mon = localDate(2026, 11, 30, 18, 30, 0, 0);
    const wed = computeNextOccurrence({
      repeatRule: rule,
      dueAt: mon,
      completedAt: mon,
      hasTime: true,
    });
    expect(wed).toBe(localDate(2026, 12, 2, 18, 30, 0, 0));
  });

  // 4. Custom monthly nth-weekday: every 2nd Tuesday
  it('handles custom monthly nth-weekday rule (every 2nd Tuesday)', () => {
    const rule = buildRepeatRuleFromSpec({
      freq: 'monthly',
      monthlyKind: 'nthWeekday',
      nthWeekday: { nth: 2, weekday: 'TU' },
    });
    const nov2ndTue = localDate(2026, 11, 10, 10, 0, 0, 0);
    const dec2ndTue = computeNextOccurrence({
      repeatRule: rule,
      dueAt: nov2ndTue,
      completedAt: nov2ndTue,
      hasTime: true,
    });
    expect(dec2ndTue).toBe(localDate(2026, 12, 8, 10, 0, 0, 0));
  });

  // 5. Last day of month across non-leap February (Jan 31 -> Feb 28 -> Mar 31 -> Apr 30)
  it('handles last day of month cleanly across non-leap February', () => {
    const rule = buildRepeatRuleFromSpec({
      freq: 'monthly',
      monthlyKind: 'lastDay',
    });
    const jan31 = localDate(2026, 1, 31);
    const feb28 = computeNextOccurrence({
      repeatRule: rule,
      dueAt: jan31,
      completedAt: jan31,
      hasTime: false,
    });
    expect(feb28).toBe(localDate(2026, 2, 28));

    const mar31 = computeNextOccurrence({
      repeatRule: rule,
      dueAt: feb28!,
      completedAt: feb28!,
      hasTime: false,
    });
    expect(mar31).toBe(localDate(2026, 3, 31));

    const apr30 = computeNextOccurrence({
      repeatRule: rule,
      dueAt: mar31!,
      completedAt: mar31!,
      hasTime: false,
    });
    expect(apr30).toBe(localDate(2026, 4, 30));
  });

  // 6. Leap year last day of month (2028: Jan 31 -> Feb 29 -> Mar 31)
  it('handles leap year February 29 on last-day-of-month recurrence', () => {
    const rule = 'FREQ=MONTHLY;BYMONTHDAY=-1;INTERVAL=1';
    const jan31_2028 = localDate(2028, 1, 31);
    const feb29_2028 = computeNextOccurrence({
      repeatRule: rule,
      dueAt: jan31_2028,
      completedAt: jan31_2028,
      hasTime: false,
    });
    expect(feb29_2028).toBe(localDate(2028, 2, 29));

    const mar31_2028 = computeNextOccurrence({
      repeatRule: rule,
      dueAt: feb29_2028!,
      completedAt: feb29_2028!,
      hasTime: false,
    });
    expect(mar31_2028).toBe(localDate(2028, 3, 31));
  });

  // 7. Plain monthly clamping on Jan 31 -> Feb 28 (non-leap) and Feb 29 (leap)
  it('clamps plain monthly Jan 31 to Feb 28 in non-leap year and Feb 29 in leap year', () => {
    const nonLeap = computeNextOccurrence({
      repeatRule: 'FREQ=MONTHLY;INTERVAL=1',
      dueAt: localDate(2026, 1, 31),
      completedAt: localDate(2026, 1, 31),
      hasTime: false,
    });
    expect(nonLeap).toBe(localDate(2026, 2, 28));

    const leap = computeNextOccurrence({
      repeatRule: 'FREQ=MONTHLY;INTERVAL=1',
      dueAt: localDate(2028, 1, 31),
      completedAt: localDate(2028, 1, 31),
      hasTime: false,
    });
    expect(leap).toBe(localDate(2028, 2, 29));
  });

  // 8. Leap-day yearly recurrence clamps Feb 29, 2028 -> Feb 28, 2029
  it('clamps yearly recurrence from leap day Feb 29, 2028 to Feb 28, 2029', () => {
    const leapDay = localDate(2028, 2, 29, 8, 0, 0, 0);
    const nextYear = computeNextOccurrence({
      repeatRule: 'FREQ=YEARLY;INTERVAL=1',
      dueAt: leapDay,
      completedAt: leapDay,
      hasTime: true,
    });
    expect(nextYear).toBe(localDate(2029, 2, 28, 8, 0, 0, 0));
  });

  // 9. Due-date mode vs Completion-date mode
  it('distinguishes due-date mode from completion-date mode when completed late', () => {
    const dueNov20 = localDate(2026, 11, 20, 7, 30, 0, 0);
    const completedNov25 = localDate(2026, 11, 25, 19, 15, 0, 0);

    const fixedRule = formatStoredRepeatRule('FREQ=DAILY;INTERVAL=3', 'due');
    const flexRule = formatStoredRepeatRule('FREQ=DAILY;INTERVAL=3', 'completion');

    const fixedNext = computeNextOccurrence({
      repeatRule: fixedRule,
      dueAt: dueNov20,
      completedAt: completedNov25,
      hasTime: true,
    });
    // Due mode: Nov 20 + 3 days = Nov 23 at 07:30
    expect(fixedNext).toBe(localDate(2026, 11, 23, 7, 30, 0, 0));

    const flexNext = computeNextOccurrence({
      repeatRule: flexRule,
      dueAt: dueNov20,
      completedAt: completedNov25,
      hasTime: true,
    });
    // Completion mode: Nov 25 + 3 days = Nov 28, preserving original 07:30 time
    expect(flexNext).toBe(localDate(2026, 11, 28, 7, 30, 0, 0));
  });

  // 10. Local wall-clock preservation for early-morning IST times (00:30 local never shifts day)
  it('preserves local wall-clock 00:30 AM across daily recurrence without UTC day shift', () => {
    const earlyMorning = localDate(2026, 11, 29, 0, 30, 0, 0);
    const next = computeNextOccurrence({
      repeatRule: 'FREQ=DAILY;INTERVAL=1',
      dueAt: earlyMorning,
      completedAt: earlyMorning,
      hasTime: true,
    });
    const d = new Date(next!);
    expect(d.getFullYear()).toBe(2026);
    expect(d.getMonth()).toBe(10); // Nov
    expect(d.getDate()).toBe(30);
    expect(d.getHours()).toBe(0);
    expect(d.getMinutes()).toBe(30);
  });

  // 11. repeatEndAt cutoff stops spawning
  it('returns null when next occurrence exceeds repeatEndAt', () => {
    const due = localDate(2026, 11, 29);
    const endAt = localDate(2026, 11, 30);
    const nextWithin = computeNextOccurrence({
      repeatRule: 'FREQ=DAILY;INTERVAL=1',
      dueAt: due,
      completedAt: due,
      hasTime: false,
      repeatEndAt: endAt,
    });
    expect(nextWithin).toBe(localDate(2026, 11, 30));

    const nextPast = computeNextOccurrence({
      repeatRule: 'FREQ=DAILY;INTERVAL=1',
      dueAt: nextWithin!,
      completedAt: nextWithin!,
      hasTime: false,
      repeatEndAt: endAt,
    });
    expect(nextPast).toBeNull();
  });

  // 12. 14-day rolling window preview for Phase 3b notification scheduling
  it('generates exact occurrences within a 14-day window respecting repeatEndAt', () => {
    const start = localDate(2026, 11, 29, 9, 0, 0, 0);
    const windowEnd = start + 14 * 24 * 60 * 60 * 1000;
    const occurrences = getOccurrencesInWindow(
      'FREQ=DAILY;INTERVAL=2',
      start,
      true,
      windowEnd
    );
    // Day 0, 2, 4, 6, 8, 10, 12, 14 -> 8 occurrences
    expect(occurrences).toHaveLength(8);
    expect(occurrences[0]).toBe(start);
    expect(occurrences[7]).toBe(localDate(2026, 12, 13, 9, 0, 0, 0));
  });

  // 13. computeFirstOccurrenceOnOrAfter anchors weekday rules accurately
  it('anchors first occurrence of a Monday rule starting on Sunday to tomorrow Monday', () => {
    const sunday = localDate(2026, 11, 29, 10, 0, 0, 0);
    const first = computeFirstOccurrenceOnOrAfter(
      'FREQ=WEEKLY;BYDAY=MO;INTERVAL=1',
      sunday,
      true,
      new Date(2026, 10, 29, 9, 0, 0, 0)
    );
    expect(first).toBe(localDate(2026, 11, 30, 9, 0, 0, 0));
  });

  // 14. Human-readable summaries
  it('formats readable labels for presets, custom rules, and completion-mode suffix', () => {
    expect(formatRecurrenceSummary('FREQ=DAILY;INTERVAL=1')).toBe('Every day');
    expect(formatRecurrenceSummary('FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR;INTERVAL=1')).toBe(
      'Every weekday'
    );
    expect(formatRecurrenceSummary('FREQ=MONTHLY;BYDAY=+2TU;INTERVAL=1')).toBe(
      'Monthly on the 2nd Tuesday'
    );
    expect(formatRecurrenceSummary('COMPLETION|FREQ=DAILY;INTERVAL=3')).toBe(
      'Every 3 days (after completion)'
    );
  });

  // 15. Negative guardrail: rejects malformed RRULE strings
  it('rejects malformed or empty RRULE strings in validateRRule and parseStoredRepeatRule', () => {
    expect(() => validateRRule('')).toThrow();
    expect(() => validateRRule('EVERY_TUESDAY_LOL')).toThrow();
    expect(() => validateRRule('FREQ=HOURLY;INTERVAL=1')).toThrow();
    expect(() => parseStoredRepeatRule('COMPLETION|NOT_A_RULE')).toThrow();
  });

  // 16. Negative guardrail: rejects invalid intervals and missing nthWeekday specs
  it('rejects zero/negative intervals and invalid custom builder inputs', () => {
    expect(() => buildRepeatRuleFromSpec({ freq: 'daily', interval: 0 })).toThrow();
    expect(() => buildRepeatRuleFromSpec({ freq: 'weekly', interval: -2 })).toThrow();
    expect(() =>
      buildRepeatRuleFromSpec({ freq: 'monthly', monthlyKind: 'nthWeekday' })
    ).toThrow('nthWeekday is required');
    expect(() =>
      buildRepeatRuleFromSpec({ freq: 'monthly', monthlyKind: 'dayOfMonth', monthDay: 32 })
    ).toThrow();
  });
});