import { format } from 'date-fns';
import type { DinacharyaDb, TaskRecord } from '@/db/types';
import { createReminderRepo } from '@/repositories/reminder-repo';
import { createSettingsRepo } from '@/repositories/settings-repo';
import { createTaskRepo } from '@/repositories/task-repo';
import {
  NOTIFICATION_ACTIONS,
  NOTIFICATION_CHANNELS,
  TASK_REMINDER_CATEGORY_ID,
  type NotificationActionId,
  type NotificationDriver,
} from './notification-driver';
import { getOccurrencesInWindow } from './recurrence-service';

export const RECURRENCE_NOTIFICATION_WINDOW_DAYS = 14;
export const DAILY_SUMMARY_WINDOW_DAYS = 7;
export const MAX_SCHEDULED_TASK_REMINDERS = 48;
export const ALL_DAY_REMINDER_ANCHOR_HOUR = 9;

const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface ReconcileSummary {
  cancelledOrphans: number;
  scheduledTaskReminders: number;
  scheduledSummaries: number;
  skippedPast: number;
  cappedCount: number;
}

export interface HandleNotificationActionInput {
  actionIdentifier: string;
  taskId: string;
  notificationId?: string | null;
}

export interface HandleNotificationActionResult {
  handled: boolean;
  action: NotificationActionId | 'unknown';
  completedTaskId?: string;
  spawnedTaskId?: string | null;
  snoozedUntil?: number;
  reason?: string;
}

/**
 * Computes exact reminder trigger timestamp (ms):
 * - Timed tasks (hasTime = true): dueAt - reminderOffsetMin * 60_000
 * - All-day tasks (hasTime = false): local 09:00 on due date - reminderOffsetMin * 60_000
 *   (avoids firing all-day reminders at 23:45 because all-day dueAt is 23:59:59.999).
 */
export function computeTaskReminderTriggerAt(
  dueAt: number | null,
  hasTime: boolean,
  reminderOffsetMin: number | null
): number | null {
  if (dueAt === null || reminderOffsetMin === null) {
    return null;
  }
  if (!Number.isInteger(reminderOffsetMin) || reminderOffsetMin < 0 || reminderOffsetMin > 1440) {
    throw new Error('Reminder offset must be an integer between 0 and 1440 minutes');
  }

  if (hasTime) {
    return dueAt - reminderOffsetMin * MINUTE_MS;
  }

  const dueDate = new Date(dueAt);
  const morningAnchor = new Date(
    dueDate.getFullYear(),
    dueDate.getMonth(),
    dueDate.getDate(),
    ALL_DAY_REMINDER_ANCHOR_HOUR,
    0,
    0,
    0
  );
  return morningAnchor.getTime() - reminderOffsetMin * MINUTE_MS;
}

export function computeSnoozeTriggerAt(
  action: NotificationActionId,
  nowMs: number,
  taskDueAt: number | null,
  hasTime: boolean
): number {
  switch (action) {
    case NOTIFICATION_ACTIONS.snooze10m:
      return nowMs + 10 * MINUTE_MS;
    case NOTIFICATION_ACTIONS.snooze1h:
      return nowMs + 60 * MINUTE_MS;
    case NOTIFICATION_ACTIONS.snoozeTomorrow: {
      const tomorrow = new Date(nowMs);
      tomorrow.setDate(tomorrow.getDate() + 1);
      if (hasTime && taskDueAt !== null) {
        const due = new Date(taskDueAt);
        tomorrow.setHours(due.getHours(), due.getMinutes(), 0, 0);
      } else {
        tomorrow.setHours(ALL_DAY_REMINDER_ANCHOR_HOUR, 0, 0, 0);
      }
      return tomorrow.getTime();
    }
    default:
      throw new Error(`Unsupported snooze action: ${action}`);
  }
}

function parseHHmm(hhmm: string): { hour: number; minute: number } {
  const [hStr, mStr] = hhmm.split(':');
  return {
    hour: Number(hStr),
    minute: Number(mStr),
  };
}

function buildTaskNotificationBody(task: TaskRecord, occurrenceDueAt: number): string {
  const timePart = task.hasTime
    ? `Due at ${format(new Date(occurrenceDueAt), 'h:mm a')}`
    : `Due ${format(new Date(occurrenceDueAt), 'dd MMM')}`;
  if (task.notes && task.notes.trim().length > 0) {
    return `${timePart} · ${task.notes.trim().slice(0, 80)}`;
  }
  return timePart;
}

function getLocalDayKey(ms: number): string {
  return format(new Date(ms), 'yyyy-MM-dd');
}

function getDesiredTriggersForTask(
  task: TaskRecord,
  nowMs: number
): { triggers: { occurrenceDueAt: number; triggerAt: number }[]; skippedPast: number } {
  if (
    task.deletedAt !== null ||
    task.status !== 'todo' ||
    task.parentId !== null ||
    task.dueAt === null ||
    task.reminderOffsetMin === null
  ) {
    return { triggers: [], skippedPast: 0 };
  }

  const windowEndMs = nowMs + RECURRENCE_NOTIFICATION_WINDOW_DAYS * DAY_MS;
  const occurrenceDueDates = task.repeatRule
    ? getOccurrencesInWindow(
        task.repeatRule,
        task.dueAt,
        task.hasTime,
        windowEndMs,
        task.repeatEndAt,
        RECURRENCE_NOTIFICATION_WINDOW_DAYS
      )
    : [task.dueAt];

  const triggers: { occurrenceDueAt: number; triggerAt: number }[] = [];
  let skippedPast = 0;

  for (const occurrenceDueAt of occurrenceDueDates) {
    const triggerAt = computeTaskReminderTriggerAt(
      occurrenceDueAt,
      task.hasTime,
      task.reminderOffsetMin
    );
    if (triggerAt === null) continue;
    if (triggerAt <= nowMs) {
      skippedPast++;
      continue;
    }
    triggers.push({ occurrenceDueAt, triggerAt });
  }

  return { triggers, skippedPast };
}

export function createNotificationService(
  db: DinacharyaDb,
  driver: NotificationDriver
) {
  const taskRepo = createTaskRepo(db);
  const reminderRepo = createReminderRepo(db);
  const settingsRepo = createSettingsRepo(db);

  async function cancelTaskReminders(
    taskId: string,
    nowMs: number = Date.now()
  ): Promise<number> {
    const cancelledIds = reminderRepo.softDeleteByTask(taskId, nowMs, 'time');
    for (const notificationId of cancelledIds) {
      await driver.cancel(notificationId);
    }
    return cancelledIds.length;
  }

  async function scheduleTaskReminders(
    taskId: string,
    nowMs: number = Date.now()
  ): Promise<number> {
    await cancelTaskReminders(taskId, nowMs);

    const task = taskRepo.getById(taskId);
    if (!task) {
      return 0;
    }

    const { triggers } = getDesiredTriggersForTask(task, nowMs);
    if (triggers.length === 0) {
      return 0;
    }

    await driver.ensureSetup();

    let scheduledCount = 0;
    for (const item of triggers) {
      const notificationId = await driver.schedule({
        title: task.title,
        body: buildTaskNotificationBody(task, item.occurrenceDueAt),
        triggerAt: item.triggerAt,
        channelId: NOTIFICATION_CHANNELS.reminders,
        categoryIdentifier: TASK_REMINDER_CATEGORY_ID,
        data: {
          kind: 'task-reminder',
          taskId: task.id,
          triggerAt: item.triggerAt,
        },
      });

      reminderRepo.create(
        {
          taskId: task.id,
          triggerAt: item.triggerAt,
          notificationId,
          type: 'time',
        },
        nowMs
      );
      scheduledCount++;
    }

    return scheduledCount;
  }

  async function syncDailySummaryNotifications(
    nowMs: number = Date.now()
  ): Promise<number> {
    await driver.ensureSetup();
    const prefs = settingsRepo.getPreferences();

    // Cancel all existing rolling daily-summary & evening-review notifications first
    const existingOs = await driver.getAllScheduled();
    for (const item of existingOs) {
      if (
        item.data?.kind === 'daily-summary' ||
        item.data?.kind === 'evening-review'
      ) {
        await driver.cancel(item.identifier);
      }
    }

    if (!prefs.dailySummaryEnabled && !prefs.eveningReviewEnabled) {
      return 0;
    }

    const activeTopLevelTodo = taskRepo
      .listAllActive()
      .filter((t) => t.parentId === null && t.status === 'todo');

    const countDueOnDay = (dayStart: Date): { dueCount: number; overdueCount: number } => {
      const targetKey = getLocalDayKey(dayStart.getTime());
      const startMs = dayStart.getTime();
      let dueCount = 0;
      let overdueCount = 0;

      for (const task of activeTopLevelTodo) {
        if (task.dueAt === null) continue;
        if (getLocalDayKey(task.dueAt) === targetKey) {
          dueCount++;
        } else if (task.dueAt < startMs) {
          overdueCount++;
        }
      }
      return { dueCount, overdueCount };
    };

    let scheduled = 0;
    const baseDate = new Date(nowMs);
    baseDate.setHours(0, 0, 0, 0);

    if (prefs.dailySummaryEnabled) {
      const { hour, minute } = parseHHmm(prefs.dailySummaryTime);
      for (let dayOffset = 0; dayOffset < DAILY_SUMMARY_WINDOW_DAYS; dayOffset++) {
        const dayStart = new Date(baseDate);
        dayStart.setDate(dayStart.getDate() + dayOffset);

        const triggerDate = new Date(dayStart);
        triggerDate.setHours(hour, minute, 0, 0);
        const triggerAt = triggerDate.getTime();
        if (triggerAt <= nowMs) continue;

        const { dueCount, overdueCount } = countDueOnDay(dayStart);
        const body =
          dueCount === 0 && overdueCount === 0
            ? 'No tasks due today. Open Dinacharya to plan your day.'
            : overdueCount > 0
              ? `${dueCount} ${dueCount === 1 ? 'task' : 'tasks'} due today · ${overdueCount} overdue.`
              : `${dueCount} ${dueCount === 1 ? 'task' : 'tasks'} scheduled for today.`;

        await driver.schedule({
          title: 'Your Dinacharya for today',
          body,
          triggerAt,
          channelId: NOTIFICATION_CHANNELS.dailySummary,
          data: {
            kind: 'daily-summary',
            triggerAt,
            dateKey: getLocalDayKey(dayStart.getTime()),
          },
        });
        scheduled++;
      }
    }

    if (prefs.eveningReviewEnabled) {
      const { hour, minute } = parseHHmm(prefs.eveningReviewTime);
      for (let dayOffset = 0; dayOffset < DAILY_SUMMARY_WINDOW_DAYS; dayOffset++) {
        const dayStart = new Date(baseDate);
        dayStart.setDate(dayStart.getDate() + dayOffset);

        const tomorrowStart = new Date(dayStart);
        tomorrowStart.setDate(tomorrowStart.getDate() + 1);

        const triggerDate = new Date(dayStart);
        triggerDate.setHours(hour, minute, 0, 0);
        const triggerAt = triggerDate.getTime();
        if (triggerAt <= nowMs) continue;

        const todayCounts = countDueOnDay(dayStart);
        const tomorrowCounts = countDueOnDay(tomorrowStart);
        const body =
          tomorrowCounts.dueCount > 0
            ? `Review today (${todayCounts.dueCount} open) and prep ${tomorrowCounts.dueCount} ${tomorrowCounts.dueCount === 1 ? 'task' : 'tasks'} for tomorrow.`
            : `Wind down and plan tomorrow (${todayCounts.dueCount} open today).`;

        await driver.schedule({
          title: 'Evening review',
          body,
          triggerAt,
          channelId: NOTIFICATION_CHANNELS.dailySummary,
          data: {
            kind: 'evening-review',
            triggerAt,
            dateKey: getLocalDayKey(dayStart.getTime()),
          },
        });
        scheduled++;
      }
    }

    return scheduled;
  }

  async function reconcileNotifications(
    nowMs: number = Date.now()
  ): Promise<ReconcileSummary> {
    await driver.ensureSetup();

    let cancelledOrphans = 0;
    let skippedPast = 0;

    // 1. Soft-delete expired DB reminders and cancel their OS entries
    const expiredOsIds = reminderRepo.softDeleteExpired(nowMs);
    for (const id of expiredOsIds) {
      await driver.cancel(id);
      cancelledOrphans++;
    }

    // 2. Build desired future trigger queue across all active top-level todo tasks
    const activeTasks = taskRepo.listAllActive();
    const activeTaskMap = new Map(activeTasks.map((t) => [t.id, t]));

    // Remove DB reminders attached to tasks that are done, deleted, or cleared of reminderOffsetMin
    const existingDbReminders = reminderRepo.listAllActive('time');
    const validDbByKey = new Map<string, { id: string; notificationId: string | null }>();
    const validDbOsIds = new Set<string>();

    const desiredCandidates: {
      task: TaskRecord;
      occurrenceDueAt: number;
      triggerAt: number;
      key: string;
    }[] = [];

    for (const task of activeTasks) {
      const { triggers, skippedPast: pastCount } = getDesiredTriggersForTask(task, nowMs);
      skippedPast += pastCount;
      for (const item of triggers) {
        desiredCandidates.push({
          task,
          occurrenceDueAt: item.occurrenceDueAt,
          triggerAt: item.triggerAt,
          key: `${task.id}:${item.triggerAt}`,
        });
      }
    }

    desiredCandidates.sort((a, b) => a.triggerAt - b.triggerAt);
    const cappedCount = Math.max(0, desiredCandidates.length - MAX_SCHEDULED_TASK_REMINDERS);
    const cappedDesired = desiredCandidates.slice(0, MAX_SCHEDULED_TASK_REMINDERS);
    const desiredKeys = new Set(cappedDesired.map((d) => d.key));

    // Read OS queue once
    const osScheduled = await driver.getAllScheduled();
    const osTaskReminderIds = new Set(
      osScheduled
        .filter((s) => s.data?.kind === 'task-reminder')
        .map((s) => s.identifier)
    );

    // 3. Reconcile existing DB rows against desired keys & OS presence
    for (const row of existingDbReminders) {
      const task = activeTaskMap.get(row.taskId);
      const key = `${row.taskId}:${row.triggerAt}`;
      const isValidTask = task !== undefined && task.status === 'todo';
      const isStillDesired = desiredKeys.has(key);
      const isSnoozedFuture =
        isValidTask && row.triggerAt > nowMs && row.notificationId !== null && osTaskReminderIds.has(row.notificationId);

      if (!isValidTask || (!isStillDesired && !isSnoozedFuture)) {
        const nid = reminderRepo.softDeleteById(row.id, nowMs);
        if (nid) {
          await driver.cancel(nid);
          cancelledOrphans++;
        }
        continue;
      }

      if (row.notificationId && osTaskReminderIds.has(row.notificationId)) {
        validDbByKey.set(key, { id: row.id, notificationId: row.notificationId });
        validDbOsIds.add(row.notificationId);
      } else {
        // DB row exists but OS lost the alarm (e.g. after reboot or OS clear) -> replace cleanly
        reminderRepo.softDeleteById(row.id, nowMs);
      }
    }

    // 4. Cancel any OS task-reminder notification not owned by a valid DB row
    for (const osId of osTaskReminderIds) {
      if (!validDbOsIds.has(osId)) {
        await driver.cancel(osId);
        cancelledOrphans++;
      }
    }

    // 5. Schedule all missing desired triggers
    let scheduledTaskReminders = 0;
    for (const candidate of cappedDesired) {
      if (validDbByKey.has(candidate.key)) {
        continue;
      }

      const notificationId = await driver.schedule({
        title: candidate.task.title,
        body: buildTaskNotificationBody(candidate.task, candidate.occurrenceDueAt),
        triggerAt: candidate.triggerAt,
        channelId: NOTIFICATION_CHANNELS.reminders,
        categoryIdentifier: TASK_REMINDER_CATEGORY_ID,
        data: {
          kind: 'task-reminder',
          taskId: candidate.task.id,
          triggerAt: candidate.triggerAt,
        },
      });

      reminderRepo.create(
        {
          taskId: candidate.task.id,
          triggerAt: candidate.triggerAt,
          notificationId,
          type: 'time',
        },
        nowMs
      );
      scheduledTaskReminders++;
    }

    // 6. Refresh rolling 7-day daily summary & evening review notifications
    const scheduledSummaries = await syncDailySummaryNotifications(nowMs);

    return {
      cancelledOrphans,
      scheduledTaskReminders,
      scheduledSummaries,
      skippedPast,
      cappedCount,
    };
  }

  async function handleNotificationAction(
    input: HandleNotificationActionInput,
    nowMs: number = Date.now()
  ): Promise<HandleNotificationActionResult> {
    const task = taskRepo.getById(input.taskId);
    if (!task) {
      if (input.notificationId) {
        await driver.cancel(input.notificationId);
      }
      return {
        handled: false,
        action: 'unknown',
        reason: 'Task not found',
      };
    }

    if (input.actionIdentifier === NOTIFICATION_ACTIONS.done) {
      if (task.status === 'done') {
        await cancelTaskReminders(task.id, nowMs);
        return {
          handled: true,
          action: NOTIFICATION_ACTIONS.done,
          completedTaskId: task.id,
          spawnedTaskId: null,
        };
      }

      const { spawnedNext } = taskRepo.completeTask(task.id, nowMs);
      await cancelTaskReminders(task.id, nowMs);

      if (spawnedNext && spawnedNext.reminderOffsetMin !== null) {
        await scheduleTaskReminders(spawnedNext.id, nowMs);
      }

      await syncDailySummaryNotifications(nowMs);

      return {
        handled: true,
        action: NOTIFICATION_ACTIONS.done,
        completedTaskId: task.id,
        spawnedTaskId: spawnedNext?.id ?? null,
      };
    }

    const isSnoozeAction =
      input.actionIdentifier === NOTIFICATION_ACTIONS.snooze10m ||
      input.actionIdentifier === NOTIFICATION_ACTIONS.snooze1h ||
      input.actionIdentifier === NOTIFICATION_ACTIONS.snoozeTomorrow;

    if (isSnoozeAction) {
      if (task.status !== 'todo') {
        return {
          handled: false,
          action: input.actionIdentifier as NotificationActionId,
          reason: 'Cannot snooze a completed task',
        };
      }

      const action = input.actionIdentifier as NotificationActionId;
      const snoozedUntil = computeSnoozeTriggerAt(
        action,
        nowMs,
        task.dueAt,
        task.hasTime
      );

      if (input.notificationId) {
        const matchedRow = reminderRepo.getByNotificationId(input.notificationId);
        if (matchedRow) {
          reminderRepo.softDeleteById(matchedRow.id, nowMs);
        }
        await driver.cancel(input.notificationId);
      }

      await driver.ensureSetup();
      const newNotificationId = await driver.schedule({
        title: task.title,
        body: `Snoozed reminder · ${format(new Date(snoozedUntil), 'EEE, h:mm a')}`,
        triggerAt: snoozedUntil,
        channelId: NOTIFICATION_CHANNELS.reminders,
        categoryIdentifier: TASK_REMINDER_CATEGORY_ID,
        data: {
          kind: 'task-reminder',
          taskId: task.id,
          triggerAt: snoozedUntil,
        },
      });

      reminderRepo.create(
        {
          taskId: task.id,
          triggerAt: snoozedUntil,
          notificationId: newNotificationId,
          type: 'time',
        },
        nowMs
      );

      return {
        handled: true,
        action,
        snoozedUntil,
      };
    }

    return {
      handled: false,
      action: 'unknown',
      reason: `Unhandled action identifier: ${input.actionIdentifier}`,
    };
  }

  return {
    cancelTaskReminders,
    scheduleTaskReminders,
    syncDailySummaryNotifications,
    reconcileNotifications,
    handleNotificationAction,
  };
}
