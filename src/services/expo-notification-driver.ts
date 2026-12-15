import * as Notifications from 'expo-notifications';
import {
  AndroidAudioContentType,
  AndroidAudioUsage,
  AndroidImportance,
  AndroidNotificationVisibility,
} from 'expo-notifications';
import { Platform } from 'react-native';
import {
  NOTIFICATION_ACTIONS,
  NOTIFICATION_CHANNELS,
  TASK_REMINDER_CATEGORY_ID,
  type ImmediateNotificationRequest,
  type NotificationDriver,
  type NotificationPayloadData,
  type NotificationPermissionState,
  type ScheduledOsNotification,
  type ScheduleNotificationRequest,
} from './notification-driver';

let setupDone = false;

function mapPermissionStatus(
  status: Notifications.PermissionStatus
): NotificationPermissionState {
  if (status === 'granted') return 'granted';
  if (status === 'denied') return 'denied';
  return 'undetermined';
}

export function configureForegroundNotificationHandler(): void {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
    }),
  });
}

export const expoNotificationDriver: NotificationDriver = {
  async ensureSetup(): Promise<void> {
    if (setupDone) return;

    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(
        NOTIFICATION_CHANNELS.reminders,
        {
          name: 'Task Reminders',
          importance: AndroidImportance.MAX,
          sound: 'default',
          enableVibrate: true,
          vibrationPattern: [0, 250, 250, 250],
          lockscreenVisibility: AndroidNotificationVisibility.PUBLIC,
          lightColor: '#FF5D22',
          bypassDnd: false,
          showBadge: true,
          audioAttributes: {
            usage: AndroidAudioUsage.NOTIFICATION,
            contentType: AndroidAudioContentType.SONIFICATION,
          },
        }
      );

      await Notifications.setNotificationChannelAsync(
        NOTIFICATION_CHANNELS.focus,
        {
          name: 'Focus Timer Alerts',
          importance: AndroidImportance.MAX,
          sound: 'default',
          enableVibrate: true,
          vibrationPattern: [0, 350, 200, 350],
          lockscreenVisibility: AndroidNotificationVisibility.PUBLIC,
          lightColor: '#74B49B',
          showBadge: true,
          audioAttributes: {
            usage: AndroidAudioUsage.NOTIFICATION,
            contentType: AndroidAudioContentType.SONIFICATION,
          },
        }
      );

      await Notifications.setNotificationChannelAsync(
        NOTIFICATION_CHANNELS.summary,
        {
          name: 'Daily Summaries',
          importance: AndroidImportance.HIGH,
          sound: 'default',
          enableVibrate: true,
          vibrationPattern: [0, 200, 150, 200],
          lockscreenVisibility: AndroidNotificationVisibility.PUBLIC,
          showBadge: true,
          audioAttributes: {
            usage: AndroidAudioUsage.NOTIFICATION,
            contentType: AndroidAudioContentType.SONIFICATION,
          },
        }
      );
    }

    await Notifications.setNotificationCategoryAsync(TASK_REMINDER_CATEGORY_ID, [
      {
        identifier: NOTIFICATION_ACTIONS.done,
        buttonTitle: 'Done',
        options: { opensAppToForeground: false },
      },
      {
        identifier: NOTIFICATION_ACTIONS.snooze10m,
        buttonTitle: 'Snooze 10m',
        options: { opensAppToForeground: false },
      },
      {
        identifier: NOTIFICATION_ACTIONS.snooze1h,
        buttonTitle: 'Snooze 1h',
        options: { opensAppToForeground: false },
      },
      {
        identifier: NOTIFICATION_ACTIONS.snoozeTomorrow,
        buttonTitle: 'Tomorrow',
        options: { opensAppToForeground: false },
      },
    ]);

    setupDone = true;
  },

  async getPermissionStatus(): Promise<NotificationPermissionState> {
    const settings = await Notifications.getPermissionsAsync();
    return mapPermissionStatus(settings.status);
  },

  async requestPermission(): Promise<NotificationPermissionState> {
    const existing = await Notifications.getPermissionsAsync();
    if (existing.status === 'granted') {
      return 'granted';
    }
    const requested = await Notifications.requestPermissionsAsync();
    return mapPermissionStatus(requested.status);
  },

  async schedule(request: ScheduleNotificationRequest): Promise<string> {
    await this.ensureSetup();

    const trigger: Notifications.DateTriggerInput = {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: new Date(request.triggerAt),
      ...(Platform.OS === 'android' ? { channelId: request.channelId } : {}),
    };

    return Notifications.scheduleNotificationAsync({
      content: {
        title: request.title,
        body: request.body,
        sound: 'default',
        categoryIdentifier: request.categoryIdentifier,
        data: { ...request.data },
      },
      trigger,
    });
  },

  async presentImmediate(request: ImmediateNotificationRequest): Promise<string> {
    await this.ensureSetup();

    const trigger: Notifications.NotificationTriggerInput =
      Platform.OS === 'android' ? { channelId: request.channelId } : null;

    return Notifications.scheduleNotificationAsync({
      content: {
        title: request.title,
        body: request.body,
        sound: 'default',
        categoryIdentifier: request.categoryIdentifier,
        data: { ...request.data },
      },
      trigger,
    });
  },

  async cancel(notificationId: string): Promise<void> {
    try {
      await Notifications.cancelScheduledNotificationAsync(notificationId);
    } catch {
      // Ignore already-fired or unknown OS identifiers cleanly
    }
  },

  async getAllScheduled(): Promise<ScheduledOsNotification[]> {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    return scheduled.map((req) => ({
      identifier: req.identifier,
      title: req.content?.title ?? null,
      body: req.content?.body ?? null,
      data: (req.content?.data ?? {}) as Partial<NotificationPayloadData>,
    }));
  },
};
