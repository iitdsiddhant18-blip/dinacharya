import {
  computeNextAlarmTriggerAt,
  formatAlarmTime12h,
  formatTimeUntilAlarm,
  parseRepeatDays,
} from '@/services/alarm-logic';

export const ALARM_LABEL_PRESETS = [
  'Morning Wake-Up',
  'College',
  'Gym',
  'Study',
  'Power Nap',
] as const;

export const ALARM_QUICK_STARTERS = [
  { label: 'Early Bird', hour: 6, minute: 0, repeatDays: [1, 2, 3, 4, 5] },
  { label: 'Morning', hour: 6, minute: 30, repeatDays: [1, 2, 3, 4, 5] },
  { label: 'College Day', hour: 7, minute: 0, repeatDays: [1, 2, 3, 4, 5] },
] as const;

export const SNOOZE_MINUTE_OPTIONS = [5, 10, 15] as const;
export const MAX_SNOOZE_OPTIONS = [0, 1, 3, 5] as const;

export const DAY_CHIP_LABELS = [
  { day: 0, short: 'S', name: 'Sun' },
  { day: 1, short: 'M', name: 'Mon' },
  { day: 2, short: 'T', name: 'Tue' },
  { day: 3, short: 'W', name: 'Wed' },
  { day: 4, short: 'T', name: 'Thu' },
  { day: 5, short: 'F', name: 'Fri' },
  { day: 6, short: 'S', name: 'Sat' },
] as const;

const SHORT_WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export interface AlarmNextCandidate {
  id: string;
  label: string;
  hour: number;
  minute: number;
  repeatDaysJson: string;
  enabled: boolean;
  nextTriggerAt: number | null;
}

export interface NextEnabledAlarmSummary<T extends AlarmNextCandidate = AlarmNextCandidate> {
  alarm: T;
  triggerAtMs: number;
  timeLabel: string;
  countdownLabel: string;
}

export interface PermissionHealthItem {
  key: 'exactAlarm' | 'fullScreenIntent' | 'notifications';
  label: string;
  granted: boolean;
  hint: string;
}

export interface PermissionHealthSummary {
  allReady: boolean;
  missingCount: number;
  needsNativeRebuild: boolean;
  headline: string;
  items: PermissionHealthItem[];
}

export type WakeUpBadgeTone = 'success' | 'warning' | 'danger' | 'neutral';

export function toggleRepeatDay(days: number[], day: number): number[] {
  const unique = new Set<number>();
  for (const d of days) {
    if (Number.isInteger(d) && d >= 0 && d <= 6) {
      unique.add(d);
    }
  }
  if (Number.isInteger(day) && day >= 0 && day <= 6) {
    if (unique.has(day)) {
      unique.delete(day);
    } else {
      unique.add(day);
    }
  }
  return Array.from(unique).sort((a, b) => a - b);
}

export function applyRepeatPreset(
  preset: 'once' | 'weekdays' | 'weekends' | 'everyday'
): number[] {
  switch (preset) {
    case 'once':
      return [];
    case 'weekdays':
      return [1, 2, 3, 4, 5];
    case 'weekends':
      return [0, 6];
    case 'everyday':
      return [0, 1, 2, 3, 4, 5, 6];
  }
}

export function findNextEnabledAlarm<T extends AlarmNextCandidate>(
  alarms: readonly T[],
  nowMs: number
): NextEnabledAlarmSummary<T> | null {
  let best: NextEnabledAlarmSummary<T> | null = null;

  for (const alarm of alarms) {
    if (!alarm.enabled) continue;
    const repeatDays = parseRepeatDays(alarm.repeatDaysJson);
    const triggerAtMs =
      alarm.nextTriggerAt !== null &&
      Number.isFinite(alarm.nextTriggerAt) &&
      alarm.nextTriggerAt > nowMs
        ? alarm.nextTriggerAt
        : computeNextAlarmTriggerAt(
            { hour: alarm.hour, minute: alarm.minute, repeatDays },
            nowMs
          );

    if (!best || triggerAtMs < best.triggerAtMs) {
      best = {
        alarm,
        triggerAtMs,
        timeLabel: formatAlarmTime12h(alarm.hour, alarm.minute).fullLabel,
        countdownLabel: formatTimeUntilAlarm(triggerAtMs, nowMs),
      };
    }
  }

  return best;
}

export function evaluatePermissionHealth(
  status: {
    exactAlarm: boolean;
    fullScreenIntent: boolean;
    notifications: boolean;
  },
  nativeSupported: boolean
): PermissionHealthSummary {
  const needsNativeRebuild = !nativeSupported;
  const items: PermissionHealthItem[] = [
    {
      key: 'exactAlarm',
      label: 'Exact Alarms',
      granted: nativeSupported && Boolean(status.exactAlarm),
      hint: 'Allows alarms to ring on the exact second even during Doze.',
    },
    {
      key: 'fullScreenIntent',
      label: 'Lock-Screen Alerts',
      granted: nativeSupported && Boolean(status.fullScreenIntent),
      hint: 'Wakes screen to show full-screen Awake & Snooze controls.',
    },
    {
      key: 'notifications',
      label: 'Notifications',
      granted: nativeSupported && Boolean(status.notifications),
      hint: 'Required on Android 13+ for ongoing foreground alarm playback.',
    },
  ];

  const missingCount = items.filter((i) => !i.granted).length;
  const allReady = nativeSupported && missingCount === 0;

  let headline: string;
  if (needsNativeRebuild) {
    headline = 'Install updated APK with native DinacharyaAlarm support';
  } else if (allReady) {
    headline = 'All Android alarm permissions are ready';
  } else {
    headline = `${missingCount} permission${missingCount === 1 ? '' : 's'} needed for reliable lock-screen alarms`;
  }

  return {
    allReady,
    missingCount,
    needsNativeRebuild,
    headline,
    items,
  };
}

export function formatWakeUpLogBadge(log: {
  status: string;
  snoozeCount: number;
  wakeDelayMinutes: number | null;
}): { text: string; tone: WakeUpBadgeTone } {
  const delay = log.wakeDelayMinutes ?? 0;

  if (log.status === 'awake') {
    if (log.snoozeCount === 0 && delay <= 5) {
      return { text: 'On time · 0 snoozes', tone: 'success' };
    }
    if (log.snoozeCount > 0) {
      const snoozeWord = log.snoozeCount === 1 ? 'snooze' : 'snoozes';
      return {
        text: `${log.snoozeCount} ${snoozeWord}${delay > 0 ? ` · +${delay}m` : ''}`,
        tone: 'warning',
      };
    }
    return {
      text: `Awake · +${delay}m`,
      tone: 'warning',
    };
  }

  if (log.status === 'missed') {
    return { text: 'Missed', tone: 'danger' };
  }

  if (log.status === 'snoozed') {
    return { text: `Snoozed (${log.snoozeCount}×)`, tone: 'warning' };
  }

  return { text: 'Ringing', tone: 'neutral' };
}

export function formatDayShortLabel(dateKey: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) return dateKey;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const d = new Date(year, month - 1, day, 12, 0, 0, 0);
  if (
    d.getFullYear() !== year ||
    d.getMonth() !== month - 1 ||
    d.getDate() !== day
  ) {
    return dateKey;
  }
  return `${SHORT_WEEKDAY_NAMES[d.getDay()]} ${day}`;
}

export function stepAlarmTime(
  hour: number,
  minute: number,
  deltaMinutes: number
): { hour: number; minute: number } {
  const safeHour = Math.max(0, Math.min(23, Math.trunc(hour)));
  const safeMinute = Math.max(0, Math.min(59, Math.trunc(minute)));
  const totalMinutes = safeHour * 60 + safeMinute + Math.trunc(deltaMinutes);
  const wrapped = ((totalMinutes % 1440) + 1440) % 1440;
  return {
    hour: Math.floor(wrapped / 60),
    minute: wrapped % 60,
  };
}

export function buildTodayOccurrenceTimestamps(
  scheduledHour: number,
  scheduledMinute: number,
  wakeHour: number,
  wakeMinute: number,
  nowMs: number
): { scheduledAt: number; dismissedAt: number } {
  const anchor = new Date(nowMs);
  const scheduledAt = new Date(
    anchor.getFullYear(),
    anchor.getMonth(),
    anchor.getDate(),
    Math.max(0, Math.min(23, Math.trunc(scheduledHour))),
    Math.max(0, Math.min(59, Math.trunc(scheduledMinute))),
    0,
    0
  ).getTime();
  const dismissedAt = new Date(
    anchor.getFullYear(),
    anchor.getMonth(),
    anchor.getDate(),
    Math.max(0, Math.min(23, Math.trunc(wakeHour))),
    Math.max(0, Math.min(59, Math.trunc(wakeMinute))),
    0,
    0
  ).getTime();

  return { scheduledAt, dismissedAt };
}
