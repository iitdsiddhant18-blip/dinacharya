import type { ShareIntent } from 'expo-share-intent';
import type { HexColor } from 'react-native-android-widget';

export const DINACHARYA_TODAY_WIDGET_NAME = 'DinacharyaToday';
export const WIDGET_ACTION_COMPLETE_TASK = 'COMPLETE_TASK';
export const WIDGET_NEW_TASK_DEEP_LINK = 'dinacharya://task/new';
export const WIDGET_MAX_TITLE_CHARS = 42;

export interface NormalizedShareInput {
  text: string;
  subject: string;
  url: string;
}

export interface ShareRouteParams {
  text?: string | string[];
  subject?: string | string[];
  url?: string | string[];
}

function readFirstParam(value: string | string[] | undefined): string {
  if (typeof value === 'string') return value.trim();
  if (Array.isArray(value) && typeof value[0] === 'string') {
    return value[0].trim();
  }
  return '';
}

export function normalizeExpoShareIntent(
  shareIntent: Partial<Pick<ShareIntent, 'text' | 'webUrl' | 'meta'>> | null | undefined,
  routeParams?: ShareRouteParams
): NormalizedShareInput {
  const intentText = typeof shareIntent?.text === 'string' ? shareIntent.text.trim() : '';
  const intentSubject =
    typeof shareIntent?.meta?.title === 'string' ? shareIntent.meta.title.trim() : '';
  const intentUrl = typeof shareIntent?.webUrl === 'string' ? shareIntent.webUrl.trim() : '';

  return {
    text: intentText || readFirstParam(routeParams?.text),
    subject: intentSubject || readFirstParam(routeParams?.subject),
    url: intentUrl || readFirstParam(routeParams?.url),
  };
}

export function buildWidgetTaskDeepLink(taskId: string): string {
  const cleanId = taskId.trim();
  return `dinacharya://task/${encodeURIComponent(cleanId)}`;
}

export function extractWidgetCompleteTaskId(
  clickAction: string | undefined,
  clickActionData?: Record<string, unknown>
): string | null {
  if (clickAction !== WIDGET_ACTION_COMPLETE_TASK) {
    return null;
  }
  const rawTaskId = clickActionData?.taskId;
  if (typeof rawTaskId !== 'string') {
    return null;
  }
  const trimmed = rawTaskId.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function truncateWidgetTitle(
  title: string,
  maxLen: number = WIDGET_MAX_TITLE_CHARS
): string {
  const clean = title.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) {
    return clean;
  }
  if (maxLen <= 3) {
    return clean.slice(0, Math.max(0, maxLen));
  }
  return `${clean.slice(0, maxLen - 3).trimEnd()}...`;
}

export function resolveWidgetPriorityColor(priority: number): HexColor {
  switch (priority) {
    case 3:
      return '#FF5D22';
    case 2:
      return '#74B49B';
    case 1:
      return '#7D8871';
    default:
      return '#9CA396';
  }
}
