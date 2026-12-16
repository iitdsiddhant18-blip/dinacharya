/**
 * @jest-environment node
 */
jest.mock('@/db/client', () => ({ db: {} }));

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { drizzle } from 'drizzle-orm/sql-js';
import initSqlJs from 'sql.js';
import * as schema from '@/db/schema';
import { seedDefaults } from '@/db/seed';
import type { DinacharyaDb } from '@/db/types';
import { createAlarmRepository } from '@/repositories/alarm-repo';
import {
  ALARM_MISSED_GRACE_MS,
  computeNextAlarmTriggerAt,
  computeWakeUpStats,
  formatAlarmTime12h,
  formatRepeatDaysSummary,
  formatTimeUntilAlarm,
  toLocalDateKey,
} from '@/services/alarm-logic';
import {
  type AlarmNativeBridge,
  createAlarmRuntime,
} from '@/services/alarm-runtime';
import {
  exportWorkspaceJson,
  restoreWorkspaceJson,
  validateBackupPayload,
} from '@/services/backup-service';
import { isWorkspaceEffectivelyEmpty } from '@/services/cloud-sync-logic';
import {
  cancelNativeAlarm,
  drainNativeAlarmEvents,
  getNativeAlarmPermissionStatus,
  isNativeAlarmSupported,
  type NativeAlarmConfigInput,
  type NativeAlarmEventRecord,
  openBatteryOptimizationSettings,
  openExactAlarmSettings,
  openFullScreenIntentSettings,
  previewNativeAlarmScreen,
  scheduleNativeAlarm,
  syncNativeAlarms,
} from 'dinacharya-alarm';

const MIN_MS = 60_000;
const HOUR_MS = 60 * MIN_MS;
const DAY_MS = 24 * HOUR_MS;

// Wednesday 2026-12-16 07:30 local
const FIXED_NOW = new Date(2026, 11, 16, 7, 30, 0, 0).getTime();

function walkTsFiles(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkTsFiles(full, out);
    else if (full.endsWith('.ts') || full.endsWith('.tsx')) out.push(full);
  }
  return out;
}

async function createMigratedTestDb(): Promise<{
  db: DinacharyaDb;
  close: () => void;
}> {
  const SQL = await initSqlJs();
  const sqlDb = new SQL.Database();
  sqlDb.run('PRAGMA foreign_keys = ON;');

  const drizzleDir = path.join(process.cwd(), 'drizzle');
  const migrationFiles = fs
    .readdirSync(drizzleDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  for (const file of migrationFiles) {
    const rawSql = fs.readFileSync(path.join(drizzleDir, file), 'utf8');
    const statements = rawSql
      .split('--> statement-breakpoint')
      .map((s) => s.trim())
      .filter(Boolean);
    for (const stmt of statements) {
      sqlDb.run(stmt);
    }
  }

  const db = drizzle(sqlDb, { schema }) as unknown as DinacharyaDb;
  seedDefaults(db, FIXED_NOW);
  return { db, close: () => sqlDb.close() };
}

function createMockNativeBridge() {
  const scheduledConfigs: NativeAlarmConfigInput[] = [];
  const canceledIds: string[] = [];
  const syncedBatches: NativeAlarmConfigInput[][] = [];
  let pendingEvents: NativeAlarmEventRecord[] = [];

  const bridge: AlarmNativeBridge = {
    isSupported: () => true,
    getPermissionStatus: async () => ({
      exactAlarm: true,
      fullScreenIntent: true,
      notifications: true,
    }),
    openExactAlarmSettings: async () => true,
    openFullScreenIntentSettings: async () => true,
    openBatteryOptimizationSettings: async () => true,
    scheduleAlarm: async (config) => {
      scheduledConfigs.push(config);
      return config.nextTriggerAt;
    },
    cancelAlarm: async (alarmId) => {
      canceledIds.push(alarmId);
    },
    syncAlarms: async (configs) => {
      syncedBatches.push([...configs]);
    },
    drainPendingEvents: async () => {
      const drained = [...pendingEvents];
      pendingEvents = [];
      return drained;
    },
    previewAlarmScreen: async () => undefined,
  };

  return {
    bridge,
    scheduledConfigs,
    canceledIds,
    syncedBatches,
    setPendingEvents: (events: NativeAlarmEventRecord[]) => {
      pendingEvents = [...events];
    },
  };
}

describe('Phase 9a: Native Android Alarm Clock Engine, SQLite Wake-Up Tracking & Cloud Sync', () => {
  let db: DinacharyaDb;
  let closeDb: () => void;

  beforeEach(async () => {
    const setup = await createMigratedTestDb();
    db = setup.db;
    closeDb = setup.close;
  });

  afterEach(() => {
    closeDb();
  });

  // 1. One-time trigger scheduling (today vs tomorrow)
  it('computeNextAlarmTriggerAt schedules one-time alarms today when ahead and tomorrow when elapsed', () => {
    // 2026-12-16 07:30 -> 08:15 should be today
    const aheadTrigger = computeNextAlarmTriggerAt(
      { hour: 8, minute: 15, repeatDays: [] },
      FIXED_NOW
    );
    expect(aheadTrigger).toBe(
      new Date(2026, 11, 16, 8, 15, 0, 0).getTime()
    );

    // 2026-12-16 07:30 -> 06:45 should advance to tomorrow (2026-12-17)
    const elapsedTrigger = computeNextAlarmTriggerAt(
      { hour: 6, minute: 45, repeatDays: [] },
      FIXED_NOW
    );
    expect(elapsedTrigger).toBe(
      new Date(2026, 11, 17, 6, 45, 0, 0).getTime()
    );
  });

  // 2. Recurring weekday scheduling with week wrap-around
  it('computeNextAlarmTriggerAt handles recurring weekday patterns ([1, 3, 5]) across week wrap-around accurately', () => {
    // FIXED_NOW is Wed (day 3) 07:30 -> Fri (day 5) 07:00
    const nextWedElapsed = computeNextAlarmTriggerAt(
      { hour: 7, minute: 0, repeatDays: [1, 3, 5] },
      FIXED_NOW
    );
    expect(nextWedElapsed).toBe(
      new Date(2026, 11, 18, 7, 0, 0, 0).getTime()
    );

    // Friday (2026-12-18) 09:00 -> wraps over weekend to Monday (2026-12-21)
    const fridayMorning = new Date(2026, 11, 18, 9, 0, 0, 0).getTime();
    const wrappedMonday = computeNextAlarmTriggerAt(
      { hour: 6, minute: 30, repeatDays: [1, 3, 5] },
      fridayMorning
    );
    expect(wrappedMonday).toBe(
      new Date(2026, 11, 21, 6, 30, 0, 0).getTime()
    );
  });

  // 3. Time, repeat summary & countdown formatters
  it('formatAlarmTime12h, formatRepeatDaysSummary, and formatTimeUntilAlarm format edge cases cleanly', () => {
    expect(formatAlarmTime12h(0, 5)).toEqual({
      timeText: '12:05',
      period: 'AM',
      fullLabel: '12:05 AM',
    });
    expect(formatAlarmTime12h(12, 0)).toEqual({
      timeText: '12:00',
      period: 'PM',
      fullLabel: '12:00 PM',
    });
    expect(formatAlarmTime12h(23, 59)).toEqual({
      timeText: '11:59',
      period: 'PM',
      fullLabel: '11:59 PM',
    });

    expect(formatRepeatDaysSummary([])).toBe('Once');
    expect(formatRepeatDaysSummary([0, 1, 2, 3, 4, 5, 6])).toBe('Every day');
    expect(formatRepeatDaysSummary([1, 2, 3, 4, 5])).toBe('Weekdays');
    expect(formatRepeatDaysSummary([6, 0])).toBe('Weekends');
    expect(formatRepeatDaysSummary([5, 1, 3])).toBe('Mon, Wed, Fri');

    expect(formatTimeUntilAlarm(null, FIXED_NOW)).toBe('Off');
    expect(formatTimeUntilAlarm(FIXED_NOW + 30_000, FIXED_NOW)).toBe('Rings in <1m');
    expect(formatTimeUntilAlarm(FIXED_NOW + 45 * MIN_MS, FIXED_NOW)).toBe('Rings in 45m');
    expect(
      formatTimeUntilAlarm(FIXED_NOW + 6 * HOUR_MS + 20 * MIN_MS, FIXED_NOW)
    ).toBe('Rings in 6h 20m');
    expect(
      formatTimeUntilAlarm(FIXED_NOW + 2 * DAY_MS + 4 * HOUR_MS, FIXED_NOW)
    ).toBe('Rings in 2d 4h');
  });

  // 4. Wake-up stats & streaks over 14-day window
  it('computeWakeUpStats computes average wake time, on-time count, snoozes, streaks, and 14-day dailySeries accurately', () => {
    const repo = createAlarmRepository(db);
    const alarm = repo.createAlarm(
      { label: 'Morning Routine', hour: 6, minute: 30, repeatDays: [0, 1, 2, 3, 4, 5, 6] },
      FIXED_NOW
    );

    const dayMinus3Sched = new Date(2026, 11, 13, 6, 30, 0, 0).getTime();
    const dayMinus2Sched = new Date(2026, 11, 14, 6, 30, 0, 0).getTime();
    const dayMinus1Sched = new Date(2026, 11, 15, 6, 30, 0, 0).getTime();
    const todaySched = new Date(2026, 11, 16, 6, 30, 0, 0).getTime();

    // Day -3: missed (breaks earlier streak)
    repo.recordMissed(
      {
        alarmId: alarm.id,
        alarmLabel: alarm.label,
        scheduledAt: dayMinus3Sched,
        missedAt: dayMinus3Sched + HOUR_MS,
        snoozeCount: 0,
      },
      FIXED_NOW
    );
    // Day -2: awake with 1 snooze (6:40 AM -> breaks on-time streak, keeps awake streak)
    repo.recordSnooze(
      {
        alarmId: alarm.id,
        alarmLabel: alarm.label,
        scheduledAt: dayMinus2Sched,
        snoozedAt: dayMinus2Sched + MIN_MS,
        snoozeCount: 1,
      },
      FIXED_NOW
    );
    repo.recordWakeUp(
      {
        alarmId: alarm.id,
        alarmLabel: alarm.label,
        scheduledAt: dayMinus2Sched,
        dismissedAt: dayMinus2Sched + 10 * MIN_MS,
        snoozeCount: 1,
      },
      FIXED_NOW
    );
    // Day -1: on-time awake (6:32 AM, 0 snoozes)
    repo.recordWakeUp(
      {
        alarmId: alarm.id,
        alarmLabel: alarm.label,
        scheduledAt: dayMinus1Sched,
        dismissedAt: dayMinus1Sched + 2 * MIN_MS,
        snoozeCount: 0,
      },
      FIXED_NOW
    );
    // Today: on-time awake (6:30 AM, 0 snoozes)
    repo.recordWakeUp(
      {
        alarmId: alarm.id,
        alarmLabel: alarm.label,
        scheduledAt: todaySched,
        dismissedAt: todaySched,
        snoozeCount: 0,
      },
      FIXED_NOW
    );

    const stats = computeWakeUpStats(repo.listAlarmLogs(50), FIXED_NOW, 14);
    expect(stats.windowDays).toBe(14);
    expect(stats.totalLogs).toBe(4);
    expect(stats.awakeCount).toBe(3);
    expect(stats.missedCount).toBe(1);
    expect(stats.onTimeCount).toBe(2);
    expect(stats.totalSnoozes).toBe(1);
    expect(stats.averageSnoozesPerAwakeDay).toBe(0.3);
    // Wake times: 6:40 (400), 6:32 (392), 6:30 (390) => avg = 394 => 6:34 AM
    expect(stats.averageWakeMinuteOfDay).toBe(394);
    expect(stats.averageWakeTimeLabel).toBe('6:34 AM');
    expect(stats.awakeStreakDays).toBe(3);
    expect(stats.onTimeStreakDays).toBe(2);
    expect(stats.todayLog?.dateKey).toBe(toLocalDateKey(FIXED_NOW));
    expect(stats.dailySeries).toHaveLength(14);
    expect(stats.dailySeries[13]?.status).toBe('awake');
    expect(stats.dailySeries[10]?.status).toBe('missed');
  });

  // 5. Real sql.js migration + AlarmRepo CRUD & validation
  it('migrates alarms and alarm_logs cleanly and enforces AlarmRepo CRUD and validation rules', () => {
    const repo = createAlarmRepository(db);

    const created = repo.createAlarm(
      {
        label: 'Workout',
        hour: 6,
        minute: 15,
        repeatDays: [1, 3, 5],
        snoozeMinutes: 10,
        maxSnoozes: 2,
        vibrate: true,
      },
      FIXED_NOW
    );
    expect(created.label).toBe('Workout');
    expect(created.enabled).toBe(true);
    expect(created.snoozeMinutes).toBe(10);

    const updated = repo.updateAlarm(
      created.id,
      { label: 'Morning Run', hour: 5, minute: 45 },
      FIXED_NOW + 1000
    );
    expect(updated.label).toBe('Morning Run');
    expect(updated.hour).toBe(5);
    expect(updated.minute).toBe(45);

    const toggled = repo.toggleAlarm(created.id, false, FIXED_NOW + 2000);
    expect(toggled.enabled).toBe(false);
    expect(toggled.nextTriggerAt).toBeNull();
    expect(repo.listAlarms()).toHaveLength(1);

    expect(() =>
      repo.createAlarm({ hour: 25, minute: 0 }, FIXED_NOW)
    ).toThrow(/hour/i);
    expect(() =>
      repo.createAlarm({ hour: 7, minute: 60 }, FIXED_NOW)
    ).toThrow(/minute/i);
    expect(() =>
      repo.createAlarm({ hour: 7, minute: 0, snoozeMinutes: 45 }, FIXED_NOW)
    ).toThrow(/snooze/i);
    expect(() =>
      repo.createAlarm({ hour: 7, minute: 0, maxSnoozes: 20 }, FIXED_NOW)
    ).toThrow(/snooze/i);
  });

  // 6. alarmRuntime.saveAlarm persists & calls native scheduleAlarm
  it('alarmRuntime.saveAlarm persists alarm and calls native scheduleAlarm with exact fields', async () => {
    const repo = createAlarmRepository(db);
    const mock = createMockNativeBridge();
    const runtime = createAlarmRuntime({ alarmRepo: repo, nativeBridge: mock.bridge });

    const saved = await runtime.saveAlarm(
      {
        label: 'Study Block',
        hour: 9,
        minute: 0,
        repeatDays: [1, 2, 3, 4, 5],
        snoozeMinutes: 7,
        maxSnoozes: 4,
      },
      FIXED_NOW
    );

    expect(repo.getAlarmById(saved.id)?.label).toBe('Study Block');
    expect(mock.scheduledConfigs).toHaveLength(1);
    expect(mock.scheduledConfigs[0]).toMatchObject({
      id: saved.id,
      hour: 9,
      minute: 0,
      repeatDays: [1, 2, 3, 4, 5],
      snoozeMinutes: 7,
      maxSnoozes: 4,
      nextTriggerAt: saved.nextTriggerAt,
    });
  });

  // 7. FIRED -> SNOOZED -> SNOOZED -> DISMISSED sequence
  it('alarmRuntime.ingestNativeEvents records FIRED -> SNOOZED -> SNOOZED -> DISMISSED into a single accurate awake log', async () => {
    const repo = createAlarmRepository(db);
    const mock = createMockNativeBridge();
    const runtime = createAlarmRuntime({ alarmRepo: repo, nativeBridge: mock.bridge });

    const alarm = await runtime.saveAlarm(
      { label: 'Deep Work', hour: 8, minute: 0, repeatDays: [1, 2, 3, 4, 5] },
      FIXED_NOW
    );
    const scheduledAt = alarm.nextTriggerAt!;

    const events: NativeAlarmEventRecord[] = [
      {
        eventId: 'ev-1',
        alarmId: alarm.id,
        alarmLabel: alarm.label,
        eventType: 'FIRED',
        scheduledAt,
        eventAt: scheduledAt + 1000,
        snoozeCount: 0,
      },
      {
        eventId: 'ev-2',
        alarmId: alarm.id,
        alarmLabel: alarm.label,
        eventType: 'SNOOZED',
        scheduledAt,
        eventAt: scheduledAt + 1 * MIN_MS,
        snoozeCount: 1,
      },
      {
        eventId: 'ev-3',
        alarmId: alarm.id,
        alarmLabel: alarm.label,
        eventType: 'SNOOZED',
        scheduledAt,
        eventAt: scheduledAt + 6 * MIN_MS,
        snoozeCount: 2,
      },
      {
        eventId: 'ev-4',
        alarmId: alarm.id,
        alarmLabel: alarm.label,
        eventType: 'DISMISSED',
        scheduledAt,
        eventAt: scheduledAt + 12 * MIN_MS,
        snoozeCount: 2,
      },
    ];

    await runtime.ingestNativeEvents(events, scheduledAt + 12 * MIN_MS);

    const logs = repo.listAlarmLogs(10);
    expect(logs).toHaveLength(1);
    expect(logs[0]?.status).toBe('awake');
    expect(logs[0]?.snoozeCount).toBe(2);
    expect(JSON.parse(logs[0]!.snoozeTimestampsJson)).toEqual([
      scheduledAt + 1 * MIN_MS,
      scheduledAt + 6 * MIN_MS,
    ]);
    expect(logs[0]?.wakeDelayMinutes).toBe(12);
  });

  // 8. One-time auto-disable vs recurring next-day advance on DISMISSED
  it('auto-disables one-time alarms upon DISMISSED while advancing nextTriggerAt for recurring alarms', async () => {
    const repo = createAlarmRepository(db);
    const mock = createMockNativeBridge();
    const runtime = createAlarmRuntime({ alarmRepo: repo, nativeBridge: mock.bridge });

    const oneTime = await runtime.saveAlarm(
      { label: 'Flight Check-In', hour: 8, minute: 0, repeatDays: [] },
      FIXED_NOW
    );
    const recurring = await runtime.saveAlarm(
      {
        label: 'Daily Standup',
        hour: 9,
        minute: 0,
        repeatDays: [0, 1, 2, 3, 4, 5, 6],
      },
      FIXED_NOW
    );

    const oneTimeSched = oneTime.nextTriggerAt!;
    const recurringSched = recurring.nextTriggerAt!;

    await runtime.ingestNativeEvents(
      [
        {
          eventId: 'ot-dismiss',
          alarmId: oneTime.id,
          alarmLabel: oneTime.label,
          eventType: 'DISMISSED',
          scheduledAt: oneTimeSched,
          eventAt: oneTimeSched + 2 * MIN_MS,
          snoozeCount: 0,
        },
        {
          eventId: 'rec-dismiss',
          alarmId: recurring.id,
          alarmLabel: recurring.label,
          eventType: 'DISMISSED',
          scheduledAt: recurringSched,
          eventAt: recurringSched + 3 * MIN_MS,
          snoozeCount: 0,
        },
      ],
      recurringSched + 3 * MIN_MS
    );

    const reloadedOneTime = repo.getAlarmById(oneTime.id)!;
    const reloadedRecurring = repo.getAlarmById(recurring.id)!;

    expect(reloadedOneTime.enabled).toBe(false);
    expect(reloadedOneTime.nextTriggerAt).toBeNull();
    expect(reloadedRecurring.enabled).toBe(true);
    expect(reloadedRecurring.nextTriggerAt).toBe(
      new Date(2026, 11, 17, 9, 0, 0, 0).getTime()
    );
  });

  // 9. MISSED native timeout events
  it('alarmRuntime.ingestNativeEvents records native MISSED auto-timeout events cleanly as missed', async () => {
    const repo = createAlarmRepository(db);
    const mock = createMockNativeBridge();
    const runtime = createAlarmRuntime({ alarmRepo: repo, nativeBridge: mock.bridge });

    const alarm = await runtime.saveAlarm(
      { label: 'Early Train', hour: 8, minute: 0, repeatDays: [] },
      FIXED_NOW
    );
    const sched = alarm.nextTriggerAt!;

    await runtime.ingestNativeEvents(
      [
        {
          eventId: 'm-1',
          alarmId: alarm.id,
          alarmLabel: alarm.label,
          eventType: 'MISSED',
          scheduledAt: sched,
          eventAt: sched + 10 * MIN_MS,
          snoozeCount: 0,
        },
      ],
      sched + 10 * MIN_MS
    );

    const logs = repo.listAlarmLogs(10);
    expect(logs).toHaveLength(1);
    expect(logs[0]?.status).toBe('missed');
    expect(repo.getAlarmById(alarm.id)?.enabled).toBe(false);
  });

  // 10. Cloud backup round-trip + isWorkspaceEffectivelyEmpty + native re-arming
  it('preserves alarms and alarm_logs across backup round-trip and re-arms native alarms post-restore', async () => {
    const repo = createAlarmRepository(db);
    const alarm = repo.createAlarm(
      { label: 'Meditation', hour: 6, minute: 0, repeatDays: [0, 1, 2, 3, 4, 5, 6] },
      FIXED_NOW
    );
    repo.recordWakeUp(
      {
        alarmId: alarm.id,
        alarmLabel: alarm.label,
        scheduledAt: new Date(2026, 11, 16, 6, 0, 0, 0).getTime(),
        dismissedAt: new Date(2026, 11, 16, 6, 2, 0, 0).getTime(),
        snoozeCount: 0,
      },
      FIXED_NOW
    );

    const rawBackup = exportWorkspaceJson(db, '1.0.0', FIXED_NOW);
    const parsedBackup = JSON.parse(rawBackup);
    expect(parsedBackup.counts.alarms).toBe(1);
    expect(parsedBackup.counts.alarmLogs).toBe(1);
    expect(isWorkspaceEffectivelyEmpty(parsedBackup)).toBe(false);

    const fresh = await createMigratedTestDb();
    try {
      const emptyBackup = JSON.parse(exportWorkspaceJson(fresh.db, '1.0.0', FIXED_NOW));
      expect(isWorkspaceEffectivelyEmpty(emptyBackup)).toBe(true);

      const summary = restoreWorkspaceJson(fresh.db, rawBackup, FIXED_NOW + 5000);
      expect(summary.counts.alarms).toBe(1);
      expect(summary.counts.alarmLogs).toBe(1);

      const freshRepo = createAlarmRepository(fresh.db);
      expect(freshRepo.listAlarms()).toHaveLength(1);
      expect(freshRepo.listAlarmLogs(10)).toHaveLength(1);

      const mock = createMockNativeBridge();
      const freshRuntime = createAlarmRuntime({
        alarmRepo: freshRepo,
        nativeBridge: mock.bridge,
      });
      const armed = await freshRuntime.syncAllAlarmsToNative(FIXED_NOW + 5000);
      expect(armed).toBe(1);
      expect(mock.syncedBatches).toHaveLength(1);
      expect(mock.syncedBatches[0]).toHaveLength(1);
      expect(mock.syncedBatches[0][0]?.nextTriggerAt).toBeGreaterThan(
        FIXED_NOW + 5000
      );
    } finally {
      fresh.close();
    }
  });

  // 11. Native module structural check
  it('verifies all 13 files of modules/dinacharya-alarm exist in the exact directory structure', () => {
    const root = path.join(process.cwd(), 'modules', 'dinacharya-alarm');
    const kotlinDir = path.join(
      root,
      'android',
      'src',
      'main',
      'java',
      'com',
      'siddharya314',
      'dinacharya',
      'alarm'
    );
    const expectedFiles = [
      path.join(root, 'package.json'),
      path.join(root, 'expo-module.config.json'),
      path.join(root, 'src', 'index.ts'),
      path.join(root, 'android', 'build.gradle'),
      path.join(root, 'android', 'src', 'main', 'AndroidManifest.xml'),
      path.join(kotlinDir, 'AlarmModels.kt'),
      path.join(kotlinDir, 'AlarmPrefsStore.kt'),
      path.join(kotlinDir, 'AlarmScheduler.kt'),
      path.join(kotlinDir, 'AlarmReceiver.kt'),
      path.join(kotlinDir, 'AlarmBootReceiver.kt'),
      path.join(kotlinDir, 'AlarmForegroundService.kt'),
      path.join(kotlinDir, 'AlarmRingActivity.kt'),
      path.join(kotlinDir, 'DinacharyaAlarmModule.kt'),
    ];

    for (const filePath of expectedFiles) {
      expect(fs.existsSync(filePath)).toBe(true);
    }
  });

  // 12. Negative guardrail: Kotlin APIs + zero XML R.layout dependencies
  it('enforces real Android native alarm APIs across Kotlin sources with zero R.layout dependencies', () => {
    const kotlinDir = path.join(
      process.cwd(),
      'modules',
      'dinacharya-alarm',
      'android',
      'src',
      'main',
      'java',
      'com',
      'siddharya314',
      'dinacharya',
      'alarm'
    );
    const manifest = fs.readFileSync(
      path.join(
        process.cwd(),
        'modules',
        'dinacharya-alarm',
        'android',
        'src',
        'main',
        'AndroidManifest.xml'
      ),
      'utf8'
    );
    const combinedKotlin = fs
      .readdirSync(kotlinDir)
      .filter((f) => f.endsWith('.kt'))
      .map((f) => fs.readFileSync(path.join(kotlinDir, f), 'utf8'))
      .join('\n');

    expect(combinedKotlin).toContain('setAlarmClock');
    expect(combinedKotlin).toContain('AudioAttributes.USAGE_ALARM');
    expect(combinedKotlin).toContain('isLooping = true');
    expect(combinedKotlin).toContain('setFullScreenIntent');
    expect(combinedKotlin).toContain('setShowWhenLocked');
    expect(combinedKotlin).toContain('setTurnScreenOn');
    expect(combinedKotlin).toContain('FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK');
    expect(combinedKotlin).toContain('FLAG_IMMUTABLE');
    expect(combinedKotlin).toContain('RECEIVER_NOT_EXPORTED');
    expect(manifest).toContain('BOOT_COMPLETED');

    const ringActivity = fs.readFileSync(
      path.join(kotlinDir, 'AlarmRingActivity.kt'),
      'utf8'
    );
    expect(ringActivity).not.toContain('R.layout');
  });

  // 13. Negative guardrail: dinacharya-alarm JS bridge degrades safely when native module is absent
  it('degrades cleanly without throwing when native DinacharyaAlarm module is absent in Jest/Web', async () => {
    expect(isNativeAlarmSupported()).toBe(false);
    await expect(getNativeAlarmPermissionStatus()).resolves.toEqual({
      exactAlarm: false,
      fullScreenIntent: false,
      notifications: false,
    });
    await expect(openExactAlarmSettings()).resolves.toBe(false);
    await expect(openFullScreenIntentSettings()).resolves.toBe(false);
    await expect(openBatteryOptimizationSettings()).resolves.toBe(false);
    await expect(
      scheduleNativeAlarm({
        id: 'noop',
        label: 'Test',
        hour: 7,
        minute: 0,
        repeatDays: [],
        enabled: true,
        snoozeMinutes: 5,
        maxSnoozes: 3,
        vibrate: true,
        soundKey: 'default',
        nextTriggerAt: FIXED_NOW + HOUR_MS,
      })
    ).resolves.toBeNull();
    await expect(cancelNativeAlarm('noop')).resolves.toBeUndefined();
    await expect(syncNativeAlarms([])).resolves.toBeUndefined();
    await expect(drainNativeAlarmEvents()).resolves.toEqual([]);
    await expect(previewNativeAlarmScreen()).resolves.toBeUndefined();
  });

  // 14. Negative guardrail: Deleting an alarm preserves historical alarm_logs with alarm_id = NULL
  it('preserves historical alarm_logs rows with alarmId = null when parent alarm is deleted', () => {
    const repo = createAlarmRepository(db);
    const alarm = repo.createAlarm(
      { label: 'Old Schedule', hour: 6, minute: 0 },
      FIXED_NOW
    );
    const sched = alarm.nextTriggerAt!;
    const log = repo.recordWakeUp(
      {
        alarmId: alarm.id,
        alarmLabel: alarm.label,
        scheduledAt: sched,
        dismissedAt: sched + 4 * MIN_MS,
        snoozeCount: 0,
      },
      FIXED_NOW
    );

    expect(repo.deleteAlarm(alarm.id)).toBe(true);
    expect(repo.getAlarmById(alarm.id)).toBeUndefined();

    const logs = repo.listAlarmLogs(10);
    expect(logs).toHaveLength(1);
    expect(logs[0]?.id).toBe(log.id);
    expect(logs[0]?.alarmId).toBeNull();
    expect(logs[0]?.alarmLabel).toBe('Old Schedule');
  });

  // 15. Negative guardrail: Idempotent ingestion on duplicate events
  it('deduplicates re-ingested FIRED/SNOOZED/DISMISSED events without duplicate logs or inflated snooze counts', async () => {
    const repo = createAlarmRepository(db);
    const mock = createMockNativeBridge();
    const runtime = createAlarmRuntime({ alarmRepo: repo, nativeBridge: mock.bridge });

    const alarm = await runtime.saveAlarm(
      { label: 'Consistency', hour: 8, minute: 30, repeatDays: [0, 1, 2, 3, 4, 5, 6] },
      FIXED_NOW
    );
    const sched = alarm.nextTriggerAt!;

    const batch: NativeAlarmEventRecord[] = [
      {
        eventId: 'e1',
        alarmId: alarm.id,
        alarmLabel: alarm.label,
        eventType: 'FIRED',
        scheduledAt: sched,
        eventAt: sched,
        snoozeCount: 0,
      },
      {
        eventId: 'e2',
        alarmId: alarm.id,
        alarmLabel: alarm.label,
        eventType: 'SNOOZED',
        scheduledAt: sched,
        eventAt: sched + 5 * MIN_MS,
        snoozeCount: 1,
      },
      {
        eventId: 'e3',
        alarmId: alarm.id,
        alarmLabel: alarm.label,
        eventType: 'DISMISSED',
        scheduledAt: sched,
        eventAt: sched + 10 * MIN_MS,
        snoozeCount: 1,
      },
    ];

    await runtime.ingestNativeEvents(batch, sched + 10 * MIN_MS);
    await runtime.ingestNativeEvents(batch, sched + 11 * MIN_MS);

    const logs = repo.listAlarmLogs(10);
    expect(logs).toHaveLength(1);
    expect(logs[0]?.snoozeCount).toBe(1);
    expect(JSON.parse(logs[0]!.snoozeTimestampsJson)).toEqual([sched + 5 * MIN_MS]);
    expect(logs[0]?.status).toBe('awake');
  });

  // 16. Negative guardrail: Legacy v1 backup JSON without alarms/alarmLogs restores cleanly
  it('validates and restores legacy v1 backup payloads that omit alarms and alarmLogs keys cleanly', () => {
    const rawFull = exportWorkspaceJson(db, '1.0.0', FIXED_NOW);
    const legacyObj = JSON.parse(rawFull);
    delete legacyObj.counts.alarms;
    delete legacyObj.counts.alarmLogs;
    delete legacyObj.data.alarms;
    delete legacyObj.data.alarmLogs;

    const legacyJson = JSON.stringify(legacyObj);
    const validation = validateBackupPayload(legacyJson);
    expect(validation.valid).toBe(true);
    if (validation.valid) {
      expect(validation.summary.alarms).toBe(0);
      expect(validation.summary.alarmLogs).toBe(0);
    }

    const summary = restoreWorkspaceJson(db, legacyJson, FIXED_NOW + 1000);
    expect(summary.counts.alarms).toBe(0);
    expect(summary.counts.alarmLogs).toBe(0);
  });

  // 17. Negative guardrail: markStaleLogsAsMissed transitions stale logs without touching awake logs
  it('markStaleLogsAsMissed marks stale ringing/snoozed logs missed without modifying awake logs', () => {
    const repo = createAlarmRepository(db);
    const alarm = repo.createAlarm(
      { label: 'Focus Wake', hour: 6, minute: 0, repeatDays: [0, 1, 2, 3, 4, 5, 6] },
      FIXED_NOW
    );

    const staleSched = FIXED_NOW - 2 * HOUR_MS;
    const recentSched = FIXED_NOW - 10 * MIN_MS;
    const awakeSched = FIXED_NOW - 3 * HOUR_MS;

    const staleLog = repo.recordFired(
      {
        alarmId: alarm.id,
        alarmLabel: alarm.label,
        scheduledAt: staleSched,
        firedAt: staleSched,
      },
      staleSched
    );
    const recentLog = repo.recordSnooze(
      {
        alarmId: alarm.id,
        alarmLabel: alarm.label,
        scheduledAt: recentSched,
        snoozedAt: recentSched + 5 * MIN_MS,
        snoozeCount: 1,
      },
      recentSched
    );
    const awakeLog = repo.recordWakeUp(
      {
        alarmId: alarm.id,
        alarmLabel: alarm.label,
        scheduledAt: awakeSched,
        dismissedAt: awakeSched + 3 * MIN_MS,
        snoozeCount: 0,
      },
      awakeSched
    );

    const marked = repo.markStaleLogsAsMissed(FIXED_NOW, ALARM_MISSED_GRACE_MS);
    expect(marked).toBe(1);

    const byId = new Map(repo.listAlarmLogs(20).map((l) => [l.id, l]));
    expect(byId.get(staleLog.id)?.status).toBe('missed');
    expect(byId.get(recentLog.id)?.status).toBe('snoozed');
    expect(byId.get(awakeLog.id)?.status).toBe('awake');
  });

  // 18. Architectural guardrail: no project-root android/, app.json untouched, UI boundaries clean
  it('enforces clean CNG architecture: no root android/, app.json unmodified, and zero UI DB/callback violations', () => {
    const root = process.cwd();
    expect(fs.existsSync(path.join(root, 'android'))).toBe(false);
    expect(fs.existsSync(path.join(root, 'ios'))).toBe(false);

    const changed = execFileSync('git', ['diff', '--name-only', 'app.json'], {
      cwd: root,
      encoding: 'utf8',
    }).trim();
    expect(changed).toBe('');

    const uiFiles = [
      ...walkTsFiles(path.join(root, 'src', 'app')),
      ...walkTsFiles(path.join(root, 'src', 'components')),
    ];
    for (const file of uiFiles) {
      const content = fs.readFileSync(file, 'utf8');
      expect(content).not.toMatch(/@\/db\/(client|schema)/);
      expect(content).not.toMatch(/@react-navigation\/(native|core)/);
      expect(content).not.toMatch(/style=\{\(\s*\{\s*pressed/);
    }
  });
});
