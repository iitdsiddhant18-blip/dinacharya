import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';
import { db } from '@/db/client';
import {
  configureForegroundNotificationHandler,
  expoNotificationDriver,
} from '@/services/expo-notification-driver';
import {
  NOTIFICATION_CHANNELS,
  TASK_REMINDER_CATEGORY_ID,
  type NotificationPermissionState,
} from '@/services/notification-driver';
import {
  createNotificationService,
  type HandleNotificationActionResult,
  type ReconcileSummary,
} from '@/services/notification-service';
import { extractNotificationResponsePayload } from '@/utils/reminder-helpers';

export const BACKGROUND_NOTIFICATION_TASK =
  'DINACHARYA_BACKGROUND_NOTIFICATION_TASK';

const service = createNotificationService(db, expoNotificationDriver);

let runtimeInitialized = false;
let lastReconcileAtMs = 0;
const RECONCILE_THROTTLE_MS = 15_000;

export interface NotificationRuntimeStatus {
  permission: NotificationPermissionState;
  scheduledCount: number;
}

export interface ResponseHandlingOutcome {
  handledAction: boolean;
  openTaskId: string | null;
  actionResult?: HandleNotificationActionResult;
}

export function initNotificationRuntime(): void {
  if (runtimeInitialized || Platform.OS === 'web') {
    return;
  }
  runtimeInitialized = true;

  configureForegroundNotificationHandler();

  if (!TaskManager.isTaskDefined(BACKGROUND_NOTIFICATION_TASK)) {
    TaskManager.defineTask(BACKGROUND_NOTIFICATION_TASK, async ({ data, error }) => {
      if (error || !data) {
        return;
      }
      const extracted = extractNotificationResponsePayload(data);
      if (!extracted || !extracted.isCustomAction || !extracted.taskId) {
        return;
      }
      try {
        await service.handleNotificationAction({
          actionIdentifier: extracted.actionIdentifier,
          taskId: extracted.taskId,
          notificationId: extracted.notificationId,
        });
      } catch {
        // Never crash background task runner
      }
    });
  }

  Notifications.registerTaskAsync(BACKGROUND_NOTIFICATION_TASK).catch(() => {});
}

function buildFocusAlertCopy(
  phase: 'work' | 'shortBreak' | 'longBreak',
  taskTitle?: string | null
): { title: string; body: string } {
  const title =
    phase === 'work'
      ? 'Focus session complete'
      : phase === 'shortBreak'
        ? 'Short break finished'
        : 'Long break finished';
  const body =
    phase === 'work'
      ? taskTitle
        ? `Great work on "${taskTitle}". Time for a break!`
        : 'Focus block finished. Take a well-earned break!'
      : 'Break time is over. Ready for your next focus session?';
  return { title, body };
}

export const notificationRuntime = {
  async getStatus(): Promise<NotificationRuntimeStatus> {
    if (Platform.OS === 'web') {
      return { permission: 'denied', scheduledCount: 0 };
    }
    const permission = await expoNotificationDriver.getPermissionStatus();
    const scheduled =
      permission === 'granted'
        ? await expoNotificationDriver.getAllScheduled()
        : [];
    return {
      permission,
      scheduledCount: scheduled.length,
    };
  },

  async requestPermission(): Promise<NotificationPermissionState> {
    if (Platform.OS === 'web') {
      return 'denied';
    }
    const status = await expoNotificationDriver.requestPermission();
    if (status === 'granted') {
      await expoNotificationDriver.ensureSetup();
      await service.reconcileNotifications();
    }
    return status;
  },

  async reconcileOnLaunch(force: boolean = false): Promise<ReconcileSummary | null> {
    if (Platform.OS === 'web') {
      return null;
    }
    const nowMs = Date.now();
    if (!force && nowMs - lastReconcileAtMs < RECONCILE_THROTTLE_MS) {
      return null;
    }

    const permission = await expoNotificationDriver.getPermissionStatus();
    if (permission !== 'granted') {
      return null;
    }

    lastReconcileAtMs = nowMs;
    try {
      return await service.reconcileNotifications(nowMs);
    } catch {
      return null;
    }
  },

  async ensurePermissionAndSyncTask(taskId: string): Promise<boolean> {
    const granted = await this.ensurePermissionForInteractiveFeature();
    if (!granted) {
      return false;
    }
    try {
      await service.scheduleTaskReminders(taskId);
      await service.syncDailySummaryNotifications();
      return true;
    } catch {
      return false;
    }
  },

  async ensurePermissionForInteractiveFeature(): Promise<boolean> {
    if (Platform.OS === 'web') {
      return false;
    }
    try {
      const current = await expoNotificationDriver.getPermissionStatus();
      if (current === 'granted') {
        await expoNotificationDriver.ensureSetup();
        return true;
      }
      if (current === 'undetermined') {
        const requested = await expoNotificationDriver.requestPermission();
        if (requested === 'granted') {
          await expoNotificationDriver.ensureSetup();
          return true;
        }
      }
      return false;
    } catch {
      return false;
    }
  },

  async syncTask(taskId: string): Promise<void> {
    if (Platform.OS === 'web') return;
    try {
      const status = await expoNotificationDriver.getPermissionStatus();
      if (status !== 'granted') return;
      await service.scheduleTaskReminders(taskId);
      await service.syncDailySummaryNotifications();
    } catch {
      // Ignore scheduling failures gracefully
    }
  },

  async cancelTask(taskId: string): Promise<void> {
    if (Platform.OS === 'web') return;
    try {
      await service.cancelTaskReminders(taskId);
      const status = await expoNotificationDriver.getPermissionStatus();
      if (status === 'granted') {
        await service.syncDailySummaryNotifications();
      }
    } catch {
      // Ignore cancellation failures gracefully
    }
  },

  async syncTasksAfterBulkChange(): Promise<void> {
    if (Platform.OS === 'web') return;
    try {
      const status = await expoNotificationDriver.getPermissionStatus();
      if (status !== 'granted') return;
      await service.reconcileNotifications();
    } catch {
      // Ignore reconciliation failures gracefully
    }
  },

  async syncSummaries(): Promise<void> {
    if (Platform.OS === 'web') return;
    try {
      const status = await expoNotificationDriver.getPermissionStatus();
      if (status !== 'granted') return;
      await service.syncDailySummaryNotifications();
    } catch {
      // Ignore summary sync failures gracefully
    }
  },

  async sendTestReminder(delaySeconds: number = 10): Promise<boolean> {
    if (Platform.OS === 'web') return false;
    const status = await expoNotificationDriver.requestPermission();
    if (status !== 'granted') {
      return false;
    }
    await expoNotificationDriver.ensureSetup();
    const triggerAt = Date.now() + Math.max(3, delaySeconds) * 1000;
    await expoNotificationDriver.schedule({
      title: 'Dinacharya Reminder Test',
      body: 'Local notifications and action buttons are working on this device.',
      triggerAt,
      channelId: NOTIFICATION_CHANNELS.reminders,
      categoryIdentifier: TASK_REMINDER_CATEGORY_ID,
      data: {
        kind: 'task-reminder',
        triggerAt,
      },
    });
    return true;
  },

  async scheduleFocusCompletion(
    targetEndMs: number,
    phase: 'work' | 'shortBreak' | 'longBreak',
    taskTitle?: string | null
  ): Promise<string | null> {
    if (Platform.OS === 'web') return null;
    const nowMs = Date.now();
    if (!Number.isFinite(targetEndMs) || targetEndMs <= nowMs) {
      return null;
    }

    try {
      const granted = await this.ensurePermissionForInteractiveFeature();
      if (!granted) {
        return null;
      }
      await expoNotificationDriver.ensureSetup();

      const { title, body } = buildFocusAlertCopy(phase, taskTitle);

      return await Notifications.scheduleNotificationAsync({
        content: {
          title,
          body,
          sound: 'default',
          data: {
            kind: 'focus-timer',
            phase,
            triggerAt: targetEndMs,
          },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: new Date(targetEndMs),
          ...(Platform.OS === 'android'
            ? { channelId: NOTIFICATION_CHANNELS.focus }
            : {}),
        },
      });
    } catch {
      return null;
    }
  },

  async notifyFocusCompletedNow(
    phase: 'work' | 'shortBreak' | 'longBreak',
    taskTitle?: string | null
  ): Promise<void> {
    if (Platform.OS === 'web') return;
    try {
      const permission = await expoNotificationDriver.getPermissionStatus();
      if (permission !== 'granted') {
        return;
      }
      await expoNotificationDriver.ensureSetup();
      const { title, body } = buildFocusAlertCopy(phase, taskTitle);
      await expoNotificationDriver.presentImmediate?.({
        title,
        body,
        channelId: NOTIFICATION_CHANNELS.focus,
        data: {
          kind: 'focus-timer',
          phase,
          triggerAt: Date.now(),
        },
      });
    } catch {
      // Never block focus timer state transitions if alert delivery fails
    }
  },

  async cancelFocusNotification(notificationId: string | null): Promise<void> {
    if (Platform.OS === 'web' || !notificationId) return;
    await expoNotificationDriver.cancel(notificationId);
  },

  async handleResponse(rawResponse: unknown): Promise<ResponseHandlingOutcome> {
    const extracted = extractNotificationResponsePayload(rawResponse);
    if (!extracted) {
      return { handledAction: false, openTaskId: null };
    }

    if (extracted.isCustomAction && extracted.taskId) {
      const actionResult = await service.handleNotificationAction({
        actionIdentifier: extracted.actionIdentifier,
        taskId: extracted.taskId,
        notificationId: extracted.notificationId,
      });
      return {
        handledAction: actionResult.handled,
        openTaskId: null,
        actionResult,
      };
    }

    if (extracted.isDefaultTap && extracted.taskId) {
      return {
        handledAction: false,
        openTaskId: extracted.taskId,
      };
    }

    return { handledAction: false, openTaskId: null };
  },
};
