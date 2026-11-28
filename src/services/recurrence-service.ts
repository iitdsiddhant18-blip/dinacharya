import { RRule, type Options, type Weekday } from 'rrule';

export type RepeatMode = 'due' | 'completion';
export type RecurrenceFrequency = 'daily' | 'weekly' | 'monthly' | 'yearly';
export type WeekdayCode = 'MO' | 'TU' | 'WE' | 'TH' | 'FR' | 'SA' | 'SU';
export type MonthlyRuleKind = 'dayOfMonth' | 'lastDay' | 'nthWeekday';

export interface ParsedStoredRepeatRule {
  rrule: string;
  mode: RepeatMode;
}

export interface CustomRecurrenceSpec {
  freq: RecurrenceFrequency;
  interval?: number;
  mode?: RepeatMode;
  weekdays?: readonly WeekdayCode[];
  monthlyKind?: MonthlyRuleKind;
  monthDay?: number;
  nthWeekday?: {
    nth: 1 | 2 | 3 | 4 | -1;
    weekday: WeekdayCode;
  };
}

export interface NextOccurrenceParams {
  repeatRule: string;
  dueAt: number | null;
  completedAt: number;
  hasTime: boolean;
  repeatEndAt?: number | null;
}

const COMPLETION_PREFIX = 'COMPLETION|';

const WEEKDAY_MAP: Record<WeekdayCode, Weekday> = {
  MO: RRule.MO,
  TU: RRule.TU,
  WE: RRule.WE,
  TH: RRule.TH,
  FR: RRule.FR,
  SA: RRule.SA,
  SU: RRule.SU,
};

const WEEKDAY_LABELS: Record<WeekdayCode, string> = {
  MO: 'Mon',
  TU: 'Tue',
  WE: 'Wed',
  TH: 'Thu',
  FR: 'Fri',
  SA: 'Sat',
  SU: 'Sun',
};

const WEEKDAY_FULL_LABELS: Record<WeekdayCode, string> = {
  MO: 'Monday',
  TU: 'Tuesday',
  WE: 'Wednesday',
  TH: 'Thursday',
  FR: 'Friday',
  SA: 'Saturday',
  SU: 'Sunday',
};

const NTH_LABELS: Record<number, string> = {
  1: '1st',
  2: '2nd',
  3: '3rd',
  4: '4th',
  [-1]: 'last',
};

export const RECURRENCE_PRESETS = [
  { key: 'daily', label: 'Daily', rrule: 'FREQ=DAILY;INTERVAL=1' },
  {
    key: 'weekdays',
    label: 'Weekdays (Mon–Fri)',
    rrule: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR;INTERVAL=1',
  },
  { key: 'weekly', label: 'Weekly', rrule: 'FREQ=WEEKLY;INTERVAL=1' },
  { key: 'monthly', label: 'Monthly', rrule: 'FREQ=MONTHLY;INTERVAL=1' },
  {
    key: 'lastDayOfMonth',
    label: 'Last day of month',
    rrule: 'FREQ=MONTHLY;BYMONTHDAY=-1;INTERVAL=1',
  },
  { key: 'yearly', label: 'Yearly', rrule: 'FREQ=YEARLY;INTERVAL=1' },
] as const;

function daysInMonth(year: number, monthIndex0: number): number {
  return new Date(year, monthIndex0 + 1, 0).getDate();
}

function toFloatingUtc(local: Date): Date {
  return new Date(
    Date.UTC(
      local.getFullYear(),
      local.getMonth(),
      local.getDate(),
      local.getHours(),
      local.getMinutes(),
      local.getSeconds(),
      0
    )
  );
}

function fromFloatingUtc(utcDate: Date, hasTime: boolean): Date {
  if (!hasTime) {
    return new Date(
      utcDate.getUTCFullYear(),
      utcDate.getUTCMonth(),
      utcDate.getUTCDate(),
      23,
      59,
      59,
      999
    );
  }
  return new Date(
    utcDate.getUTCFullYear(),
    utcDate.getUTCMonth(),
    utcDate.getUTCDate(),
    utcDate.getUTCHours(),
    utcDate.getUTCMinutes(),
    0,
    0
  );
}

function normalizeAnchorLocalDate(
  sourceMs: number,
  hasTime: boolean,
  timeSourceMs?: number | null
): Date {
  const base = new Date(sourceMs);
  if (!hasTime) {
    return new Date(
      base.getFullYear(),
      base.getMonth(),
      base.getDate(),
      23,
      59,
      59,
      999
    );
  }
  const timeSrc = timeSourceMs != null ? new Date(timeSourceMs) : base;
  return new Date(
    base.getFullYear(),
    base.getMonth(),
    base.getDate(),
    timeSrc.getHours(),
    timeSrc.getMinutes(),
    0,
    0
  );
}

export function validateRRule(rawRule: string): Partial<Options> {
  const clean = rawRule.trim().replace(/^RRULE:/i, '');
  if (!clean || !/FREQ=(DAILY|WEEKLY|MONTHLY|YEARLY)/i.test(clean)) {
    throw new Error(`Invalid RRULE string: "${rawRule}"`);
  }

  const parsed = RRule.parseString(clean);
  if (parsed.freq === undefined) {
    throw new Error(`Invalid RRULE frequency: "${rawRule}"`);
  }
  if (
    parsed.interval !== undefined &&
    (!Number.isInteger(parsed.interval) || parsed.interval < 1)
  ) {
    throw new Error('Recurrence interval must be a positive integer');
  }

  // Verify RRule instantiates cleanly
  new RRule({
    ...parsed,
    dtstart: new Date(Date.UTC(2026, 0, 1, 9, 0, 0)),
  });

  return parsed;
}

export function parseStoredRepeatRule(
  stored: string | null | undefined
): ParsedStoredRepeatRule | null {
  if (!stored) return null;
  const trimmed = stored.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith(COMPLETION_PREFIX)) {
    const pureRule = trimmed.slice(COMPLETION_PREFIX.length).trim();
    validateRRule(pureRule);
    return { rrule: pureRule.replace(/^RRULE:/i, ''), mode: 'completion' };
  }

  validateRRule(trimmed);
  return { rrule: trimmed.replace(/^RRULE:/i, ''), mode: 'due' };
}

export function formatStoredRepeatRule(
  rawRule: string,
  mode: RepeatMode = 'due'
): string {
  const clean = rawRule.trim().replace(/^RRULE:/i, '');
  validateRRule(clean);
  return mode === 'completion' ? `${COMPLETION_PREFIX}${clean}` : clean;
}

export function buildRepeatRuleFromSpec(spec: CustomRecurrenceSpec): string {
  const interval = spec.interval ?? 1;
  if (!Number.isInteger(interval) || interval < 1 || interval > 365) {
    throw new Error('Recurrence interval must be an integer between 1 and 365');
  }

  const mode: RepeatMode = spec.mode ?? 'due';
  const parts: string[] = [`FREQ=${spec.freq.toUpperCase()}`];

  if (spec.freq === 'weekly' && spec.weekdays && spec.weekdays.length > 0) {
    const uniqueDays = Array.from(new Set(spec.weekdays));
    for (const day of uniqueDays) {
      if (!(day in WEEKDAY_MAP)) {
        throw new Error(`Invalid weekday code: ${day}`);
      }
    }
    parts.push(`BYDAY=${uniqueDays.join(',')}`);
  }

  if (spec.freq === 'monthly') {
    const kind = spec.monthlyKind ?? 'dayOfMonth';
    if (kind === 'lastDay') {
      parts.push('BYMONTHDAY=-1');
    } else if (kind === 'nthWeekday') {
      if (!spec.nthWeekday) {
        throw new Error('nthWeekday is required for monthly nth-weekday rules');
      }
      const { nth, weekday } = spec.nthWeekday;
      if (![1, 2, 3, 4, -1].includes(nth) || !(weekday in WEEKDAY_MAP)) {
        throw new Error('Invalid nthWeekday specification');
      }
      const prefix = nth > 0 ? `+${nth}` : `${nth}`;
      parts.push(`BYDAY=${prefix}${weekday}`);
    } else if (spec.monthDay !== undefined) {
      if (!Number.isInteger(spec.monthDay) || spec.monthDay < 1 || spec.monthDay > 31) {
        throw new Error('monthDay must be an integer between 1 and 31');
      }
      parts.push(`BYMONTHDAY=${spec.monthDay}`);
    }
  }

  parts.push(`INTERVAL=${interval}`);
  return formatStoredRepeatRule(parts.join(';'), mode);
}

function advanceOneStepLocal(
  anchorLocal: Date,
  parsed: Partial<Options>,
  hasTime: boolean
): Date | null {
  const interval = parsed.interval ?? 1;

  // Plain monthly (no BYMONTHDAY / BYDAY): clamp day to target month's last day
  if (
    parsed.freq === RRule.MONTHLY &&
    !parsed.bymonthday &&
    !parsed.byweekday
  ) {
    const targetTotalMonths =
      anchorLocal.getFullYear() * 12 + anchorLocal.getMonth() + interval;
    const targetYear = Math.floor(targetTotalMonths / 12);
    const targetMonth = targetTotalMonths % 12;
    const clampedDay = Math.min(
      anchorLocal.getDate(),
      daysInMonth(targetYear, targetMonth)
    );
    return hasTime
      ? new Date(
          targetYear,
          targetMonth,
          clampedDay,
          anchorLocal.getHours(),
          anchorLocal.getMinutes(),
          0,
          0
        )
      : new Date(targetYear, targetMonth, clampedDay, 23, 59, 59, 999);
  }

  // Plain yearly (no BYMONTH / BYMONTHDAY / BYDAY): clamp Feb 29 -> Feb 28 in non-leap years
  if (
    parsed.freq === RRule.YEARLY &&
    !parsed.bymonth &&
    !parsed.bymonthday &&
    !parsed.byweekday
  ) {
    const targetYear = anchorLocal.getFullYear() + interval;
    const targetMonth = anchorLocal.getMonth();
    const clampedDay = Math.min(
      anchorLocal.getDate(),
      daysInMonth(targetYear, targetMonth)
    );
    return hasTime
      ? new Date(
          targetYear,
          targetMonth,
          clampedDay,
          anchorLocal.getHours(),
          anchorLocal.getMinutes(),
          0,
          0
        )
      : new Date(targetYear, targetMonth, clampedDay, 23, 59, 59, 999);
  }

  const dtstartUtc = toFloatingUtc(anchorLocal);
  const rule = new RRule({
    ...parsed,
    dtstart: dtstartUtc,
  });

  const nextUtc = rule.after(dtstartUtc, false);
  if (!nextUtc) {
    return null;
  }

  return fromFloatingUtc(nextUtc, hasTime);
}

/**
 * Computes the next dueAt timestamp (ms) for a completed recurring task.
 * Returns null if the recurrence has ended (e.g. next dueAt exceeds repeatEndAt).
 */
export function computeNextOccurrence(params: NextOccurrenceParams): number | null {
  const stored = parseStoredRepeatRule(params.repeatRule);
  if (!stored) {
    throw new Error('Cannot compute next occurrence without a valid repeatRule');
  }

  const parsed = validateRRule(stored.rrule);

  const anchorLocal =
    stored.mode === 'completion'
      ? normalizeAnchorLocalDate(
          params.completedAt,
          params.hasTime,
          params.dueAt
        )
      : normalizeAnchorLocalDate(
          params.dueAt ?? params.completedAt,
          params.hasTime
        );

  const nextLocal = advanceOneStepLocal(anchorLocal, parsed, params.hasTime);
  if (!nextLocal) {
    return null;
  }

  const nextMs = nextLocal.getTime();
  if (params.repeatEndAt != null && nextMs > params.repeatEndAt) {
    return null;
  }

  return nextMs;
}

/**
 * Finds the first matching occurrence on or after `referenceMs` (used when a user creates
 * a recurring task via natural language like "Standup every Monday 9am" without an explicit date).
 */
export function computeFirstOccurrenceOnOrAfter(
  repeatRule: string,
  referenceMs: number,
  hasTime: boolean,
  timePart?: Date | null
): number {
  const stored = parseStoredRepeatRule(repeatRule);
  if (!stored) {
    throw new Error('Invalid repeatRule');
  }

  const parsed = validateRRule(stored.rrule);
  const refDate = new Date(referenceMs);

  const candidateStart = hasTime
    ? new Date(
        refDate.getFullYear(),
        refDate.getMonth(),
        refDate.getDate(),
        timePart ? timePart.getHours() : refDate.getHours(),
        timePart ? timePart.getMinutes() : refDate.getMinutes(),
        0,
        0
      )
    : new Date(
        refDate.getFullYear(),
        refDate.getMonth(),
        refDate.getDate(),
        23,
        59,
        59,
        999
      );

  // If no specific BYDAY/BYMONTHDAY constraint exists, start on today (or tomorrow if timed & already passed)
  if (!parsed.byweekday && !parsed.bymonthday) {
    if (hasTime && candidateStart.getTime() < referenceMs) {
      const tomorrow = new Date(candidateStart);
      tomorrow.setDate(tomorrow.getDate() + 1);
      return tomorrow.getTime();
    }
    return candidateStart.getTime();
  }

  // Start RRule search from the start of the current month so nth-weekday / BYDAY match cleanly
  const searchOriginLocal = new Date(
    refDate.getFullYear(),
    refDate.getMonth(),
    1,
    candidateStart.getHours(),
    candidateStart.getMinutes(),
    hasTime ? 0 : 59,
    0
  );

  const rule = new RRule({
    ...parsed,
    dtstart: toFloatingUtc(searchOriginLocal),
  });

  const floorUtc = toFloatingUtc(
    hasTime && candidateStart.getTime() < referenceMs
      ? new Date(referenceMs)
      : candidateStart
  );

  const matchedUtc = rule.after(floorUtc, true);
  if (!matchedUtc) {
    return candidateStart.getTime();
  }

  return fromFloatingUtc(matchedUtc, hasTime).getTime();
}

/**
 * Generates up to `maxCount` upcoming due timestamps within [startDueAt, windowEndMs].
 * Used for recurrence previews and Phase 3b's rolling 14-day notification scheduling.
 */
export function getOccurrencesInWindow(
  repeatRule: string,
  startDueAt: number,
  hasTime: boolean,
  windowEndMs: number,
  repeatEndAt: number | null = null,
  maxCount: number = 30
): number[] {
  const effectiveEnd =
    repeatEndAt != null ? Math.min(windowEndMs, repeatEndAt) : windowEndMs;
  if (startDueAt > effectiveEnd || maxCount <= 0) {
    return [];
  }

  const occurrences: number[] = [startDueAt];
  let cursor = startDueAt;

  while (occurrences.length < maxCount) {
    const next = computeNextOccurrence({
      repeatRule,
      dueAt: cursor,
      completedAt: cursor,
      hasTime,
      repeatEndAt: effectiveEnd,
    });
    if (next === null || next > effectiveEnd || next <= cursor) {
      break;
    }
    occurrences.push(next);
    cursor = next;
  }

  return occurrences;
}

export function formatRecurrenceSummary(storedRule: string | null | undefined): string {
  const stored = parseStoredRepeatRule(storedRule);
  if (!stored) return 'Does not repeat';

  const rule = stored.rrule.toUpperCase();
  const suffix = stored.mode === 'completion' ? ' (after completion)' : '';

  const intervalMatch = rule.match(/INTERVAL=(\d+)/);
  const interval = intervalMatch ? Number(intervalMatch[1]) : 1;

  if (rule.includes('FREQ=DAILY')) {
    return `${interval === 1 ? 'Every day' : `Every ${interval} days`}${suffix}`;
  }

  if (rule.includes('FREQ=WEEKLY')) {
    const byDayMatch = rule.match(/BYDAY=([A-Z,]+)/);
    if (byDayMatch) {
      const days = byDayMatch[1].split(',') as WeekdayCode[];
      if (
        interval === 1 &&
        days.length === 5 &&
        ['MO', 'TU', 'WE', 'TH', 'FR'].every((d) => days.includes(d as WeekdayCode))
      ) {
        return `Every weekday${suffix}`;
      }
      if (
        interval === 1 &&
        days.length === 2 &&
        days.includes('SA') &&
        days.includes('SU')
      ) {
        return `Every weekend${suffix}`;
      }
      const dayText = days.map((d) => WEEKDAY_LABELS[d] ?? d).join(', ');
      return `${interval === 1 ? 'Weekly' : `Every ${interval} weeks`} on ${dayText}${suffix}`;
    }
    return `${interval === 1 ? 'Every week' : `Every ${interval} weeks`}${suffix}`;
  }

  if (rule.includes('FREQ=MONTHLY')) {
    if (rule.includes('BYMONTHDAY=-1')) {
      return `${interval === 1 ? 'Last day of every month' : `Last day every ${interval} months`}${suffix}`;
    }
    const nthMatch = rule.match(/BYDAY=([+-]?\d+)(MO|TU|WE|TH|FR|SA|SU)/);
    if (nthMatch) {
      const nth = Number(nthMatch[1]);
      const day = nthMatch[2] as WeekdayCode;
      const nthLabel = NTH_LABELS[nth] ?? `${nth}th`;
      const dayName = WEEKDAY_FULL_LABELS[day];
      return `${interval === 1 ? 'Monthly' : `Every ${interval} months`} on the ${nthLabel} ${dayName}${suffix}`;
    }
    const mdMatch = rule.match(/BYMONTHDAY=(\d+)/);
    if (mdMatch) {
      return `${interval === 1 ? 'Monthly' : `Every ${interval} months`} on day ${mdMatch[1]}${suffix}`;
    }
    return `${interval === 1 ? 'Every month' : `Every ${interval} months`}${suffix}`;
  }

  if (rule.includes('FREQ=YEARLY')) {
    return `${interval === 1 ? 'Every year' : `Every ${interval} years`}${suffix}`;
  }

  return `Repeats${suffix}`;
}