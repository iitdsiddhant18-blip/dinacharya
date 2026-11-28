/**
 * @jest-environment node
 */
import fs from 'node:fs';
import path from 'node:path';
import { drizzle } from 'drizzle-orm/sql-js';
import initSqlJs from 'sql.js';
import * as schema from '@/db/schema';
import { seedDefaults } from '@/db/seed';
import type { DinacharyaDb } from '@/db/types';
import { createReminderRepo } from '@/repositories/reminder-repo';
import { createSettingsRepo } from '@/repositories/settings-repo';
import { createTaskRepo } from '@/repositories/task-repo';
import {
  NOTIFICATION_ACTIONS,
  NOTIFICATION_CHANNELS,
  TASK_REMINDER_CATEGORY_ID,
  type NotificationDriver,
  type NotificationPermissionState,
  type ScheduledOsNotification,
  type ScheduleNotificationRequest,
} from '@/services/notification-driver';
import {
  computeSnoozeTriggerAt,
  computeTaskReminderTriggerAt,
  createNotificationService,
  MAX_SCHEDULED_TASK_REMINDERS,
} from '@/services/notification-service';

const FIXED_NOW = new Date(2026, 10, 29, 7, 0, 0, 0).getTime(); // Sun Nov 29 2026, 07:00 local
const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

function createFakeNotificationDriver() {
  let nextId = 1;
  let setupCalls = 0;
  let permission: NotificationPermissionState = 'granted';
  const scheduled = new Map<string, ScheduleNotificationRequest & { identifier: string }>();

  const driver: NotificationDriver = {
    async ensureSetup() {
      setupCalls++;
    },
    async getPermissionStatus() {
      return permission;
    },
    async requestPermission() {
      return permission;
    },
    async schedule(request) {
      const identifier = `os-notif-${nextId++}`;
      scheduled.set(identifier, { ...request, identifier });
      return identifier;
    },
    async cancel(notificationId) {
      scheduled.delete(notificationId);
    },
    async getAllScheduled(): Promise<ScheduledOsNotification[]> {
      return Array.from(scheduled.values()).map((item) => ({
        identifier: item.identifier,
        title: item.title,
        body: item.body,
        data: item.data,
      }));
    },
  };

  return {
    driver,
    scheduled,
    getSetupCalls: () => setupCalls,
    setPermission: (p: NotificationPermissionState) => {
      permission = p;
    },
    clearOsQueue: () => scheduled.clear(),
  };
}

async function createMigratedTestDb(): Promise<{ db: DinacharyaDb; close: () => void }> {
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

describe('Part 3b-i: NotificationService, ReminderRepo, Reconciler & Actions (real SQLite)', () => {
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

  // 1. Happy path: timed trigger math vs all-day 09:00 anchor
  it('computes exact triggerAt for timed tasks and anchors all-day reminders to 09:00 local', () => {
    const timedDue = new Date(2026, 10, 29, 14, 30, 0, 0).getTime();
    expect(computeTaskReminderTriggerAt(timedDue, true, 15)).toBe(
      new Date(2026, 10, 29, 14, 15, 0, 0).getTime()
    );

    const allDayDue = new Date(2026, 10, 29, 23, 59, 59, 999).getTime();
    expect(computeTaskReminderTriggerAt(allDayDue, false, 15)).toBe(
      new Date(2026, 10, 29, 8, 45, 0, 0).getTime()
    );
    expect(computeTaskReminderTriggerAt(allDayDue, false, 0)).toBe(
      new Date(2026, 10, 29, 9, 0, 0, 0).getTime()
    );
  });

  // 2. Happy path: scheduleTaskReminders persists OS notificationId in SQLite & replaces cleanly
  it('schedules a timed task reminder, stores notificationId in SQLite, and cancels old on reschedule', async () => {
    const fake = createFakeNotificationDriver();
    const taskRepo = createTaskRepo(db);
    const reminderRepo = createReminderRepo(db);
    const service = createNotificationService(db, fake.driver);

    const due = new Date(2026, 10, 29, 10, 0, 0, 0).getTime();
    const task = taskRepo.create(
      { title: 'Submit lab report', dueAt: due, hasTime: true, reminderOffsetMin: 15 },
      FIXED_NOW
    );

    const count1 = await service.scheduleTaskReminders(task.id, FIXED_NOW);
    expect(count1).toBe(1);
    expect(fake.scheduled.size).toBe(1);

    const dbRows1 = reminderRepo.listActiveByTask(task.id);
    expect(dbRows1).toHaveLength(1);
    const firstOsId = dbRows1[0].notificationId!;
    expect(fake.scheduled.get(firstOsId)?.channelId).toBe(NOTIFICATION_CHANNELS.reminders);
    expect(fake.scheduled.get(firstOsId)?.categoryIdentifier).toBe(TASK_REMINDER_CATEGORY_ID);

    // Reschedule after editing due time -> old OS notification cancelled, new one created
    taskRepo.update(task.id, { dueAt: due + 2 * HOUR_MS }, FIXED_NOW + 1000);
    const count2 = await service.scheduleTaskReminders(task.id, FIXED_NOW + 1000);
    expect(count2).toBe(1);
    expect(fake.scheduled.has(firstOsId)).toBe(false);
    expect(fake.scheduled.size).toBe(1);
  });

  // 3. Happy path: recurring task schedules rolling 14-day window (not infinite)
  it('schedules only the next 14 days of occurrences for a daily recurring task', async () => {
    const fake = createFakeNotificationDriver();
    const taskRepo = createTaskRepo(db);
    const reminderRepo = createReminderRepo(db);
    const service = createNotificationService(db, fake.driver);

    const due = new Date(2026, 10, 29, 9, 0, 0, 0).getTime();
    const task = taskRepo.create(
      {
        title: 'Take vitamin D',
        dueAt: due,
        hasTime: true,
        reminderOffsetMin: 0,
        repeatRule: 'FREQ=DAILY;INTERVAL=1',
      },
      FIXED_NOW
    );

    const scheduledCount = await service.scheduleTaskReminders(task.id, FIXED_NOW);
    expect(scheduledCount).toBe(14);
    expect(reminderRepo.listActiveByTask(task.id)).toHaveLength(14);
    expect(fake.scheduled.size).toBe(14);
  });

  // 4. Happy path: rolling 7-day daily summary + evening review with real task counts
  it('schedules rolling 7-day morning summary and evening review notifications with live task counts', async () => {
    const fake = createFakeNotificationDriver();
    const taskRepo = createTaskRepo(db);
    const settingsRepo = createSettingsRepo(db);
    const service = createNotificationService(db, fake.driver);

    settingsRepo.updatePreferences(
      {
        dailySummaryEnabled: true,
        dailySummaryTime: '08:00',
        eveningReviewEnabled: true,
        eveningReviewTime: '21:00',
      },
      FIXED_NOW
    );

    taskRepo.create(
      { title: 'Today item 1', dueAt: new Date(2026, 10, 29, 15, 0, 0, 0).getTime(), hasTime: true },
      FIXED_NOW
    );
    taskRepo.create(
      { title: 'Today item 2', dueAt: new Date(2026, 10, 29, 18, 0, 0, 0).getTime(), hasTime: true },
      FIXED_NOW + 1
    );

    const count = await service.syncDailySummaryNotifications(FIXED_NOW);
    // 7 morning (08:00 > 07:00 today .. +6d) + 7 evening (21:00 today .. +6d) = 14
    expect(count).toBe(14);

    const all = Array.from(fake.scheduled.values());
    const todayMorning = all.find(
      (n) => n.data.kind === 'daily-summary' && n.data.dateKey === '2026-11-29'
    );
    expect(todayMorning?.body).toContain('2 tasks scheduled for today');
  });

  // 5. Happy path: reconcileNotifications repairs missing alarms (e.g. after reboot) AND cancels OS orphans
  it('repairs missing OS alarms and cancels orphaned OS notifications during reconcileNotifications', async () => {
    const fake = createFakeNotificationDriver();
    const taskRepo = createTaskRepo(db);
    const settingsRepo = createSettingsRepo(db);
    const service = createNotificationService(db, fake.driver);

    settingsRepo.updatePreferences(
      { dailySummaryEnabled: false, eveningReviewEnabled: false },
      FIXED_NOW
    );

    const task = taskRepo.create(
      {
        title: 'DBMS assignment',
        dueAt: new Date(2026, 10, 29, 18, 0, 0, 0).getTime(),
        hasTime: true,
        reminderOffsetMin: 30,
      },
      FIXED_NOW
    );

    await service.scheduleTaskReminders(task.id, FIXED_NOW);
    // Simulate OS wiping scheduled alarms after reboot + an orphaned ghost notification
    fake.clearOsQueue();
    const ghostId = await fake.driver.schedule({
      title: 'Deleted ghost task',
      body: 'Should be cancelled',
      triggerAt: FIXED_NOW + 3 * HOUR_MS,
      channelId: NOTIFICATION_CHANNELS.reminders,
      data: { kind: 'task-reminder', taskId: 'ghost-task-id', triggerAt: FIXED_NOW + 3 * HOUR_MS },
    });

    const summary = await service.reconcileNotifications(FIXED_NOW);
    expect(summary.cancelledOrphans).toBe(1);
    expect(summary.scheduledTaskReminders).toBe(1);
    expect(fake.scheduled.has(ghostId)).toBe(false);
    expect(fake.scheduled.size).toBe(1);
  });

  // 6. Happy path: ACTION_DONE completes recurring task, spawns next occurrence & schedules its reminder
  it('handles ACTION_DONE by completing a recurring task, spawning next, and scheduling next reminder', async () => {
    const fake = createFakeNotificationDriver();
    const taskRepo = createTaskRepo(db);
    const reminderRepo = createReminderRepo(db);
    const service = createNotificationService(db, fake.driver);

    const due = new Date(2026, 10, 29, 10, 0, 0, 0).getTime();
    const task = taskRepo.create(
      {
        title: 'Daily stretch',
        dueAt: due,
        hasTime: true,
        reminderOffsetMin: 10,
        repeatRule: 'FREQ=DAILY;INTERVAL=1',
      },
      FIXED_NOW
    );
    await service.scheduleTaskReminders(task.id, FIXED_NOW);

    const result = await service.handleNotificationAction(
      { actionIdentifier: NOTIFICATION_ACTIONS.done, taskId: task.id },
      FIXED_NOW + 3 * HOUR_MS
    );

    expect(result.handled).toBe(true);
    expect(result.action).toBe(NOTIFICATION_ACTIONS.done);
    expect(result.spawnedTaskId).toBeTruthy();
    expect(taskRepo.getById(task.id)?.status).toBe('done');
    expect(reminderRepo.listActiveByTask(task.id)).toHaveLength(0);
    expect(reminderRepo.listActiveByTask(result.spawnedTaskId!).length).toBeGreaterThan(0);
  });

  // 7. Happy path: Snooze 10m and Snooze 1h reschedule exact future triggers
  it('handles ACTION_SNOOZE_10M and ACTION_SNOOZE_1H with exact future timestamps', async () => {
    const fake = createFakeNotificationDriver();
    const taskRepo = createTaskRepo(db);
    const service = createNotificationService(db, fake.driver);

    const task = taskRepo.create(
      {
        title: 'Call bank',
        dueAt: new Date(2026, 10, 29, 11, 0, 0, 0).getTime(),
        hasTime: true,
        reminderOffsetMin: 0,
      },
      FIXED_NOW
    );

    const res10 = await service.handleNotificationAction(
      { actionIdentifier: NOTIFICATION_ACTIONS.snooze10m, taskId: task.id },
      FIXED_NOW
    );
    expect(res10.handled).toBe(true);
    expect(res10.snoozedUntil).toBe(FIXED_NOW + 10 * MINUTE_MS);

    const res1h = await service.handleNotificationAction(
      { actionIdentifier: NOTIFICATION_ACTIONS.snooze1h, taskId: task.id },
      FIXED_NOW
    );
    expect(res1h.handled).toBe(true);
    expect(res1h.snoozedUntil).toBe(FIXED_NOW + 60 * MINUTE_MS);
  });

  // 8. Happy path: Snooze Tomorrow preserves timed HH:mm and defaults all-day to 09:00
  it('computes ACTION_SNOOZE_TOMORROW preserving timed hour/minute and anchoring all-day to 09:00', () => {
    const timedDue = new Date(2026, 10, 29, 16, 45, 0, 0).getTime();
    expect(
      computeSnoozeTriggerAt(NOTIFICATION_ACTIONS.snoozeTomorrow, FIXED_NOW, timedDue, true)
    ).toBe(new Date(2026, 10, 30, 16, 45, 0, 0).getTime());

    const allDayDue = new Date(2026, 10, 29, 23, 59, 59, 999).getTime();
    expect(
      computeSnoozeTriggerAt(NOTIFICATION_ACTIONS.snoozeTomorrow, FIXED_NOW, allDayDue, false)
    ).toBe(new Date(2026, 10, 30, 9, 0, 0, 0).getTime());
  });

  // 9. Happy path: cancelTaskReminders clears both SQLite rows and OS scheduled notifications
  it('cancels task reminders cleanly in both SQLite and OS driver', async () => {
    const fake = createFakeNotificationDriver();
    const taskRepo = createTaskRepo(db);
    const reminderRepo = createReminderRepo(db);
    const service = createNotificationService(db, fake.driver);

    const task = taskRepo.create(
      {
        title: 'Cancel me',
        dueAt: new Date(2026, 10, 29, 12, 0, 0, 0).getTime(),
        hasTime: true,
        reminderOffsetMin: 15,
      },
      FIXED_NOW
    );

    await service.scheduleTaskReminders(task.id, FIXED_NOW);
    expect(fake.scheduled.size).toBe(1);

    const cancelled = await service.cancelTaskReminders(task.id, FIXED_NOW + 1000);
    expect(cancelled).toBe(1);
    expect(fake.scheduled.size).toBe(0);
    expect(reminderRepo.listActiveByTask(task.id)).toHaveLength(0);
  });

  // 10. Negative guardrail: past trigger times are never scheduled
  it('never schedules reminders whose computed triggerAt is already in the past', async () => {
    const fake = createFakeNotificationDriver();
    const taskRepo = createTaskRepo(db);
    const service = createNotificationService(db, fake.driver);

    const pastDue = FIXED_NOW - 30 * MINUTE_MS;
    const task = taskRepo.create(
      { title: 'Already missed', dueAt: pastDue, hasTime: true, reminderOffsetMin: 10 },
      FIXED_NOW
    );

    const count = await service.scheduleTaskReminders(task.id, FIXED_NOW);
    expect(count).toBe(0);
    expect(fake.scheduled.size).toBe(0);
  });

  // 11. Negative guardrail: completed and soft-deleted tasks never get reminders scheduled
  it('never schedules reminders for completed or soft-deleted tasks', async () => {
    const fake = createFakeNotificationDriver();
    const taskRepo = createTaskRepo(db);
    const service = createNotificationService(db, fake.driver);

    const futureDue = FIXED_NOW + 4 * HOUR_MS;
    const doneTask = taskRepo.create(
      { title: 'Done task', dueAt: futureDue, hasTime: true, reminderOffsetMin: 15 },
      FIXED_NOW
    );
    taskRepo.toggleDone(doneTask.id, FIXED_NOW + 1);

    const deletedTask = taskRepo.create(
      { title: 'Deleted task', dueAt: futureDue, hasTime: true, reminderOffsetMin: 15 },
      FIXED_NOW + 2
    );
    taskRepo.softDelete(deletedTask.id, FIXED_NOW + 3);

    expect(await service.scheduleTaskReminders(doneTask.id, FIXED_NOW + 10)).toBe(0);
    expect(await service.scheduleTaskReminders(deletedTask.id, FIXED_NOW + 10)).toBe(0);
    expect(fake.scheduled.size).toBe(0);
  });

  // 12. Boundary guardrail: global task reminder cap enforces <= 48 task notifications (keeps OS total <= 62)
  it('caps total reconciled task reminders at MAX_SCHEDULED_TASK_REMINDERS (48) earliest-first', async () => {
    const fake = createFakeNotificationDriver();
    const taskRepo = createTaskRepo(db);
    const settingsRepo = createSettingsRepo(db);
    const service = createNotificationService(db, fake.driver);

    settingsRepo.updatePreferences(
      { dailySummaryEnabled: false, eveningReviewEnabled: false },
      FIXED_NOW
    );

    // Create 60 future tasks with reminders -> must schedule exactly 48 and report 12 capped
    for (let i = 1; i <= 60; i++) {
      taskRepo.create(
        {
          title: `Task ${i}`,
          dueAt: FIXED_NOW + i * HOUR_MS,
          hasTime: true,
          reminderOffsetMin: 0,
        },
        FIXED_NOW + i
      );
    }

    const summary = await service.reconcileNotifications(FIXED_NOW);
    expect(summary.scheduledTaskReminders).toBe(MAX_SCHEDULED_TASK_REMINDERS);
    expect(summary.cappedCount).toBe(12);
    expect(fake.scheduled.size).toBe(MAX_SCHEDULED_TASK_REMINDERS);
  });

  // 13. Negative guardrail: snoozing a completed or missing task returns handled=false safely
  it('rejects snoozing a completed or missing task without scheduling any notification', async () => {
    const fake = createFakeNotificationDriver();
    const taskRepo = createTaskRepo(db);
    const service = createNotificationService(db, fake.driver);

    const doneTask = taskRepo.create({ title: 'Already finished' }, FIXED_NOW);
    taskRepo.toggleDone(doneTask.id, FIXED_NOW + 1);

    const snoozeDone = await service.handleNotificationAction(
      { actionIdentifier: NOTIFICATION_ACTIONS.snooze10m, taskId: doneTask.id },
      FIXED_NOW + 10
    );
    expect(snoozeDone.handled).toBe(false);
    expect(snoozeDone.reason).toBe('Cannot snooze a completed task');

    const snoozeMissing = await service.handleNotificationAction(
      { actionIdentifier: NOTIFICATION_ACTIONS.snooze1h, taskId: 'missing-id' },
      FIXED_NOW + 10
    );
    expect(snoozeMissing.handled).toBe(false);
    expect(fake.scheduled.size).toBe(0);
  });

  // 14. Negative guardrail: invalid reminder offsets rejected strictly
  it('rejects negative or >1440 minute reminder offsets in computeTaskReminderTriggerAt', () => {
    const due = FIXED_NOW + 2 * HOUR_MS;
    expect(() => computeTaskReminderTriggerAt(due, true, -5)).toThrow();
    expect(() => computeTaskReminderTriggerAt(due, true, 2000)).toThrow();
    expect(() => computeTaskReminderTriggerAt(due, true, 12.5)).toThrow();
  });

  // 15. Negative guardrail: ReminderRepo rejects creating reminders for non-existent tasks
  it('rejects attaching a reminder to a missing or soft-deleted task in ReminderRepo', () => {
    const taskRepo = createTaskRepo(db);
    const reminderRepo = createReminderRepo(db);

    const doomed = taskRepo.create({ title: 'Trashed' }, FIXED_NOW);
    taskRepo.softDelete(doomed.id, FIXED_NOW + 1);

    expect(() =>
      reminderRepo.create(
        { taskId: 'does-not-exist', triggerAt: FIXED_NOW + HOUR_MS, notificationId: 'n1' },
        FIXED_NOW + 5
      )
    ).toThrow('Task not found');

    expect(() =>
      reminderRepo.create(
        { taskId: doomed.id, triggerAt: FIXED_NOW + HOUR_MS, notificationId: 'n2' },
        FIXED_NOW + 5
      )
    ).toThrow('Task not found');
  });

  // 16. Idempotency guardrail: running reconcileNotifications twice produces zero duplicate OS alarms
  it('is idempotent when reconcileNotifications runs back-to-back', async () => {
    const fake = createFakeNotificationDriver();
    const taskRepo = createTaskRepo(db);
    const settingsRepo = createSettingsRepo(db);
    const service = createNotificationService(db, fake.driver);

    settingsRepo.updatePreferences(
      { dailySummaryEnabled: true, dailySummaryTime: '08:00', eveningReviewEnabled: false },
      FIXED_NOW
    );

    taskRepo.create(
      {
        title: 'Standup',
        dueAt: new Date(2026, 10, 29, 9, 30, 0, 0).getTime(),
        hasTime: true,
        reminderOffsetMin: 15,
      },
      FIXED_NOW
    );

    const first = await service.reconcileNotifications(FIXED_NOW);
    expect(first.scheduledTaskReminders).toBe(1);
    expect(first.scheduledSummaries).toBe(7);

    const second = await service.reconcileNotifications(FIXED_NOW);
    expect(second.scheduledTaskReminders).toBe(0);
    expect(second.cancelledOrphans).toBe(0);
    // 1 task reminder + 7 daily summaries = 8 total
    expect(fake.scheduled.size).toBe(8);
  });
});
