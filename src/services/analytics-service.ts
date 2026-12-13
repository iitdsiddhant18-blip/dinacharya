import { format } from 'date-fns';
import type { ProjectRecord, TaskRecord } from '@/db/types';
import type { NormalizedFocusSession } from '@/repositories/focus-repo';
import {
  parseLocalDateKey,
  shiftDateKey,
  toLocalDateKey,
  type HabitLogEntry,
} from '@/services/habit-service';

export interface DailyAnalyticsBucket {
  dateKey: string;
  label: string;
  tasksCompleted: number;
  focusMinutes: number;
  habitCheckIns: number;
}

export interface ProjectAnalyticsRow {
  projectId: string;
  name: string;
  color: string;
  openCount: number;
  completedInWindow: number;
}

export interface PriorityBreakdown {
  none: number;
  low: number;
  medium: number;
  high: number;
}

export interface AnalyticsSummary {
  windowDays: 7 | 30;
  totalTasksCompletedInWindow: number;
  openTopLevelTasks: number;
  overdueOpenTasks: number;
  totalFocusMinutesInWindow: number;
  focusSessionsInWindow: number;
  avgTasksCompletedPerDay: number;
  habitCheckInsInWindow: number;
  activeHabitCount: number;
  habitCompletionRateInWindow: number;
  dailySeries: DailyAnalyticsBucket[];
  projectBreakdown: ProjectAnalyticsRow[];
  priorityBreakdown: PriorityBreakdown;
  peakDay: {
    dateKey: string;
    tasksCompleted: number;
    focusMinutes: number;
  } | null;
}

export interface ComputeAnalyticsParams {
  windowDays: 7 | 30 | number;
  referenceMs: number;
  tasks: readonly TaskRecord[];
  projects: readonly ProjectRecord[];
  habitCount: number;
  habitLogs: readonly HabitLogEntry[];
  focusSessions: readonly NormalizedFocusSession[];
}

export function computeAnalyticsSummary(
  params: ComputeAnalyticsParams
): AnalyticsSummary {
  if (params.windowDays !== 7 && params.windowDays !== 30) {
    throw new Error('Analytics window must be 7 or 30 days');
  }

  const windowDays: 7 | 30 = params.windowDays;
  const todayKey = toLocalDateKey(params.referenceMs);
  const windowStartKey = shiftDateKey(todayKey, -(windowDays - 1));

  // Build ordered daily buckets covering [windowStartKey .. todayKey]
  const bucketMap = new Map<
    string,
    {
      dateKey: string;
      label: string;
      tasksCompleted: number;
      focusSeconds: number;
      habitCheckIns: number;
    }
  >();
  const orderedKeys: string[] = [];

  for (let i = 0; i < windowDays; i++) {
    const dateKey = shiftDateKey(windowStartKey, i);
    const d = parseLocalDateKey(dateKey);
    const label = windowDays === 7 ? format(d, 'EEE') : format(d, 'd MMM');
    orderedKeys.push(dateKey);
    bucketMap.set(dateKey, {
      dateKey,
      label,
      tasksCompleted: 0,
      focusSeconds: 0,
      habitCheckIns: 0,
    });
  }

  const completedByProject = new Map<string, number>();
  const openByProject = new Map<string, number>();
  const priorityBreakdown: PriorityBreakdown = {
    none: 0,
    low: 0,
    medium: 0,
    high: 0,
  };

  let totalTasksCompletedInWindow = 0;
  let openTopLevelTasks = 0;
  let overdueOpenTasks = 0;

  for (const task of params.tasks) {
    if (task.deletedAt !== null || task.parentId !== null) {
      continue;
    }

    if (task.status === 'done') {
      const doneTs = task.completedAt ?? task.updatedAt;
      const doneKey = toLocalDateKey(doneTs);
      const bucket = bucketMap.get(doneKey);
      if (bucket) {
        bucket.tasksCompleted++;
        totalTasksCompletedInWindow++;
        completedByProject.set(
          task.projectId,
          (completedByProject.get(task.projectId) ?? 0) + 1
        );
      }
      continue;
    }

    openTopLevelTasks++;
    openByProject.set(task.projectId, (openByProject.get(task.projectId) ?? 0) + 1);

    if (task.dueAt !== null && task.dueAt < params.referenceMs) {
      overdueOpenTasks++;
    }

    if (task.priority === 3) priorityBreakdown.high++;
    else if (task.priority === 2) priorityBreakdown.medium++;
    else if (task.priority === 1) priorityBreakdown.low++;
    else priorityBreakdown.none++;
  }

  let totalFocusSecondsInWindow = 0;
  let focusSessionsInWindow = 0;
  for (const session of params.focusSessions) {
    if (!session.completed || session.durationSeconds <= 0) {
      continue;
    }
    const sessionKey = toLocalDateKey(session.startedAt);
    const bucket = bucketMap.get(sessionKey);
    if (bucket) {
      bucket.focusSeconds += session.durationSeconds;
      totalFocusSecondsInWindow += session.durationSeconds;
      focusSessionsInWindow++;
    }
  }

  let habitCheckInsInWindow = 0;
  for (const log of params.habitLogs) {
    if (log.status !== 'done') continue;
    const bucket = bucketMap.get(log.dateKey);
    if (bucket) {
      bucket.habitCheckIns++;
      habitCheckInsInWindow++;
    }
  }

  const dailySeries: DailyAnalyticsBucket[] = [];
  let peakDay: AnalyticsSummary['peakDay'] = null;
  let bestScore = 0;

  for (const key of orderedKeys) {
    const raw = bucketMap.get(key)!;
    const focusMinutes = Math.round(raw.focusSeconds / 60);
    dailySeries.push({
      dateKey: raw.dateKey,
      label: raw.label,
      tasksCompleted: raw.tasksCompleted,
      focusMinutes,
      habitCheckIns: raw.habitCheckIns,
    });

    const activityScore =
      raw.tasksCompleted * 60 + focusMinutes + raw.habitCheckIns * 15;
    if (
      activityScore > 0 &&
      (activityScore > bestScore ||
        (activityScore === bestScore && peakDay && raw.dateKey > peakDay.dateKey))
    ) {
      bestScore = activityScore;
      peakDay = {
        dateKey: raw.dateKey,
        tasksCompleted: raw.tasksCompleted,
        focusMinutes,
      };
    }
  }

  const projectBreakdown: ProjectAnalyticsRow[] = params.projects
    .filter((p) => p.deletedAt === null)
    .map((project) => ({
      projectId: project.id,
      name: project.name,
      color: project.color,
      openCount: openByProject.get(project.id) ?? 0,
      completedInWindow: completedByProject.get(project.id) ?? 0,
    }))
    .sort((a, b) => {
      const aTotal = a.completedInWindow + a.openCount;
      const bTotal = b.completedInWindow + b.openCount;
      if (bTotal !== aTotal) return bTotal - aTotal;
      if (b.completedInWindow !== a.completedInWindow) {
        return b.completedInWindow - a.completedInWindow;
      }
      return a.name.localeCompare(b.name);
    });

  const activeHabitCount = Math.max(0, params.habitCount);
  const habitCompletionRateInWindow =
    activeHabitCount > 0
      ? Math.min(1, habitCheckInsInWindow / (activeHabitCount * windowDays))
      : 0;

  return {
    windowDays,
    totalTasksCompletedInWindow,
    openTopLevelTasks,
    overdueOpenTasks,
    totalFocusMinutesInWindow: Math.round(totalFocusSecondsInWindow / 60),
    focusSessionsInWindow,
    avgTasksCompletedPerDay:
      Math.round((totalTasksCompletedInWindow / windowDays) * 10) / 10,
    habitCheckInsInWindow,
    activeHabitCount,
    habitCompletionRateInWindow,
    dailySeries,
    projectBreakdown,
    priorityBreakdown,
    peakDay,
  };
}
