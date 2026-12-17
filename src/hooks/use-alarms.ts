import type { NativeAlarmPermissionStatus } from 'dinacharya-alarm';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import { alarmQueries, alarmRepo } from '@/repositories/alarm-repo';
import { computeWakeUpStats } from '@/services/alarm-logic';
import { alarmRuntime, type SaveAlarmInput } from '@/services/alarm-runtime';
import {
  evaluatePermissionHealth,
  findNextEnabledAlarm,
} from '@/utils/alarm-ui-helpers';

const INITIAL_PERMISSION_STATUS: NativeAlarmPermissionStatus = {
  exactAlarm: false,
  fullScreenIntent: false,
  notifications: false,
};

export interface ManualWakeUpInput {
  alarmId?: string | null;
  alarmLabel: string;
  scheduledAt: number;
  dismissedAt: number;
  snoozeCount?: number;
}

export function useAlarms() {
  const { data: alarms = [] } = useLiveQuery(alarmQueries.allAlarms());
  const { data: alarmLogs = [] } = useLiveQuery(alarmQueries.recentLogs(60));

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [permissionStatus, setPermissionStatus] =
    useState<NativeAlarmPermissionStatus>(INITIAL_PERMISSION_STATUS);

  const nativeSupported = alarmRuntime.isNativeSupported();

  const refreshPermissions = useCallback(async () => {
    const next = await alarmRuntime.getPermissionStatus();
    setPermissionStatus(next);
  }, []);

  useEffect(() => {
    void refreshPermissions();

    const interval = setInterval(() => {
      setNowMs(Date.now());
    }, 30_000);

    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        setNowMs(Date.now());
        void refreshPermissions();
      }
    });

    return () => {
      clearInterval(interval);
      subscription.remove();
    };
  }, [refreshPermissions]);

  const nextAlarm = useMemo(
    () => findNextEnabledAlarm(alarms, nowMs),
    [alarms, nowMs]
  );

  const wakeStats = useMemo(
    () => computeWakeUpStats(alarmLogs, nowMs, 14),
    [alarmLogs, nowMs]
  );

  const permissionHealth = useMemo(
    () => evaluatePermissionHealth(permissionStatus, nativeSupported),
    [permissionStatus, nativeSupported]
  );

  const saveAlarm = useCallback(async (input: SaveAlarmInput) => {
    const currentNow = Date.now();
    const saved = await alarmRuntime.saveAlarm(input, currentNow);
    setNowMs(currentNow);
    return saved;
  }, []);

  const toggleAlarm = useCallback(async (id: string, enabled: boolean) => {
    const currentNow = Date.now();
    const updated = await alarmRuntime.toggleAlarm(id, enabled, currentNow);
    setNowMs(currentNow);
    return updated;
  }, []);

  const deleteAlarm = useCallback(async (id: string) => {
    const currentNow = Date.now();
    const removed = await alarmRuntime.deleteAlarm(id);
    setNowMs(currentNow);
    return removed;
  }, []);

  const logManualWakeUp = useCallback((input: ManualWakeUpInput) => {
    const currentNow = Date.now();
    const log = alarmRepo.logManualWakeUp(input, currentNow);
    setNowMs(currentNow);
    return log;
  }, []);

  const previewAlarm = useCallback(
    async (label?: string, snoozeMinutes?: number, vibrate?: boolean) => {
      await alarmRuntime.previewAlarmScreen(label, snoozeMinutes, vibrate);
    },
    []
  );

  const refreshNativeEvents = useCallback(async () => {
    const currentNow = Date.now();
    const res = await alarmRuntime.syncNativeEventsAndReconcile(currentNow);
    await refreshPermissions();
    setNowMs(currentNow);
    return res;
  }, [refreshPermissions]);

  return {
    alarms,
    alarmLogs,
    nowMs,
    nativeSupported,
    permissionStatus,
    permissionHealth,
    nextAlarm,
    wakeStats,
    saveAlarm,
    toggleAlarm,
    deleteAlarm,
    logManualWakeUp,
    previewAlarm,
    refreshNativeEvents,
    refreshPermissions,
    openExactAlarmSettings: alarmRuntime.openExactAlarmSettings,
    openFullScreenIntentSettings: alarmRuntime.openFullScreenIntentSettings,
    openBatteryOptimizationSettings:
      alarmRuntime.openBatteryOptimizationSettings,
  };
}
