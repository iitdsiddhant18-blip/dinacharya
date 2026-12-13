import { Platform } from 'react-native';
import {
  registerWidgetTaskHandler,
  requestWidgetUpdate,
  type WidgetTaskHandlerProps,
} from 'react-native-android-widget';
import { taskQueries, taskRepo } from '@/repositories';
import { notificationRuntime } from '@/services/notification-runtime';
import {
  buildTodayWidgetSnapshot,
  type TodayWidgetSnapshot,
} from '@/services/widget-snapshot-service';
import {
  DINACHARYA_TODAY_WIDGET_NAME,
  extractWidgetCompleteTaskId,
} from '@/utils/share-widget-helpers';
import { renderDinacharyaTodayWidget } from '@/widgets/DinacharyaTodayWidget';

let widgetRuntimeInitialized = false;

export function loadTodayWidgetSnapshot(nowMs: number = Date.now()): TodayWidgetSnapshot {
  try {
    const activeTasks = taskQueries.allActiveTasks().all();
    return buildTodayWidgetSnapshot(activeTasks, nowMs);
  } catch {
    return buildTodayWidgetSnapshot([], nowMs);
  }
}

export async function handleWidgetTaskAction(
  props: WidgetTaskHandlerProps
): Promise<void> {
  if (props.widgetAction === 'WIDGET_DELETED') {
    return;
  }

  if (props.widgetAction === 'WIDGET_CLICK') {
    const completeTaskId = extractWidgetCompleteTaskId(
      props.clickAction,
      props.clickActionData
    );
    if (completeTaskId) {
      try {
        const existing = taskRepo.getById(completeTaskId);
        if (existing && existing.status === 'todo') {
          taskRepo.toggleDone(completeTaskId);
          void notificationRuntime.syncTasksAfterBulkChange();
        }
      } catch {
        // Keep widget render resilient on stale/missing task IDs
      }
    }
  }

  const snapshot = loadTodayWidgetSnapshot();
  props.renderWidget(renderDinacharyaTodayWidget(snapshot));
}

export function initWidgetRuntime(): void {
  if (widgetRuntimeInitialized || Platform.OS !== 'android') {
    return;
  }
  widgetRuntimeInitialized = true;
  registerWidgetTaskHandler(handleWidgetTaskAction);
}

export const widgetRuntime = {
  async refreshTodayWidget(): Promise<void> {
    if (Platform.OS !== 'android') {
      return;
    }
    try {
      await requestWidgetUpdate({
        widgetName: DINACHARYA_TODAY_WIDGET_NAME,
        renderWidget: () => {
          const snapshot = loadTodayWidgetSnapshot();
          return renderDinacharyaTodayWidget(snapshot);
        },
        widgetNotFound: () => {
          // No home-screen widget pinned yet; safe no-op
        },
      });
    } catch {
      // Never block task mutations if widget service isn't mounted yet
    }
  },
};
