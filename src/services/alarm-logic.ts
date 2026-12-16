export const ALARM_MISSED_GRACE_MS = 60 * 60_000;

export type AlarmLogStatus = 'ringing' | 'snoozed' | 'awake' | 'missed';

export interface AlarmLogLike {
  id: string;
  alarmId: string | null;
  alarmLabel: string;
  dateKey: string;
  scheduledAt: number;
  firstFiredAt: number | null;
  snoozeCount: number;
  snoozeTimestampsJson: string;
  dismissedAt: number | null;
  wakeDelayMinutes: number | null;
  status: AlarmLogStatus | string;
}

export interface AlarmDailySeriesPoint {
  dateKey: string;
  status: 'awake' | 'missed' | 'snoozed' | 'none';
  scheduledLabel: string | null;
  wokeUpLabel: string | null;
  snoozeCount: number;
  wakeDelayMinutes: number | null;
}

export interface WakeUpStats {
  windowDays: number;
  totalLogs: number;
  awakeCount: number;
  missedCount: number;
  onTimeCount: number;
  totalSnoozes: number;
  averageSnoozesPerAwakeDay: number;
  averageWakeMinuteOfDay: number | null;
  averageWakeTimeLabel: string | null;
  awakeStreakDays: number;
  onTimeStreakDays: number;
  todayLog: AlarmLogLike | null;
  dailySeries: AlarmDailySeriesPoint[];
}

const DAY_SHORT_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export function parseRepeatDays(json: string | null | undefined): number[] {
  if (!json) return [];
  try {
    const parsed: unknown = JSON.parse(json);
    if (!Array.isArray(parsed)) return [];
    const unique = new Set<number>();
    for (const item of parsed) {
      if (typeof item === 'number' && Number.isInteger(item) && item >= 0 && item <= 6) {
        unique.add(item);
      }
    }
    return Array.from(unique).sort((a, b) => a - b);
  } catch {
    return [];
  }
}

export function serializeRepeatDays(days: number[]): string {
  const unique = new Set<number>();
  for (const day of days) {
    if (Number.isInteger(day) && day >= 0 && day <= 6) {
      unique.add(day);
    }
  }
  return JSON.stringify(Array.from(unique).sort((a, b) => a - b));
}

export function parseSnoozeTimestamps(json: string | null | undefined): number[] {
  if (!json) return [];
  try {
    const parsed: unknown = JSON.parse(json);
    if (!Array.isArray(parsed)) return [];
    const unique = new Set<number>();
    for (const item of parsed) {
      if (typeof item === 'number' && Number.isFinite(item) && item > 0) {
        unique.add(Math.trunc(item));
      }
    }
    return Array.from(unique).sort((a, b) => a - b);
  } catch {
    return [];
  }
}

export function toLocalDateKey(epochMs: number): string {
  const d = new Date(epochMs);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function computeNextAlarmTriggerAt(
  input: { hour: number; minute: number; repeatDays: number[] },
  nowMs: number
): number {
  const hour = Math.max(0, Math.min(23, Math.trunc(input.hour)));
  const minute = Math.max(0, Math.min(59, Math.trunc(input.minute)));
  const repeatSet = new Set(
    input.repeatDays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
  );

  const now = new Date(nowMs);
  const threshold = nowMs + 1000;

  if (repeatSet.size === 0) {
    const todayCandidate = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
      hour,
      minute,
      0,
      0
    ).getTime();
    if (todayCandidate > threshold) {
      return todayCandidate;
    }
    return new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + 1,
      hour,
      minute,
      0,
      0
    ).getTime();
  }

  for (let offset = 0; offset <= 7; offset++) {
    const candidate = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + offset,
      hour,
      minute,
      0,
      0
    );
    if (repeatSet.has(candidate.getDay()) && candidate.getTime() > threshold) {
      return candidate.getTime();
    }
  }

  return new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 1,
    hour,
    minute,
    0,
    0
  ).getTime();
}

export function computeWakeDelayMinutes(
  scheduledAtMs: number,
  dismissedAtMs: number
): number {
  return Math.max(0, Math.round((dismissedAtMs - scheduledAtMs) / 60_000));
}

export function canSnooze(
  currentSnoozeCount: number,
  maxSnoozes: number
): boolean {
  return currentSnoozeCount >= 0 && maxSnoozes > 0 && currentSnoozeCount < maxSnoozes;
}

export function isLogMissedCandidate(
  log: { status: string; scheduledAt: number; snoozeTimestampsJson?: string | null },
  nowMs: number,
  graceMs: number = ALARM_MISSED_GRACE_MS
): boolean {
  if (log.status !== 'ringing' && log.status !== 'snoozed') {
    return false;
  }
  const snoozeTimes = parseSnoozeTimestamps(log.snoozeTimestampsJson);
  const lastActivityAt =
    snoozeTimes.length > 0
      ? Math.max(log.scheduledAt, snoozeTimes[snoozeTimes.length - 1])
      : log.scheduledAt;
  return nowMs - lastActivityAt >= graceMs;
}

export function formatAlarmTime12h(
  hour: number,
  minute: number
): { timeText: string; period: 'AM' | 'PM'; fullLabel: string } {
  const h = Math.max(0, Math.min(23, Math.trunc(hour)));
  const m = Math.max(0, Math.min(59, Math.trunc(minute)));
  const period: 'AM' | 'PM' = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  const timeText = `${hour12}:${String(m).padStart(2, '0')}`;
  return {
    timeText,
    period,
    fullLabel: `${timeText} ${period}`,
  };
}

export function formatRepeatDaysSummary(repeatDays: number[]): string {
  const normalized = Array.from(
    new Set(repeatDays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))
  ).sort((a, b) => a - b);

  if (normalized.length === 0) return 'Once';
  if (normalized.length === 7) return 'Every day';
  if (
    normalized.length === 5 &&
    normalized[0] === 1 &&
    normalized[1] === 2 &&
    normalized[2] === 3 &&
    normalized[3] === 4 &&
    normalized[4] === 5
  ) {
    return 'Weekdays';
  }
  if (normalized.length === 2 && normalized[0] === 0 && normalized[1] === 6) {
    return 'Weekends';
  }
  return normalized.map((d) => DAY_SHORT_NAMES[d]).join(', ');
}

export function formatTimeUntilAlarm(
  nextTriggerAtMs: number | null,
  nowMs: number
): string {
  if (nextTriggerAtMs === null || !Number.isFinite(nextTriggerAtMs)) {
    return 'Off';
  }
  const diffMs = nextTriggerAtMs - nowMs;
  if (diffMs < 60_000) {
    return 'Rings in <1m';
  }

  const totalMinutes = Math.floor(diffMs / 60_000);
  const days = Math.floor(totalMinutes / (24 * 60));
  const hours = Math.floor((totalMinutes % (24 * 60)) / 60);
  const minutes = totalMinutes % 60;

  if (days > 0) {
    return hours > 0 ? `Rings in ${days}d ${hours}h` : `Rings in ${days}d`;
  }
  if (hours > 0) {
    return minutes > 0 ? `Rings in ${hours}h ${minutes}m` : `Rings in ${hours}h`;
  }
  return `Rings in ${Math.max(1, minutes)}m`;
}

function buildLocalDateKeysEndingAt(nowMs: number, count: number): string[] {
  const anchor = new Date(nowMs);
  const keys: string[] = [];
  for (let offset = count - 1; offset >= 0; offset--) {
    const d = new Date(
      anchor.getFullYear(),
      anchor.getMonth(),
      anchor.getDate() - offset,
      12,
      0,
      0,
      0
    );
    keys.push(toLocalDateKey(d.getTime()));
  }
  return keys;
}

function isOnTimeAwakeLog(log: AlarmLogLike): boolean {
  return (
    log.status === 'awake' &&
    log.snoozeCount === 0 &&
    (log.wakeDelayMinutes ?? 0) <= 5
  );
}

function formatEpochAs12h(epochMs: number): string {
  const d = new Date(epochMs);
  return formatAlarmTime12h(d.getHours(), d.getMinutes()).fullLabel;
}

export function computeWakeUpStats(
  logs: AlarmLogLike[],
  nowMs: number,
  windowDays = 14
): WakeUpStats {
  const safeWindowDays = Math.max(1, Math.trunc(windowDays));
  const dateKeys = buildLocalDateKeysEndingAt(nowMs, safeWindowDays);
  const windowDateSet = new Set(dateKeys);
  const todayKey = dateKeys[dateKeys.length - 1];

  const allByDate = new Map<string, AlarmLogLike[]>();
  for (const log of logs) {
    const list = allByDate.get(log.dateKey) ?? [];
    list.push(log);
    allByDate.set(log.dateKey, list);
  }

  const windowLogs = logs.filter((l) => windowDateSet.has(l.dateKey));
  const awakeLogs = windowLogs.filter((l) => l.status === 'awake');
  const missedCount = windowLogs.filter((l) => l.status === 'missed').length;
  const onTimeCount = awakeLogs.filter(isOnTimeAwakeLog).length;
  const totalSnoozes = windowLogs.reduce(
    (sum, l) => sum + Math.max(0, l.snoozeCount),
    0
  );
  const awakeSnoozes = awakeLogs.reduce(
    (sum, l) => sum + Math.max(0, l.snoozeCount),
    0
  );
  const averageSnoozesPerAwakeDay =
    awakeLogs.length > 0
      ? Math.round((awakeSnoozes / awakeLogs.length) * 10) / 10
      : 0;

  const wakeMinutes: number[] = [];
  for (const log of awakeLogs) {
    if (log.dismissedAt !== null && Number.isFinite(log.dismissedAt)) {
      const d = new Date(log.dismissedAt);
      wakeMinutes.push(d.getHours() * 60 + d.getMinutes());
    }
  }
  const averageWakeMinuteOfDay =
    wakeMinutes.length > 0
      ? Math.round(
          wakeMinutes.reduce((sum, min) => sum + min, 0) / wakeMinutes.length
        )
      : null;
  const averageWakeTimeLabel =
    averageWakeMinuteOfDay !== null
      ? formatAlarmTime12h(
          Math.floor(averageWakeMinuteOfDay / 60),
          averageWakeMinuteOfDay % 60
        ).fullLabel
      : null;

  const todayLogs = (allByDate.get(todayKey) ?? [])
    .slice()
    .sort((a, b) => b.scheduledAt - a.scheduledAt);
  const todayLog = todayLogs[0] ?? null;

  const computeStreak = (predicate: (dayLogs: AlarmLogLike[]) => boolean): number => {
    const anchor = new Date(nowMs);
    const todayEntries = allByDate.get(todayKey) ?? [];
    const todayResolved = todayEntries.some(
      (l) => l.status === 'awake' || l.status === 'missed'
    );
    const startOffset = todayResolved ? 0 : 1;
    let streak = 0;
    for (let offset = startOffset; offset < 365; offset++) {
      const d = new Date(
        anchor.getFullYear(),
        anchor.getMonth(),
        anchor.getDate() - offset,
        12,
        0,
        0,
        0
      );
      const key = toLocalDateKey(d.getTime());
      const dayLogs = allByDate.get(key) ?? [];
      if (dayLogs.length === 0 || !predicate(dayLogs)) {
        break;
      }
      streak++;
    }
    return streak;
  };

  const awakeStreakDays = computeStreak(
    (dayLogs) =>
      dayLogs.some((l) => l.status === 'awake') &&
      dayLogs.every((l) => l.status !== 'missed')
  );

  const onTimeStreakDays = computeStreak(
    (dayLogs) =>
      dayLogs.some((l) => l.status === 'awake') &&
      dayLogs.every((l) => l.status !== 'missed') &&
      dayLogs.filter((l) => l.status === 'awake').every(isOnTimeAwakeLog)
  );

  const dailySeries: AlarmDailySeriesPoint[] = dateKeys.map((dateKey) => {
    const dayLogs = (allByDate.get(dateKey) ?? [])
      .slice()
      .sort((a, b) => b.scheduledAt - a.scheduledAt);
    if (dayLogs.length === 0) {
      return {
        dateKey,
        status: 'none',
        scheduledLabel: null,
        wokeUpLabel: null,
        snoozeCount: 0,
        wakeDelayMinutes: null,
      };
    }

    const primary = dayLogs[0];
    const mappedStatus: AlarmDailySeriesPoint['status'] =
      primary.status === 'awake'
        ? 'awake'
        : primary.status === 'missed'
          ? 'missed'
          : 'snoozed';

    return {
      dateKey,
      status: mappedStatus,
      scheduledLabel: formatEpochAs12h(primary.scheduledAt),
      wokeUpLabel:
        primary.dismissedAt !== null ? formatEpochAs12h(primary.dismissedAt) : null,
      snoozeCount: primary.snoozeCount,
      wakeDelayMinutes: primary.wakeDelayMinutes,
    };
  });

  return {
    windowDays: safeWindowDays,
    totalLogs: windowLogs.length,
    awakeCount: awakeLogs.length,
    missedCount,
    onTimeCount,
    totalSnoozes,
    averageSnoozesPerAwakeDay,
    averageWakeMinuteOfDay,
    averageWakeTimeLabel,
    awakeStreakDays,
    onTimeStreakDays,
    todayLog,
    dailySeries,
  };
}
