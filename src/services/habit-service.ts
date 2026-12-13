import type { WeekStartDay } from '@/repositories/settings-repo';
import type { WeekdayCode } from '@/services/recurrence-service';

export const MAX_HABIT_NAME_LENGTH = 80;
export const DEFAULT_HEATMAP_WEEKS = 12;
export const DEFAULT_WEEKLY_FREEZE_LIMIT = 1;

export type HabitScheduleKind = 'daily' | 'weekdays' | 'custom';
export type HabitLogStatus = 'done' | 'freeze';

export interface HabitScheduleSpec {
  kind: HabitScheduleKind;
  weekdays?: readonly WeekdayCode[];
}

export interface HabitLogEntry {
  dateKey: string; // YYYY-MM-DD local
  status: HabitLogStatus;
  count?: number;
}

export interface HabitStreakSummary {
  currentStreak: number;
  bestStreak: number;
  totalCompletions: number;
  freezesUsedInWindow: number;
  completedToday: boolean;
  frozenToday: boolean;
  isDueToday: boolean;
  completionRate30d: number; // 0..1
}

export type HeatmapCellStatus =
  | 'done'
  | 'freeze'
  | 'missed'
  | 'pending'
  | 'unscheduled'
  | 'future';

export interface HeatmapCell {
  dateKey: string;
  weekIndex: number; // 0 .. weeks - 1
  dayRow: number; // 0 .. 6
  status: HeatmapCellStatus;
  level: 0 | 1 | 2 | 3 | 4;
}

const DATE_KEY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const JS_DOW_TO_CODE: readonly WeekdayCode[] = [
  'SU',
  'MO',
  'TU',
  'WE',
  'TH',
  'FR',
  'SA',
];

export const HABIT_COLOR_SWATCHES = [
  '#74B49B', // Botanical Mint
  '#FF5D22', // Vibrant Tangerine
  '#7D8871', // Sage Olive
  '#B87D4B', // Warm Terracotta
  '#5A7D8C', // Slate Teal
  '#8C6B7A', // Muted Plum
] as const;

export const HABIT_ICON_NAMES = [
  'flame',
  'droplets',
  'dumbbell',
  'book-open',
  'brain',
  'moon',
  'sun',
  'footprints',
  'heart',
  'code',
  'leaf',
  'sparkles',
] as const;

export function isValidDateKey(dateKey: string): boolean {
  const match = DATE_KEY_REGEX.exec(dateKey);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const check = new Date(year, month - 1, day, 12, 0, 0, 0);
  return (
    check.getFullYear() === year &&
    check.getMonth() === month - 1 &&
    check.getDate() === day
  );
}

export function toLocalDateKey(msOrDate: number | Date): string {
  const d = typeof msOrDate === 'number' ? new Date(msOrDate) : msOrDate;
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseLocalDateKey(dateKey: string): Date {
  if (!isValidDateKey(dateKey)) {
    throw new Error(`Invalid local dateKey: "${dateKey}"`);
  }
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, m - 1, d, 12, 0, 0, 0);
}

export function shiftDateKey(dateKey: string, deltaDays: number): string {
  const base = parseLocalDateKey(dateKey);
  base.setDate(base.getDate() + deltaDays);
  return toLocalDateKey(base);
}

export function getWeekdayCodeForDateKey(dateKey: string): WeekdayCode {
  return JS_DOW_TO_CODE[parseLocalDateKey(dateKey).getDay()];
}

export function getIsoWeekRange(dateKey: string): { startKey: string; endKey: string } {
  const d = parseLocalDateKey(dateKey);
  const offsetFromMonday = (d.getDay() + 6) % 7;
  const start = new Date(d);
  start.setDate(start.getDate() - offsetFromMonday);
  const end = new Date(start);
  end.setDate(end.getDate() + 6);
  return {
    startKey: toLocalDateKey(start),
    endKey: toLocalDateKey(end),
  };
}

export function isHabitScheduledOnDate(
  schedule: HabitScheduleSpec,
  dateKey: string
): boolean {
  const code = getWeekdayCodeForDateKey(dateKey);
  if (schedule.kind === 'daily') {
    return true;
  }
  if (schedule.kind === 'weekdays') {
    return code !== 'SA' && code !== 'SU';
  }
  const days = schedule.weekdays ?? [];
  if (days.length === 0) {
    return true;
  }
  return days.includes(code);
}

export function serializeHabitSchedule(schedule: HabitScheduleSpec): string {
  if (schedule.kind === 'daily') return 'DAILY';
  if (schedule.kind === 'weekdays') return 'WEEKDAYS';
  const unique = Array.from(new Set(schedule.weekdays ?? []));
  if (unique.length === 0) {
    throw new Error('Custom habit schedule requires at least one weekday');
  }
  return `CUSTOM:${unique.join(',')}`;
}

export function parseHabitSchedule(raw: string | null | undefined): HabitScheduleSpec {
  if (!raw) return { kind: 'daily' };
  const trimmed = raw.trim().toUpperCase();
  if (trimmed === 'DAILY' || trimmed === 'EVERY_DAY') {
    return { kind: 'daily' };
  }
  if (trimmed === 'WEEKDAYS') {
    return { kind: 'weekdays' };
  }
  if (trimmed.startsWith('CUSTOM:')) {
    const validCodes = new Set<string>(JS_DOW_TO_CODE);
    const days = trimmed
      .slice('CUSTOM:'.length)
      .split(',')
      .map((s) => s.trim())
      .filter((s): s is WeekdayCode => validCodes.has(s));
    if (days.length > 0) {
      return { kind: 'custom', weekdays: Array.from(new Set(days)) };
    }
  }
  return { kind: 'daily' };
}

export function formatHabitScheduleLabel(schedule: HabitScheduleSpec): string {
  if (schedule.kind === 'daily') return 'Every day';
  if (schedule.kind === 'weekdays') return 'Weekdays (Mon–Fri)';
  const labels: Record<WeekdayCode, string> = {
    MO: 'Mon',
    TU: 'Tue',
    WE: 'Wed',
    TH: 'Thu',
    FR: 'Fri',
    SA: 'Sat',
    SU: 'Sun',
  };
  const days = schedule.weekdays ?? [];
  if (days.length === 0) return 'Every day';
  return days.map((d) => labels[d]).join(', ');
}

export function computeHabitStreak(
  schedule: HabitScheduleSpec,
  logs: readonly HabitLogEntry[],
  referenceDateKey: string
): HabitStreakSummary {
  if (!isValidDateKey(referenceDateKey)) {
    throw new Error(`Invalid referenceDateKey: "${referenceDateKey}"`);
  }

  const logByDate = new Map<string, HabitLogEntry>();
  let totalCompletions = 0;
  let earliestDateKey: string | null = null;

  for (const entry of logs) {
    if (!isValidDateKey(entry.dateKey)) continue;
    if (entry.dateKey > referenceDateKey) continue;
    logByDate.set(entry.dateKey, entry);
    if (entry.status === 'done') {
      totalCompletions++;
    }
    if (earliestDateKey === null || entry.dateKey < earliestDateKey) {
      earliestDateKey = entry.dateKey;
    }
  }

  const todayEntry = logByDate.get(referenceDateKey);
  const completedToday = todayEntry?.status === 'done';
  const frozenToday = todayEntry?.status === 'freeze';
  const isDueToday = isHabitScheduledOnDate(schedule, referenceDateKey);

  // 1. Current streak (walk backwards from referenceDateKey, applying today-grace rule)
  let currentStreak = 0;
  if (completedToday) {
    currentStreak = 1;
  }

  let cursor = shiftDateKey(referenceDateKey, -1);
  const floorKey = earliestDateKey ?? referenceDateKey;
  let guardSteps = 0;
  while (cursor >= floorKey && guardSteps < 1500) {
    guardSteps++;
    const entry = logByDate.get(cursor);
    const scheduled = isHabitScheduledOnDate(schedule, cursor);

    if (entry?.status === 'done') {
      currentStreak++;
    } else if (entry?.status === 'freeze') {
      // Freeze preserves streak continuity without incrementing done count
    } else if (!scheduled) {
      // Unscheduled rest day preserves streak continuity
    } else {
      // Missed scheduled day breaks current streak
      break;
    }
    cursor = shiftDateKey(cursor, -1);
  }

  // 2. Best streak (scan chronologically from earliestDateKey -> referenceDateKey)
  let bestStreak = currentStreak;
  if (earliestDateKey !== null) {
    let running = 0;
    let scan = earliestDateKey;
    let scanGuard = 0;
    while (scan <= referenceDateKey && scanGuard < 2000) {
      scanGuard++;
      const entry = logByDate.get(scan);
      const scheduled = isHabitScheduledOnDate(schedule, scan);

      if (entry?.status === 'done') {
        running++;
        if (running > bestStreak) {
          bestStreak = running;
        }
      } else if (entry?.status === 'freeze' || !scheduled) {
        // Continuity preserved
      } else if (scan !== referenceDateKey) {
        // Missed past scheduled day resets streak; today-pending doesn't retroactively reset
        running = 0;
      }

      scan = shiftDateKey(scan, 1);
    }
  }

  // 3. 30-day adherence & freeze count
  let scheduledIn30d = 0;
  let doneIn30d = 0;
  let freezesUsedInWindow = 0;

  for (let offset = 0; offset < 30; offset++) {
    const key = shiftDateKey(referenceDateKey, -offset);
    const entry = logByDate.get(key);
    if (entry?.status === 'freeze') {
      freezesUsedInWindow++;
      continue;
    }
    const scheduled = isHabitScheduledOnDate(schedule, key);
    if (scheduled) {
      scheduledIn30d++;
      if (entry?.status === 'done') {
        doneIn30d++;
      }
    }
  }

  const completionRate30d =
    scheduledIn30d > 0 ? Math.min(1, doneIn30d / scheduledIn30d) : 0;

  return {
    currentStreak,
    bestStreak,
    totalCompletions,
    freezesUsedInWindow,
    completedToday,
    frozenToday,
    isDueToday,
    completionRate30d,
  };
}

export function buildHabitHeatmapGrid(params: {
  schedule: HabitScheduleSpec;
  logs: readonly HabitLogEntry[];
  referenceDateKey: string;
  weeks?: number;
  weekStartDay?: WeekStartDay;
}): HeatmapCell[] {
  const weeks = params.weeks ?? DEFAULT_HEATMAP_WEEKS;
  const weekStartDay: WeekStartDay = params.weekStartDay ?? 'monday';

  if (!isValidDateKey(params.referenceDateKey)) {
    throw new Error(`Invalid referenceDateKey: "${params.referenceDateKey}"`);
  }
  if (!Number.isInteger(weeks) || weeks < 1 || weeks > 52) {
    throw new Error('Heatmap weeks must be an integer between 1 and 52');
  }

  const logByDate = new Map<string, HabitLogEntry>();
  for (const entry of params.logs) {
    if (isValidDateKey(entry.dateKey)) {
      logByDate.set(entry.dateKey, entry);
    }
  }

  const refDate = parseLocalDateKey(params.referenceDateKey);
  const jsDow = refDate.getDay(); // 0=Sun..6=Sat
  const offsetToWeekStart =
    weekStartDay === 'monday' ? (jsDow + 6) % 7 : jsDow;

  const currentWeekStart = new Date(refDate);
  currentWeekStart.setDate(currentWeekStart.getDate() - offsetToWeekStart);

  const gridStart = new Date(currentWeekStart);
  gridStart.setDate(gridStart.getDate() - (weeks - 1) * 7);

  const cells: HeatmapCell[] = [];
  const totalCells = weeks * 7;

  for (let i = 0; i < totalCells; i++) {
    const cellDate = new Date(gridStart);
    cellDate.setDate(gridStart.getDate() + i);
    const dateKey = toLocalDateKey(cellDate);
    const weekIndex = Math.floor(i / 7);
    const dayRow = i % 7;

    if (dateKey > params.referenceDateKey) {
      cells.push({ dateKey, weekIndex, dayRow, status: 'future', level: 0 });
      continue;
    }

    const entry = logByDate.get(dateKey);
    if (entry?.status === 'done') {
      cells.push({ dateKey, weekIndex, dayRow, status: 'done', level: 4 });
      continue;
    }
    if (entry?.status === 'freeze') {
      cells.push({ dateKey, weekIndex, dayRow, status: 'freeze', level: 2 });
      continue;
    }

    const scheduled = isHabitScheduledOnDate(params.schedule, dateKey);
    if (!scheduled) {
      cells.push({ dateKey, weekIndex, dayRow, status: 'unscheduled', level: 0 });
    } else if (dateKey === params.referenceDateKey) {
      cells.push({ dateKey, weekIndex, dayRow, status: 'pending', level: 0 });
    } else {
      cells.push({ dateKey, weekIndex, dayRow, status: 'missed', level: 0 });
    }
  }

  return cells;
}
