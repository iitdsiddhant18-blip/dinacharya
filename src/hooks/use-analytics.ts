import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { useMemo } from 'react';
import {
  buildFocusMetaMap,
  mapFocusSessionRecord,
  mapHabitLogRecord,
  taskQueries,
} from '@/repositories';
import { computeAnalyticsSummary } from '@/services/analytics-service';
import type { HabitLogEntry } from '@/services/habit-service';

export function useAnalyticsDashboard(windowDays: 7 | 30, referenceMs: number) {
  const { data: activeTasks = [] } = useLiveQuery(taskQueries.allActiveTasks());
  const { data: activeProjects = [] } = useLiveQuery(taskQueries.activeProjects());
  const { data: archivedProjects = [] } = useLiveQuery(taskQueries.archivedProjects());
  const { data: nonDeletedHabits = [] } = useLiveQuery(taskQueries.activeHabits());
  const { data: rawHabitLogs = [] } = useLiveQuery(taskQueries.allHabitLogs());
  const { data: rawFocusSessions = [] } = useLiveQuery(taskQueries.allFocusSessions());
  const { data: rawFocusMeta = [] } = useLiveQuery(taskQueries.focusMetadata());

  return useMemo(() => {
    const activeHabits = nonDeletedHabits.filter((h) => h.targetPerPeriod > 0);
    const activeHabitIds = new Set(activeHabits.map((h) => h.id));

    const habitLogs: HabitLogEntry[] = [];
    for (const row of rawHabitLogs) {
      if (!activeHabitIds.has(row.habitId) || row.count === 0) continue;
      habitLogs.push(mapHabitLogRecord(row));
    }

    const focusMetaMap = buildFocusMetaMap(rawFocusMeta);
    const focusSessions = rawFocusSessions.map((row) =>
      mapFocusSessionRecord(row, focusMetaMap.get(row.id))
    );

    const projects = [...activeProjects, ...archivedProjects];

    return computeAnalyticsSummary({
      windowDays,
      referenceMs,
      tasks: activeTasks,
      projects,
      habitCount: activeHabits.length,
      habitLogs,
      focusSessions,
    });
  }, [
    windowDays,
    referenceMs,
    activeTasks,
    activeProjects,
    archivedProjects,
    nonDeletedHabits,
    rawHabitLogs,
    rawFocusSessions,
    rawFocusMeta,
  ]);
}
