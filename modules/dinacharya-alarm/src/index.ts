import { requireOptionalNativeModule } from 'expo-modules-core';
import { Platform } from 'react-native';

export interface NativeAlarmConfigInput {
  id: string;
  label: string;
  hour: number;
  minute: number;
  repeatDays: number[];
  enabled: boolean;
  snoozeMinutes: number;
  maxSnoozes: number;
  vibrate: boolean;
  soundKey: string;
  nextTriggerAt: number | null;
}

export type NativeAlarmEventType = 'FIRED' | 'SNOOZED' | 'DISMISSED' | 'MISSED';

export interface NativeAlarmEventRecord {
  eventId: string;
  alarmId: string;
  alarmLabel: string;
  eventType: NativeAlarmEventType;
  scheduledAt: number;
  eventAt: number;
  snoozeCount: number;
}

export interface NativeAlarmPermissionStatus {
  exactAlarm: boolean;
  fullScreenIntent: boolean;
  notifications: boolean;
}

export interface NativeAlarmBridge {
  isNativeAlarmSupported(): boolean;
  getPermissionStatus(): Promise<NativeAlarmPermissionStatus>;
  openExactAlarmSettings(): Promise<boolean>;
  openFullScreenIntentSettings(): Promise<boolean>;
  openBatteryOptimizationSettings(): Promise<boolean>;
  scheduleAlarm(configJson: string): Promise<number>;
  cancelAlarm(alarmId: string): Promise<void>;
  syncAlarms(alarmsJson: string): Promise<void>;
  drainPendingEvents(): Promise<string>;
  previewAlarmScreen(label: string, snoozeMinutes: number, vibrate: boolean): Promise<void>;
}

const DEFAULT_PERMISSION_STATUS: NativeAlarmPermissionStatus = {
  exactAlarm: false,
  fullScreenIntent: false,
  notifications: false,
};

function getNativeModule(): NativeAlarmBridge | null {
  if (Platform.OS !== 'android') {
    return null;
  }
  try {
    return requireOptionalNativeModule<NativeAlarmBridge>('DinacharyaAlarm');
  } catch {
    return null;
  }
}

export function isNativeAlarmSupported(): boolean {
  const mod = getNativeModule();
  if (!mod) return false;
  try {
    return Boolean(mod.isNativeAlarmSupported());
  } catch {
    return false;
  }
}

export async function getNativeAlarmPermissionStatus(): Promise<NativeAlarmPermissionStatus> {
  const mod = getNativeModule();
  if (!mod) {
    return { ...DEFAULT_PERMISSION_STATUS };
  }
  try {
    return await mod.getPermissionStatus();
  } catch {
    return { ...DEFAULT_PERMISSION_STATUS };
  }
}

export async function openExactAlarmSettings(): Promise<boolean> {
  const mod = getNativeModule();
  if (!mod) return false;
  try {
    return await mod.openExactAlarmSettings();
  } catch {
    return false;
  }
}

export async function openFullScreenIntentSettings(): Promise<boolean> {
  const mod = getNativeModule();
  if (!mod) return false;
  try {
    return await mod.openFullScreenIntentSettings();
  } catch {
    return false;
  }
}

export async function openBatteryOptimizationSettings(): Promise<boolean> {
  const mod = getNativeModule();
  if (!mod) return false;
  try {
    return await mod.openBatteryOptimizationSettings();
  } catch {
    return false;
  }
}

export async function scheduleNativeAlarm(
  config: NativeAlarmConfigInput
): Promise<number | null> {
  const mod = getNativeModule();
  if (!mod) return null;
  try {
    const triggerMs = await mod.scheduleAlarm(JSON.stringify(config));
    return triggerMs > 0 ? triggerMs : null;
  } catch {
    return null;
  }
}

export async function cancelNativeAlarm(alarmId: string): Promise<void> {
  const mod = getNativeModule();
  if (!mod) return;
  try {
    await mod.cancelAlarm(alarmId);
  } catch {
    // Safe fallback if native module is missing or canceled already
  }
}

export async function syncNativeAlarms(
  configs: readonly NativeAlarmConfigInput[]
): Promise<void> {
  const mod = getNativeModule();
  if (!mod) return;
  try {
    await mod.syncAlarms(JSON.stringify(configs));
  } catch {
    // Safe no-op when native module unavailable
  }
}

export async function drainNativeAlarmEvents(): Promise<NativeAlarmEventRecord[]> {
  const mod = getNativeModule();
  if (!mod) return [];
  try {
    const raw = await mod.drainPendingEvents();
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as NativeAlarmEventRecord[]) : [];
  } catch {
    return [];
  }
}

export async function previewNativeAlarmScreen(
  label: string = 'Dinacharya Alarm Preview',
  snoozeMinutes: number = 5,
  vibrate: boolean = true
): Promise<void> {
  const mod = getNativeModule();
  if (!mod) return;
  try {
    await mod.previewAlarmScreen(label, snoozeMinutes, vibrate);
  } catch {
    // Safe no-op on non-native environments
  }
}
