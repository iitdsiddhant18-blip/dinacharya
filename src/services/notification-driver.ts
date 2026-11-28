export const NOTIFICATION_CHANNELS = {
  reminders: 'reminders',
  dailySummary: 'daily-summary',
  focus: 'focus',
} as const;

export type NotificationChannelId =
  (typeof NOTIFICATION_CHANNELS)[keyof typeof NOTIFICATION_CHANNELS];

export const TASK_REMINDER_CATEGORY_ID = 'TASK_REMINDER';

export const NOTIFICATION_ACTIONS = {
  done: 'DINACHARYA_ACTION_DONE',
  snooze10m: 'DINACHARYA_ACTION_SNOOZE_10M',
  snooze1h: 'DINACHARYA_ACTION_SNOOZE_1H',
  snoozeTomorrow: 'DINACHARYA_ACTION_SNOOZE_TOMORROW',
} as const;

export type NotificationActionId =
  (typeof NOTIFICATION_ACTIONS)[keyof typeof NOTIFICATION_ACTIONS];

export type NotificationKind =
  | 'task-reminder'
  | 'daily-summary'
  | 'evening-review';

export type NotificationPermissionState =
  | 'granted'
  | 'denied'
  | 'undetermined';

export interface NotificationPayloadData {
  kind: NotificationKind;
  taskId?: string;
  triggerAt: number;
  dateKey?: string;
}

export interface ScheduleNotificationRequest {
  title: string;
  body: string;
  triggerAt: number;
  channelId: NotificationChannelId;
  categoryIdentifier?: string;
  data: NotificationPayloadData;
}

export interface ScheduledOsNotification {
  identifier: string;
  title: string | null;
  body: string | null;
  data: Partial<NotificationPayloadData>;
}

export interface NotificationDriver {
  ensureSetup(): Promise<void>;
  getPermissionStatus(): Promise<NotificationPermissionState>;
  requestPermission(): Promise<NotificationPermissionState>;
  schedule(request: ScheduleNotificationRequest): Promise<string>;
  cancel(notificationId: string): Promise<void>;
  getAllScheduled(): Promise<ScheduledOsNotification[]>;
}
