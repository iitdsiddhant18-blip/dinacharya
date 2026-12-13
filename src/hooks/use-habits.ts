import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { useMemo, useState } from 'react';
import type { HabitRecord } from '@/db/types';
import {
  buildHabitMetaMap,
  mapHabitLogRecord,
  parseHabitMetaValue,
  taskQueries,
  type HabitMeta,
} from '@/repositories';
import {
  buildHabitHeatmapGrid,
  computeHabitStreak,
  DEFAULT_HEATMAP_WEEKS,
  isValidDateKey,
  parseHabitSchedule,
  toLocalDateKey,
  type HabitLogEntry,
  type HabitScheduleSpec,
  type HabitStreakSummary,
  type HeatmapCell,
} from '@/services/habit-service';
import { useThemeStore } from '@/stores/theme-store';

export interface HabitDashboardItem {
  habit: HabitRecord;
  schedule: HabitScheduleSpec;
  icon: string;
  reminderTime: string | null;
  summary: HabitStreakSummary;
  logs: HabitLogEntry[];
}

export interface HabitDetailResult {
  habit: HabitRecord | undefined;
  schedule: HabitScheduleSpec | null;
  icon: string;
  reminderTime: string | null;
  summary: HabitStreakSummary | null;
  logs: HabitLogEntry[];
  heatmapCells: HeatmapCell[];
}

function toDashboardItem(
  habit: HabitRecord,
  logs: readonly HabitLogEntry[],
  meta: HabitMeta,
  referenceDateKey: string
): HabitDashboardItem {
  const schedule = parseHabitSchedule(habit.frequency);
  const summary = computeHabitStreak(schedule, logs, referenceDateKey);
  return {
    habit,
    schedule,
    icon: meta.icon,
    reminderTime: meta.reminderTime,
    summary,
    logs: [...logs],
  };
}

export function useHabitsDashboard(referenceDateKey: string) {
  const [fallbackDateKey] = useState(() => toLocalDateKey(Date.now()));
  const safeDateKey = isValidDateKey(referenceDateKey)
    ? referenceDateKey
    : fallbackDateKey;

  const { data: allNonDeletedHabits = [] } = useLiveQuery(taskQueries.activeHabits());
  const { data: archivedHabitRows = [] } = useLiveQuery(taskQueries.archivedHabits());
  const { data: rawLogs = [] } = useLiveQuery(taskQueries.allHabitLogs());
  const { data: rawMeta = [] } = useLiveQuery(taskQueries.habitMetadata());

  return useMemo(() => {
    const metaByHabit = buildHabitMetaMap(rawMeta);
    const logsByHabit = new Map<string, HabitLogEntry[]>();

    for (const row of rawLogs) {
      if (row.count === 0) continue;
      const list = logsByHabit.get(row.habitId) ?? [];
      list.push(mapHabitLogRecord(row));
      logsByHabit.set(row.habitId, list);
    }

    const sortedActive = allNonDeletedHabits
      .filter((h) => h.targetPerPeriod > 0)
      .sort((a, b) => a.createdAt - b.createdAt || a.name.localeCompare(b.name));

    const sortedArchived = [...archivedHabitRows].sort(
      (a, b) => a.createdAt - b.createdAt || a.name.localeCompare(b.name)
    );

    const active: HabitDashboardItem[] = sortedActive.map((habit) =>
      toDashboardItem(
        habit,
        logsByHabit.get(habit.id) ?? [],
        metaByHabit.get(habit.id) ?? parseHabitMetaValue(null),
        safeDateKey
      )
    );

    const archived: HabitDashboardItem[] = sortedArchived.map((habit) =>
      toDashboardItem(
        habit,
        logsByHabit.get(habit.id) ?? [],
        metaByHabit.get(habit.id) ?? parseHabitMetaValue(null),
        safeDateKey
      )
    );

    return { active, archived };
  }, [allNonDeletedHabits, archivedHabitRows, rawLogs, rawMeta, safeDateKey]);
}

export function useHabitDetail(
  habitId: string | undefined,
  referenceDateKey: string,
  weeks: number = DEFAULT_HEATMAP_WEEKS
): HabitDetailResult {
  const safeId = habitId ?? '';
  const [fallbackDateKey] = useState(() => toLocalDateKey(Date.now()));
  const safeDateKey = isValidDateKey(referenceDateKey)
    ? referenceDateKey
    : fallbackDateKey;
  const weekStartDay = useThemeStore((s) => s.preferences.weekStartDay);

  const { data: habitRows = [] } = useLiveQuery(taskQueries.habitById(safeId), [safeId]);
  const { data: rawLogs = [] } = useLiveQuery(taskQueries.habitLogsByHabit(safeId), [
    safeId,
  ]);
  const { data: rawMeta = [] } = useLiveQuery(taskQueries.habitMetadata());

  return useMemo(() => {
    const habit = safeId ? habitRows[0] : undefined;
    if (!habit) {
      const defaultMeta = parseHabitMetaValue(null);
      return {
        habit: undefined,
        schedule: null,
        icon: defaultMeta.icon,
        reminderTime: defaultMeta.reminderTime,
        summary: null,
        logs: [],
        heatmapCells: [],
      };
    }

    const meta = buildHabitMetaMap(rawMeta).get(habit.id) ?? parseHabitMetaValue(null);
    const schedule = parseHabitSchedule(habit.frequency);
    const logs = rawLogs.filter((r) => r.count !== 0).map(mapHabitLogRecord);
    const summary = computeHabitStreak(schedule, logs, safeDateKey);
    const heatmapCells = buildHabitHeatmapGrid({
      schedule,
      logs,
      referenceDateKey: safeDateKey,
      weeks,
      weekStartDay,
    });

    return {
      habit,
      schedule,
      icon: meta.icon,
      reminderTime: meta.reminderTime,
      summary,
      logs,
      heatmapCells,
    };
  }, [safeId, habitRows, rawLogs, rawMeta, safeDateKey, weeks, weekStartDay]);
}
