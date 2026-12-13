import { format } from 'date-fns';
import type { TaskRecord } from '@/db/types';
import { sortTodayTasks } from '@/repositories/task-repo';
import { toLocalDateKey } from '@/services/habit-service';
import { formatTaskDueLabel } from '@/utils/task-form';

export const DEFAULT_WIDGET_MAX_ITEMS = 5;

export interface WidgetTaskItem {
  id: string;
  title: string;
  timeLabel: string;
  isPinned: boolean;
  isOverdue: boolean;
  priority: number;
}

export interface TodayWidgetSnapshot {
  dateKey: string;
  dateLabel: string;
  openCount: number;
  overdueCount: number;
  completedTodayCount: number;
  topTasks: WidgetTaskItem[];
}

export function buildTodayWidgetSnapshot(
  tasks: readonly TaskRecord[],
  nowMs: number = Date.now(),
  maxItems: number = DEFAULT_WIDGET_MAX_ITEMS
): TodayWidgetSnapshot {
  const safeMax = Math.max(1, Math.min(10, Math.floor(maxItems)));
  const nowDate = new Date(nowMs);
  const todayKey = toLocalDateKey(nowMs);

  const endOfDay = new Date(nowDate);
  endOfDay.setHours(23, 59, 59, 999);
  const endOfDayMs = endOfDay.getTime();

  const openTodayRaw: TaskRecord[] = [];
  let overdueCount = 0;
  let completedTodayCount = 0;

  for (const task of tasks) {
    if (task.deletedAt !== null || task.parentId !== null) {
      continue;
    }
    if (task.status === 'done') {
      if (
        task.completedAt !== null &&
        toLocalDateKey(task.completedAt) === todayKey
      ) {
        completedTodayCount++;
      }
      continue;
    }

    if (task.dueAt === null || task.dueAt <= endOfDayMs) {
      openTodayRaw.push(task);
      if (task.dueAt !== null && task.dueAt < nowMs) {
        overdueCount++;
      }
    }
  }

  const ordered = sortTodayTasks(openTodayRaw, nowMs);
  const topTasks: WidgetTaskItem[] = ordered.slice(0, safeMax).map((task) => {
    const dueInfo = formatTaskDueLabel(task.dueAt, task.hasTime, nowMs);
    return {
      id: task.id,
      title: task.title,
      timeLabel: dueInfo ? dueInfo.label : 'Today',
      isPinned: task.isPinned,
      isOverdue: task.dueAt !== null && task.dueAt < nowMs,
      priority: task.priority,
    };
  });

  return {
    dateKey: todayKey,
    dateLabel: format(nowDate, 'EEE, dd MMM'),
    openCount: ordered.length,
    overdueCount,
    completedTodayCount,
    topTasks,
  };
}
