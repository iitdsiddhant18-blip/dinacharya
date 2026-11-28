import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { useMemo } from 'react';
import type { TaskRecord } from '@/db/types';
import { sortTodayTasks, taskQueries } from '@/repositories';
import { filterTopLevelTasks } from '@/utils/task-sections';

function getEndOfLocalDayMs(nowMs: number): number {
  const end = new Date(nowMs);
  end.setHours(23, 59, 59, 999);
  return end.getTime();
}

export function useTaskViews(nowMs: number, upcomingDays: 7 | 30 = 30) {
  const { data: activeTasks = [] } = useLiveQuery(taskQueries.allActiveTasks());

  return useMemo(() => {
    const topLevelTasks = filterTopLevelTasks(activeTasks);
    const endOfDayMs = getEndOfLocalDayMs(nowMs);
    const upcomingHorizonMs = endOfDayMs + upcomingDays * 24 * 60 * 60 * 1000;

    const todoTasks: TaskRecord[] = [];
    const completedTasks: TaskRecord[] = [];

    for (const task of topLevelTasks) {
      if (task.status === 'done') {
        completedTasks.push(task);
      } else {
        todoTasks.push(task);
      }
    }

    const todayRaw = todoTasks.filter((t) => t.dueAt === null || t.dueAt <= endOfDayMs);
    const today = sortTodayTasks(todayRaw, nowMs);

    const overdue = todoTasks
      .filter((t) => t.dueAt !== null && t.dueAt < nowMs)
      .sort((a, b) => {
        if ((a.dueAt as number) !== (b.dueAt as number)) {
          return (a.dueAt as number) - (b.dueAt as number);
        }
        return b.priority - a.priority;
      });

    const upcoming = todoTasks
      .filter((t) => t.dueAt !== null && t.dueAt > endOfDayMs && t.dueAt <= upcomingHorizonMs)
      .sort((a, b) => {
        if ((a.dueAt as number) !== (b.dueAt as number)) {
          return (a.dueAt as number) - (b.dueAt as number);
        }
        if (a.priority !== b.priority) return b.priority - a.priority;
        return a.sortOrder - b.sortOrder;
      });

    const completed = [...completedTasks].sort((a, b) => {
      const aTs = a.completedAt ?? a.updatedAt;
      const bTs = b.completedAt ?? b.updatedAt;
      return bTs - aTs;
    });

    return {
      today,
      overdue,
      upcoming,
      completed,
      counts: {
        today: today.length,
        overdue: overdue.length,
        upcoming: upcoming.length,
        completed: completed.length,
      },
    };
  }, [activeTasks, nowMs, upcomingDays]);
}

export function useTaskById(id: string | undefined) {
  const safeId = id ?? '';
  const { data = [] } = useLiveQuery(taskQueries.taskById(safeId), [safeId]);
  return safeId ? data[0] : undefined;
}

export function useWorkspaceSummary() {
  const { data: activeProjects = [] } = useLiveQuery(taskQueries.activeProjects());
  const { data: activeHabits = [] } = useLiveQuery(taskQueries.activeHabits());
  const { data: completedTasks = [] } = useLiveQuery(taskQueries.completedTasks());
  const { data: trashedTasks = [] } = useLiveQuery(taskQueries.trashedTasks());

  return {
    projectCount: activeProjects.length,
    habitCount: activeHabits.length,
    completedCount: completedTasks.length,
    trashCount: trashedTasks.length,
  };
}
