import { format } from 'date-fns';
import type { TimelineBlock } from '@/services/calendar-service';
import {
  isValidDateKey,
  parseLocalDateKey,
  shiftDateKey,
  type HeatmapCellStatus,
} from '@/services/habit-service';
import type { AppTheme } from '@/theme/palettes';

export const DEFAULT_TIMELINE_START_HOUR = 6;
export const DEFAULT_TIMELINE_END_HOUR = 23;

export interface RecentDayItem {
  dateKey: string;
  dayShort: string;
  dayNum: string;
  isToday: boolean;
}

export interface TimelineHourBounds {
  startHour: number;
  endHour: number;
  hours: number[];
}

export function getHeatmapCellFill(
  status: HeatmapCellStatus,
  habitColor: string,
  colors: Pick<
    AppTheme['colors'],
    'sandPill' | 'borderWarm' | 'olivePillDark' | 'canvasPrimary' | 'accent'
  >
): string {
  const safeHabitHex = /^#[0-9A-Fa-f]{6}$/.test(habitColor)
    ? habitColor
    : colors.accent;

  switch (status) {
    case 'done':
      return safeHabitHex;
    case 'freeze':
      return '#5A7D8C'; // calm ice-slate tint for freeze days
    case 'pending':
      return colors.olivePillDark;
    case 'missed':
      return colors.sandPill;
    case 'unscheduled':
      return colors.borderWarm;
    case 'future':
    default:
      return colors.canvasPrimary;
  }
}

export function buildRecentDaysStrip(
  referenceDateKey: string,
  daysCount: number = 7
): RecentDayItem[] {
  if (!isValidDateKey(referenceDateKey)) {
    throw new Error(`Invalid referenceDateKey: "${referenceDateKey}"`);
  }
  if (!Number.isInteger(daysCount) || daysCount < 1 || daysCount > 31) {
    throw new Error('daysCount must be an integer between 1 and 31');
  }

  const items: RecentDayItem[] = [];
  for (let offset = daysCount - 1; offset >= 0; offset--) {
    const dateKey = shiftDateKey(referenceDateKey, -offset);
    const d = parseLocalDateKey(dateKey);
    items.push({
      dateKey,
      dayShort: format(d, 'EEE'),
      dayNum: format(d, 'd'),
      isToday: offset === 0,
    });
  }
  return items;
}

export function computeTimelineHourBounds(
  blocks: readonly Pick<TimelineBlock, 'hour'>[]
): TimelineHourBounds {
  let startHour = DEFAULT_TIMELINE_START_HOUR;
  let endHour = DEFAULT_TIMELINE_END_HOUR;

  for (const block of blocks) {
    if (block.hour >= 0 && block.hour < startHour) {
      startHour = block.hour;
    }
    if (block.hour <= 23 && block.hour > endHour) {
      endHour = block.hour;
    }
  }

  const hours: number[] = [];
  for (let h = startHour; h <= endHour; h++) {
    hours.push(h);
  }

  return { startHour, endHour, hours };
}

export function formatMonthTitle(year: number, month1: number): string {
  if (!Number.isInteger(month1) || month1 < 1 || month1 > 12) {
    throw new Error(`Invalid month1: ${month1}`);
  }
  return format(new Date(year, month1 - 1, 1, 12, 0, 0, 0), 'MMMM yyyy');
}

export function formatHourLabel(hour24: number): string {
  if (hour24 === 0) return '12 AM';
  if (hour24 < 12) return `${hour24} AM`;
  if (hour24 === 12) return '12 PM';
  return `${hour24 - 12} PM`;
}
