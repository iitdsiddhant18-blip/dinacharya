import {
  cancelNativeAlarm,
  drainNativeAlarmEvents,
  getNativeAlarmPermissionStatus,
  isNativeAlarmSupported,
  type NativeAlarmConfigInput,
  type NativeAlarmEventRecord,
  type NativeAlarmPermissionStatus,
  openBatteryOptimizationSettings,
  openExactAlarmSettings,
  openFullScreenIntentSettings,
  previewNativeAlarmScreen,
  scheduleNativeAlarm,
  syncNativeAlarms,
} from 'dinacharya-alarm';
import type { Alarm, AlarmLog } from '@/db/types';
import {
  type AlarmRepo,
  alarmRepo as defaultAlarmRepo,
  type CreateAlarmInput,
  type UpdateAlarmInput,
} from '@/repositories/alarm-repo';
import {
  ALARM_MISSED_GRACE_MS,
  computeNextAlarmTriggerAt,
  parseRepeatDays,
} from '@/services/alarm-logic';

export interface AlarmNativeBridge {
  isSupported: () => boolean;
  getPermissionStatus: () => Promise<NativeAlarmPermissionStatus>;
  openExactAlarmSettings: () => Promise<boolean>;
  openFullScreenIntentSettings: () => Promise<boolean>;
  openBatteryOptimizationSettings: () => Promise<boolean>;
  scheduleAlarm: (config: NativeAlarmConfigInput) => Promise<number | null>;
  cancelAlarm: (alarmId: string) => Promise<void>;
  syncAlarms: (configs: readonly NativeAlarmConfigInput[]) => Promise<void>;
  drainPendingEvents: () => Promise<NativeAlarmEventRecord[]>;
  previewAlarmScreen: (
    label: string,
    snoozeMinutes: number,
    vibrate: boolean
  ) => Promise<void>;
}

export const defaultAlarmNativeBridge: AlarmNativeBridge = {
  isSupported: isNativeAlarmSupported,
  getPermissionStatus: getNativeAlarmPermissionStatus,
  openExactAlarmSettings,
  openFullScreenIntentSettings,
  openBatteryOptimizationSettings,
  scheduleAlarm: scheduleNativeAlarm,
  cancelAlarm: cancelNativeAlarm,
  syncAlarms: syncNativeAlarms,
  drainPendingEvents: drainNativeAlarmEvents,
  previewAlarmScreen: previewNativeAlarmScreen,
};

export interface AlarmRuntimeDeps {
  alarmRepo?: AlarmRepo;
  nativeBridge?: AlarmNativeBridge;
}

export type SaveAlarmInput = CreateAlarmInput & { id?: string };

export function alarmRecordToNativeConfig(
  alarm: Alarm
): NativeAlarmConfigInput {
  return {
    id: alarm.id,
    label: alarm.label,
    hour: alarm.hour,
    minute: alarm.minute,
    repeatDays: parseRepeatDays(alarm.repeatDaysJson),
    enabled: alarm.enabled,
    snoozeMinutes: alarm.snoozeMinutes,
    maxSnoozes: alarm.maxSnoozes,
    vibrate: alarm.vibrate,
    soundKey: alarm.soundKey,
    nextTriggerAt: alarm.nextTriggerAt,
  };
}

const EVENT_PRIORITY: Record<NativeAlarmEventRecord['eventType'], number> = {
  FIRED: 0,
  SNOOZED: 1,
  DISMISSED: 2,
  MISSED: 3,
};

export function createAlarmRuntime(deps: AlarmRuntimeDeps = {}) {
  const repo = deps.alarmRepo ?? defaultAlarmRepo;
  const bridge = deps.nativeBridge ?? defaultAlarmNativeBridge;

  async function saveAlarm(
    input: SaveAlarmInput,
    nowMs: number = Date.now()
  ): Promise<Alarm> {
    const existing = input.id ? repo.getAlarmById(input.id) : undefined;
    let saved: Alarm;

    if (existing) {
      const patch: UpdateAlarmInput = {
        label: input.label,
        hour: input.hour,
        minute: input.minute,
        repeatDays: input.repeatDays,
        enabled: input.enabled,
        snoozeMinutes: input.snoozeMinutes,
        maxSnoozes: input.maxSnoozes,
        vibrate: input.vibrate,
        soundKey: input.soundKey,
        nextTriggerAt: input.nextTriggerAt,
      };
      saved = repo.updateAlarm(existing.id, patch, nowMs);
    } else {
      saved = repo.createAlarm(input, nowMs);
    }

    if (saved.enabled) {
      const scheduledTrigger = await bridge.scheduleAlarm(
        alarmRecordToNativeConfig(saved)
      );
      if (
        typeof scheduledTrigger === 'number' &&
        scheduledTrigger > 0 &&
        scheduledTrigger !== saved.nextTriggerAt
      ) {
        saved = repo.updateNextTriggerAt(saved.id, scheduledTrigger, nowMs);
      }
    } else {
      await bridge.cancelAlarm(saved.id);
    }

    return saved;
  }

  async function toggleAlarm(
    id: string,
    enabled: boolean,
    nowMs: number = Date.now()
  ): Promise<Alarm> {
    let updated = repo.toggleAlarm(id, enabled, nowMs);
    if (updated.enabled) {
      const scheduledTrigger = await bridge.scheduleAlarm(
        alarmRecordToNativeConfig(updated)
      );
      if (
        typeof scheduledTrigger === 'number' &&
        scheduledTrigger > 0 &&
        scheduledTrigger !== updated.nextTriggerAt
      ) {
        updated = repo.updateNextTriggerAt(updated.id, scheduledTrigger, nowMs);
      }
    } else {
      await bridge.cancelAlarm(updated.id);
    }
    return updated;
  }

  async function deleteAlarm(id: string): Promise<boolean> {
    await bridge.cancelAlarm(id);
    return repo.deleteAlarm(id);
  }

  function applyOccurrenceCompletionToAlarm(
    alarmId: string,
    referenceMs: number,
    nowMs: number
  ): void {
    const alarm = repo.getAlarmById(alarmId);
    if (!alarm) return;

    const repeatDays = parseRepeatDays(alarm.repeatDaysJson);
    if (repeatDays.length === 0) {
      if (alarm.enabled || alarm.nextTriggerAt !== null) {
        repo.toggleAlarm(alarm.id, false, nowMs);
      }
      return;
    }

    if (alarm.enabled) {
      const nextTrigger = computeNextAlarmTriggerAt(
        { hour: alarm.hour, minute: alarm.minute, repeatDays },
        referenceMs
      );
      if (alarm.nextTriggerAt !== nextTrigger) {
        repo.updateNextTriggerAt(alarm.id, nextTrigger, nowMs);
      }
    }
  }

  async function ingestNativeEvents(
    events: readonly NativeAlarmEventRecord[],
    nowMs: number = Date.now()
  ): Promise<{ processedCount: number; logs: AlarmLog[] }> {
    if (events.length === 0) {
      return { processedCount: 0, logs: [] };
    }

    const sorted = events.slice().sort((a, b) => {
      if (a.eventAt !== b.eventAt) return a.eventAt - b.eventAt;
      return (EVENT_PRIORITY[a.eventType] ?? 9) - (EVENT_PRIORITY[b.eventType] ?? 9);
    });

    const touchedById = new Map<string, AlarmLog>();

    for (const ev of sorted) {
      if (!ev || !ev.alarmId || !Number.isFinite(ev.scheduledAt)) {
        continue;
      }

      let log: AlarmLog;
      switch (ev.eventType) {
        case 'FIRED': {
          log = repo.recordFired(
            {
              alarmId: ev.alarmId,
              alarmLabel: ev.alarmLabel || 'Alarm',
              scheduledAt: ev.scheduledAt,
              firedAt: ev.eventAt,
            },
            nowMs
          );
          break;
        }
        case 'SNOOZED': {
          log = repo.recordSnooze(
            {
              alarmId: ev.alarmId,
              alarmLabel: ev.alarmLabel || 'Alarm',
              scheduledAt: ev.scheduledAt,
              snoozedAt: ev.eventAt,
              snoozeCount: ev.snoozeCount,
            },
            nowMs
          );
          break;
        }
        case 'DISMISSED': {
          log = repo.recordWakeUp(
            {
              alarmId: ev.alarmId,
              alarmLabel: ev.alarmLabel || 'Alarm',
              scheduledAt: ev.scheduledAt,
              dismissedAt: ev.eventAt,
              snoozeCount: ev.snoozeCount,
            },
            nowMs
          );
          applyOccurrenceCompletionToAlarm(
            ev.alarmId,
            Math.max(nowMs, ev.eventAt, ev.scheduledAt),
            nowMs
          );
          break;
        }
        case 'MISSED': {
          log = repo.recordMissed(
            {
              alarmId: ev.alarmId,
              alarmLabel: ev.alarmLabel || 'Alarm',
              scheduledAt: ev.scheduledAt,
              missedAt: ev.eventAt,
              snoozeCount: ev.snoozeCount,
            },
            nowMs
          );
          applyOccurrenceCompletionToAlarm(
            ev.alarmId,
            Math.max(nowMs, ev.eventAt, ev.scheduledAt),
            nowMs
          );
          break;
        }
        default:
          continue;
      }

      touchedById.set(log.id, log);
    }

    return {
      processedCount: sorted.length,
      logs: Array.from(touchedById.values()),
    };
  }

  async function syncAllAlarmsToNative(
    nowMs: number = Date.now()
  ): Promise<number> {
    const allAlarms = repo.listAlarms();
    const configs: NativeAlarmConfigInput[] = [];

    for (const alarm of allAlarms) {
      let current = alarm;
      if (
        current.enabled &&
        (current.nextTriggerAt === null || current.nextTriggerAt <= nowMs + 1000)
      ) {
        const repeatDays = parseRepeatDays(current.repeatDaysJson);
        const freshTrigger = computeNextAlarmTriggerAt(
          { hour: current.hour, minute: current.minute, repeatDays },
          nowMs
        );
        current = repo.updateNextTriggerAt(current.id, freshTrigger, nowMs);
      }
      configs.push(alarmRecordToNativeConfig(current));
    }

    await bridge.syncAlarms(configs);
    return configs.filter((c) => c.enabled).length;
  }

  async function syncNativeEventsAndReconcile(
    nowMs: number = Date.now()
  ): Promise<{
    ingestedCount: number;
    markedMissedCount: number;
    armedCount: number;
  }> {
    const events = await bridge.drainPendingEvents();
    const { processedCount } = await ingestNativeEvents(events, nowMs);
    const markedMissedCount = repo.markStaleLogsAsMissed(
      nowMs,
      ALARM_MISSED_GRACE_MS
    );
    const armedCount = await syncAllAlarmsToNative(nowMs);
    return {
      ingestedCount: processedCount,
      markedMissedCount,
      armedCount,
    };
  }

  return {
    saveAlarm,
    toggleAlarm,
    deleteAlarm,
    ingestNativeEvents,
    syncAllAlarmsToNative,
    syncNativeEventsAndReconcile,
    isNativeSupported: () => bridge.isSupported(),
    getPermissionStatus: () => bridge.getPermissionStatus(),
    openExactAlarmSettings: () => bridge.openExactAlarmSettings(),
    openFullScreenIntentSettings: () => bridge.openFullScreenIntentSettings(),
    openBatteryOptimizationSettings: () =>
      bridge.openBatteryOptimizationSettings(),
    previewAlarmScreen: (
      label: string = 'Dinacharya Alarm Preview',
      snoozeMinutes: number = 5,
      vibrate: boolean = true
    ) => bridge.previewAlarmScreen(label, snoozeMinutes, vibrate),
  };
}

export type AlarmRuntime = ReturnType<typeof createAlarmRuntime>;
export const alarmRuntime = createAlarmRuntime();
