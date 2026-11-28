import {
  NOTIFICATION_ACTIONS,
  type NotificationActionId,
  type NotificationKind,
} from '@/services/notification-driver';

export const DEFAULT_TAP_ACTION_ID = 'expo.modules.notifications.actions.DEFAULT';

export const REMINDER_OFFSET_OPTIONS = [
  { value: null, label: 'None', shortLabel: 'Off' },
  { value: 0, label: 'At time', shortLabel: 'At time' },
  { value: 5, label: '5m before', shortLabel: '5m' },
  { value: 15, label: '15m before', shortLabel: '15m' },
  { value: 30, label: '30m before', shortLabel: '30m' },
  { value: 60, label: '1h before', shortLabel: '1h' },
] as const;

export function formatReminderOffsetLabel(
  offsetMin: number | null,
  compact: boolean = false
): string {
  if (offsetMin === null) {
    return compact ? 'Off' : 'No reminder';
  }
  if (offsetMin === 0) {
    return 'At time';
  }
  if (offsetMin % 60 === 0) {
    const hours = offsetMin / 60;
    return compact ? `${hours}h` : `${hours}h before`;
  }
  return compact ? `${offsetMin}m` : `${offsetMin}m before`;
}

export interface ExtractedNotificationResponse {
  actionIdentifier: string;
  notificationId: string | null;
  kind: NotificationKind | null;
  taskId: string | null;
  isDefaultTap: boolean;
  isCustomAction: boolean;
}

const VALID_CUSTOM_ACTIONS = new Set<string>(Object.values(NOTIFICATION_ACTIONS));
const VALID_KINDS = new Set<string>([
  'task-reminder',
  'daily-summary',
  'evening-review',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/**
 * Safely extracts actionIdentifier, notificationId, kind, and taskId from either:
 * - A foreground/cold-start Notifications.NotificationResponse object, or
 * - A background expo-task-manager notification payload.
 */
export function extractNotificationResponsePayload(
  raw: unknown
): ExtractedNotificationResponse | null {
  if (!isRecord(raw)) {
    return null;
  }

  const candidate = isRecord(raw.response) ? raw.response : raw;
  const actionIdentifier =
    typeof candidate.actionIdentifier === 'string' && candidate.actionIdentifier.length > 0
      ? candidate.actionIdentifier
      : DEFAULT_TAP_ACTION_ID;

  const notification = isRecord(candidate.notification) ? candidate.notification : null;
  const request = notification && isRecord(notification.request) ? notification.request : null;
  const content = request && isRecord(request.content) ? request.content : null;
  const data = content && isRecord(content.data) ? content.data : null;

  const notificationId =
    request && typeof request.identifier === 'string' && request.identifier.length > 0
      ? request.identifier
      : null;

  const rawKind = data && typeof data.kind === 'string' ? data.kind : null;
  const kind = rawKind && VALID_KINDS.has(rawKind) ? (rawKind as NotificationKind) : null;

  const taskId =
    data && typeof data.taskId === 'string' && data.taskId.trim().length > 0
      ? data.taskId.trim()
      : null;

  const isDefaultTap = actionIdentifier === DEFAULT_TAP_ACTION_ID;
  const isCustomAction = VALID_CUSTOM_ACTIONS.has(actionIdentifier as NotificationActionId);

  return {
    actionIdentifier,
    notificationId,
    kind,
    taskId,
    isDefaultTap,
    isCustomAction,
  };
}
