import { and, asc, desc, eq, gte, inArray, isNull, lte } from 'drizzle-orm';
import { db as defaultDb } from '@/db/client';
import { alarmLogs, alarms } from '@/db/schema';
import type { Alarm, AlarmLog, DinacharyaDb } from '@/db/types';
import {
  ALARM_MISSED_GRACE_MS,
  type AlarmLogStatus,
  computeNextAlarmTriggerAt,
  computeWakeDelayMinutes,
  isLogMissedCandidate,
  parseRepeatDays,
  parseSnoozeTimestamps,
  serializeRepeatDays,
  toLocalDateKey,
} from '@/services/alarm-logic';
import { generateId } from '@/utils/id';

export const MAX_ALARM_LABEL_LENGTH = 80;

export interface CreateAlarmInput {
  id?: string;
  label?: string;
  hour: number;
  minute: number;
  repeatDays?: number[];
  enabled?: boolean;
  snoozeMinutes?: number;
  maxSnoozes?: number;
  vibrate?: boolean;
  soundKey?: string;
  nextTriggerAt?: number | null;
}

export interface UpdateAlarmInput {
  label?: string;
  hour?: number;
  minute?: number;
  repeatDays?: number[];
  enabled?: boolean;
  snoozeMinutes?: number;
  maxSnoozes?: number;
  vibrate?: boolean;
  soundKey?: string;
  nextTriggerAt?: number | null;
}

function validateHour(hour: number): number {
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) {
    throw new Error('Alarm hour must be an integer between 0 and 23');
  }
  return hour;
}

function validateMinute(minute: number): number {
  if (!Number.isInteger(minute) || minute < 0 || minute > 59) {
    throw new Error('Alarm minute must be an integer between 0 and 59');
  }
  return minute;
}

function validateSnoozeMinutes(minutes: number): number {
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 30) {
    throw new Error('Snooze duration must be an integer between 1 and 30 minutes');
  }
  return minutes;
}

function validateMaxSnoozes(maxSnoozes: number): number {
  if (!Number.isInteger(maxSnoozes) || maxSnoozes < 0 || maxSnoozes > 10) {
    throw new Error('Max snoozes must be an integer between 0 and 10');
  }
  return maxSnoozes;
}

function sanitizeLabel(label: string | undefined): string {
  const trimmed = label?.trim() ?? '';
  if (!trimmed) return 'Alarm';
  if (trimmed.length > MAX_ALARM_LABEL_LENGTH) {
    return trimmed.slice(0, MAX_ALARM_LABEL_LENGTH);
  }
  return trimmed;
}

export const alarmQueries = {
  allAlarms: () =>
    defaultDb
      .select()
      .from(alarms)
      .orderBy(asc(alarms.hour), asc(alarms.minute), asc(alarms.createdAt)),

  alarmById: (id: string) =>
    defaultDb.select().from(alarms).where(eq(alarms.id, id)),

  recentLogs: (limit = 60) =>
    defaultDb
      .select()
      .from(alarmLogs)
      .orderBy(desc(alarmLogs.scheduledAt))
      .limit(limit),

  logsInRange: (startDateKey: string, endDateKey: string) =>
    defaultDb
      .select()
      .from(alarmLogs)
      .where(
        and(
          gte(alarmLogs.dateKey, startDateKey),
          lte(alarmLogs.dateKey, endDateKey)
        )
      )
      .orderBy(asc(alarmLogs.scheduledAt)),
};

export function createAlarmRepository(db: DinacharyaDb) {
  function listAlarms(): Alarm[] {
    return db
      .select()
      .from(alarms)
      .orderBy(asc(alarms.hour), asc(alarms.minute), asc(alarms.createdAt))
      .all();
  }

  function getAlarmById(id: string): Alarm | undefined {
    return db.select().from(alarms).where(eq(alarms.id, id)).get();
  }

  function createAlarm(
    input: CreateAlarmInput,
    nowMs: number = Date.now()
  ): Alarm {
    const hour = validateHour(input.hour);
    const minute = validateMinute(input.minute);
    const snoozeMinutes = validateSnoozeMinutes(input.snoozeMinutes ?? 5);
    const maxSnoozes = validateMaxSnoozes(input.maxSnoozes ?? 3);
    const repeatDays = parseRepeatDays(JSON.stringify(input.repeatDays ?? []));
    const enabled = input.enabled ?? true;
    const vibrate = input.vibrate ?? true;
    const soundKey = input.soundKey?.trim() || 'default';
    const label = sanitizeLabel(input.label);

    const nextTriggerAt = enabled
      ? input.nextTriggerAt !== undefined
        ? input.nextTriggerAt
        : computeNextAlarmTriggerAt({ hour, minute, repeatDays }, nowMs)
      : null;

    const record: Alarm = {
      id: input.id ?? generateId(),
      label,
      hour,
      minute,
      repeatDaysJson: serializeRepeatDays(repeatDays),
      enabled,
      snoozeMinutes,
      maxSnoozes,
      vibrate,
      soundKey,
      nextTriggerAt,
      createdAt: nowMs,
      updatedAt: nowMs,
    };

    db.insert(alarms).values(record).run();
    return record;
  }

  function updateAlarm(
    id: string,
    patch: UpdateAlarmInput,
    nowMs: number = Date.now()
  ): Alarm {
    const existing = getAlarmById(id);
    if (!existing) {
      throw new Error(`Alarm not found: ${id}`);
    }

    const hour =
      patch.hour !== undefined ? validateHour(patch.hour) : existing.hour;
    const minute =
      patch.minute !== undefined ? validateMinute(patch.minute) : existing.minute;
    const snoozeMinutes =
      patch.snoozeMinutes !== undefined
        ? validateSnoozeMinutes(patch.snoozeMinutes)
        : existing.snoozeMinutes;
    const maxSnoozes =
      patch.maxSnoozes !== undefined
        ? validateMaxSnoozes(patch.maxSnoozes)
        : existing.maxSnoozes;
    const repeatDays =
      patch.repeatDays !== undefined
        ? parseRepeatDays(JSON.stringify(patch.repeatDays))
        : parseRepeatDays(existing.repeatDaysJson);
    const enabled = patch.enabled !== undefined ? patch.enabled : existing.enabled;
    const label =
      patch.label !== undefined ? sanitizeLabel(patch.label) : existing.label;
    const vibrate = patch.vibrate !== undefined ? patch.vibrate : existing.vibrate;
    const soundKey =
      patch.soundKey !== undefined
        ? patch.soundKey.trim() || 'default'
        : existing.soundKey;

    let nextTriggerAt = existing.nextTriggerAt;
    if (!enabled) {
      nextTriggerAt = null;
    } else if (patch.nextTriggerAt !== undefined) {
      nextTriggerAt = patch.nextTriggerAt;
    } else if (
      patch.hour !== undefined ||
      patch.minute !== undefined ||
      patch.repeatDays !== undefined ||
      patch.enabled === true ||
      existing.nextTriggerAt === null
    ) {
      nextTriggerAt = computeNextAlarmTriggerAt(
        { hour, minute, repeatDays },
        nowMs
      );
    }

    db.update(alarms)
      .set({
        label,
        hour,
        minute,
        repeatDaysJson: serializeRepeatDays(repeatDays),
        enabled,
        snoozeMinutes,
        maxSnoozes,
        vibrate,
        soundKey,
        nextTriggerAt,
        updatedAt: nowMs,
      })
      .where(eq(alarms.id, id))
      .run();

    return getAlarmById(id)!;
  }

  function toggleAlarm(
    id: string,
    enabled: boolean,
    nowMs: number = Date.now()
  ): Alarm {
    const existing = getAlarmById(id);
    if (!existing) {
      throw new Error(`Alarm not found: ${id}`);
    }
    const repeatDays = parseRepeatDays(existing.repeatDaysJson);
    const nextTriggerAt = enabled
      ? computeNextAlarmTriggerAt(
          { hour: existing.hour, minute: existing.minute, repeatDays },
          nowMs
        )
      : null;

    db.update(alarms)
      .set({
        enabled,
        nextTriggerAt,
        updatedAt: nowMs,
      })
      .where(eq(alarms.id, id))
      .run();

    return getAlarmById(id)!;
  }

  function updateNextTriggerAt(
    id: string,
    nextTriggerAt: number | null,
    nowMs: number = Date.now()
  ): Alarm {
    const existing = getAlarmById(id);
    if (!existing) {
      throw new Error(`Alarm not found: ${id}`);
    }
    db.update(alarms)
      .set({
        nextTriggerAt,
        updatedAt: nowMs,
      })
      .where(eq(alarms.id, id))
      .run();
    return getAlarmById(id)!;
  }

  function deleteAlarm(id: string): boolean {
    const existing = getAlarmById(id);
    if (!existing) return false;
    db.delete(alarms).where(eq(alarms.id, id)).run();
    return true;
  }

  function listAlarmLogs(limit = 60): AlarmLog[] {
    return db
      .select()
      .from(alarmLogs)
      .orderBy(desc(alarmLogs.scheduledAt), desc(alarmLogs.createdAt))
      .limit(limit)
      .all();
  }

  function listAlarmLogsInRange(
    startDateKey: string,
    endDateKey: string
  ): AlarmLog[] {
    return db
      .select()
      .from(alarmLogs)
      .where(
        and(
          gte(alarmLogs.dateKey, startDateKey),
          lte(alarmLogs.dateKey, endDateKey)
        )
      )
      .orderBy(asc(alarmLogs.scheduledAt))
      .all();
  }

  function getLogById(id: string): AlarmLog | undefined {
    return db.select().from(alarmLogs).where(eq(alarmLogs.id, id)).get();
  }

  function findOrCreateLogForOccurrence(input: {
    alarmId: string | null;
    alarmLabel: string;
    scheduledAt: number;
    initialStatus?: AlarmLogStatus;
    nowMs?: number;
  }): AlarmLog {
    const now = input.nowMs ?? Date.now();
    const alarmExists =
      input.alarmId !== null ? Boolean(getAlarmById(input.alarmId)) : false;
    const resolvedAlarmId = alarmExists ? input.alarmId : null;

    const existing =
      resolvedAlarmId !== null
        ? db
            .select()
            .from(alarmLogs)
            .where(
              and(
                eq(alarmLogs.alarmId, resolvedAlarmId),
                eq(alarmLogs.scheduledAt, input.scheduledAt)
              )
            )
            .get()
        : db
            .select()
            .from(alarmLogs)
            .where(
              and(
                isNull(alarmLogs.alarmId),
                eq(alarmLogs.scheduledAt, input.scheduledAt)
              )
            )
            .get();

    if (existing) {
      return existing;
    }

    const created: AlarmLog = {
      id: generateId(),
      alarmId: resolvedAlarmId,
      alarmLabel: sanitizeLabel(input.alarmLabel),
      dateKey: toLocalDateKey(input.scheduledAt),
      scheduledAt: input.scheduledAt,
      firstFiredAt: null,
      snoozeCount: 0,
      snoozeTimestampsJson: '[]',
      dismissedAt: null,
      wakeDelayMinutes: null,
      status: input.initialStatus ?? 'ringing',
      createdAt: now,
      updatedAt: now,
    };

    db.insert(alarmLogs).values(created).run();
    return created;
  }

  function recordFired(
    input: {
      alarmId: string | null;
      alarmLabel: string;
      scheduledAt: number;
      firedAt: number;
    },
    nowMs: number = Date.now()
  ): AlarmLog {
    const log = findOrCreateLogForOccurrence({
      alarmId: input.alarmId,
      alarmLabel: input.alarmLabel,
      scheduledAt: input.scheduledAt,
      initialStatus: 'ringing',
      nowMs,
    });

    const firstFiredAt =
      log.firstFiredAt === null
        ? input.firedAt
        : Math.min(log.firstFiredAt, input.firedAt);

    const status: AlarmLogStatus =
      log.status === 'awake' || log.status === 'missed' || log.status === 'snoozed'
        ? (log.status as AlarmLogStatus)
        : 'ringing';

    db.update(alarmLogs)
      .set({
        firstFiredAt,
        status,
        updatedAt: nowMs,
      })
      .where(eq(alarmLogs.id, log.id))
      .run();

    return getLogById(log.id)!;
  }

  function recordSnooze(
    input: {
      alarmId: string | null;
      alarmLabel: string;
      scheduledAt: number;
      snoozedAt: number;
      snoozeCount?: number;
    },
    nowMs: number = Date.now()
  ): AlarmLog {
    const log = findOrCreateLogForOccurrence({
      alarmId: input.alarmId,
      alarmLabel: input.alarmLabel,
      scheduledAt: input.scheduledAt,
      initialStatus: 'snoozed',
      nowMs,
    });

    const timestamps = parseSnoozeTimestamps(log.snoozeTimestampsJson);
    const mergedSet = new Set<number>(timestamps);
    if (Number.isFinite(input.snoozedAt) && input.snoozedAt > 0) {
      mergedSet.add(Math.trunc(input.snoozedAt));
    }
    const mergedTimestamps = Array.from(mergedSet).sort((a, b) => a - b);

    const nextSnoozeCount = Math.max(
      mergedTimestamps.length,
      input.snoozeCount ?? 0,
      log.snoozeCount
    );

    const status: AlarmLogStatus =
      log.status === 'awake' || log.status === 'missed'
        ? (log.status as AlarmLogStatus)
        : 'snoozed';

    db.update(alarmLogs)
      .set({
        firstFiredAt: log.firstFiredAt ?? input.scheduledAt,
        snoozeCount: nextSnoozeCount,
        snoozeTimestampsJson: JSON.stringify(mergedTimestamps),
        status,
        updatedAt: nowMs,
      })
      .where(eq(alarmLogs.id, log.id))
      .run();

    return getLogById(log.id)!;
  }

  function recordWakeUp(
    input: {
      alarmId: string | null;
      alarmLabel: string;
      scheduledAt: number;
      dismissedAt: number;
      snoozeCount?: number;
    },
    nowMs: number = Date.now()
  ): AlarmLog {
    const log = findOrCreateLogForOccurrence({
      alarmId: input.alarmId,
      alarmLabel: input.alarmLabel,
      scheduledAt: input.scheduledAt,
      initialStatus: 'awake',
      nowMs,
    });

    const timestamps = parseSnoozeTimestamps(log.snoozeTimestampsJson);
    const nextSnoozeCount = Math.max(
      timestamps.length,
      input.snoozeCount ?? 0,
      log.snoozeCount
    );
    const dismissedAt =
      log.status === 'awake' && log.dismissedAt !== null
        ? log.dismissedAt
        : input.dismissedAt;
    const wakeDelayMinutes = computeWakeDelayMinutes(
      log.scheduledAt,
      dismissedAt
    );

    db.update(alarmLogs)
      .set({
        firstFiredAt: log.firstFiredAt ?? input.scheduledAt,
        snoozeCount: nextSnoozeCount,
        dismissedAt,
        wakeDelayMinutes,
        status: 'awake',
        updatedAt: nowMs,
      })
      .where(eq(alarmLogs.id, log.id))
      .run();

    return getLogById(log.id)!;
  }

  function recordMissed(
    input: {
      alarmId: string | null;
      alarmLabel: string;
      scheduledAt: number;
      missedAt: number;
      snoozeCount?: number;
    },
    nowMs: number = Date.now()
  ): AlarmLog {
    const log = findOrCreateLogForOccurrence({
      alarmId: input.alarmId,
      alarmLabel: input.alarmLabel,
      scheduledAt: input.scheduledAt,
      initialStatus: 'missed',
      nowMs,
    });

    if (log.status === 'awake') {
      return log;
    }

    const timestamps = parseSnoozeTimestamps(log.snoozeTimestampsJson);
    const nextSnoozeCount = Math.max(
      timestamps.length,
      input.snoozeCount ?? 0,
      log.snoozeCount
    );

    db.update(alarmLogs)
      .set({
        firstFiredAt: log.firstFiredAt ?? input.scheduledAt,
        snoozeCount: nextSnoozeCount,
        status: 'missed',
        updatedAt: nowMs,
      })
      .where(eq(alarmLogs.id, log.id))
      .run();

    return getLogById(log.id)!;
  }

  function markStaleLogsAsMissed(
    nowMs: number,
    graceMs: number = ALARM_MISSED_GRACE_MS
  ): number {
    const activeLogs = db
      .select()
      .from(alarmLogs)
      .where(inArray(alarmLogs.status, ['ringing', 'snoozed']))
      .all();

    let updatedCount = 0;
    for (const log of activeLogs) {
      if (isLogMissedCandidate(log, nowMs, graceMs)) {
        db.update(alarmLogs)
          .set({
            status: 'missed',
            updatedAt: nowMs,
          })
          .where(eq(alarmLogs.id, log.id))
          .run();
        updatedCount++;
      }
    }
    return updatedCount;
  }

  function logManualWakeUp(
    input: {
      alarmId?: string | null;
      alarmLabel: string;
      scheduledAt: number;
      dismissedAt: number;
      snoozeCount?: number;
    },
    nowMs: number = Date.now()
  ): AlarmLog {
    return recordWakeUp(
      {
        alarmId: input.alarmId ?? null,
        alarmLabel: input.alarmLabel,
        scheduledAt: input.scheduledAt,
        dismissedAt: input.dismissedAt,
        snoozeCount: input.snoozeCount,
      },
      nowMs
    );
  }

  return {
    listAlarms,
    getAlarmById,
    createAlarm,
    updateAlarm,
    toggleAlarm,
    updateNextTriggerAt,
    deleteAlarm,
    listAlarmLogs,
    listAlarmLogsInRange,
    findOrCreateLogForOccurrence,
    recordFired,
    recordSnooze,
    recordWakeUp,
    recordMissed,
    markStaleLogsAsMissed,
    logManualWakeUp,
  };
}

export type AlarmRepo = ReturnType<typeof createAlarmRepository>;
export const alarmRepo = createAlarmRepository(defaultDb);
