import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { useMemo, useState } from 'react';
import type { HabitRecord } from '@/db/types';
import {
  buildHabitMetaMap,
  mapHabitLogRecord,
  parseHabitMetaValue,
  taskQueries,
} from '@/repositories';
import {
  buildCalendarMonthGrid,
  buildDayTimeline,
  getWeekdayHeaderLabels,
  type DayTimelineLayout,
} from '@/services/calendar-service';
import {
  isHabitScheduledOnDate,
  isValidDateKey,
  parseHabitSchedule,
  toLocalDateKey,
  type HabitLogEntry,
  type HabitLogStatus,
  type HabitScheduleSpec,
} from '@/services/habit-service';
import { useThemeStore } from '@/stores/theme-store';

export interface CalendarDayHabitItem {
  habit: HabitRecord;
  schedule: HabitScheduleSpec;
  icon: string;
  reminderTime: string | null;
  status: HabitLogStatus | 'pending';
  completed: boolean;
  frozen: boolean;
}

export function useCalendarMonth(year: number, month1: number, referenceMs: number) {
  const weekStartDay = useThemeStore((s) => s.preferences.weekStartDay);
  const { data: activeTasks = [] } = useLiveQuery(taskQueries.allActiveTasks());
  const { data: nonDeletedHabits = [] } = useLiveQuery(taskQueries.activeHabits());
  const { data: rawHabitLogs = [] } = useLiveQuery(taskQueries.allHabitLogs());

  return useMemo(() => {
    const activeHabitIds = new Set(
      nonDeletedHabits.filter((h) => h.targetPerPeriod > 0).map((h) => h.id)
    );

    const habitDoneCountByDate = new Map<string, number>();
    for (const row of rawHabitLogs) {
      if (!activeHabitIds.has(row.habitId) || row.count <= 0) {
        continue;
      }
      habitDoneCountByDate.set(
        row.date,
        (habitDoneCountByDate.get(row.date) ?? 0) + 1
      );
    }

    const cells = buildCalendarMonthGrid({
      year,
      month1,
      weekStartDay,
      tasks: activeTasks,
      habitDoneCountByDate,
      referenceMs,
    });

    return {
      cells,
      weekdayLabels: getWeekdayHeaderLabels(weekStartDay),
      weekStartDay,
    };
  }, [year, month1, referenceMs, weekStartDay, activeTasks, nonDeletedHabits, rawHabitLogs]);
}

export function useCalendarDay(dateKey: string): {
  timeline: DayTimelineLayout;
  scheduledHabits: CalendarDayHabitItem[];
} {
  const [fallbackDateKey] = useState(() => toLocalDateKey(Date.now()));
  const safeDateKey = isValidDateKey(dateKey)
    ? dateKey
    : fallbackDateKey;

  const { data: activeTasks = [] } = useLiveQuery(taskQueries.allActiveTasks());
  const { data: nonDeletedHabits = [] } = useLiveQuery(taskQueries.activeHabits());
  const { data: rawHabitLogs = [] } = useLiveQuery(taskQueries.allHabitLogs());
  const { data: rawMeta = [] } = useLiveQuery(taskQueries.habitMetadata());

  return useMemo(() => {
    const timeline = buildDayTimeline(activeTasks, safeDateKey);

    const metaByHabit = buildHabitMetaMap(rawMeta);

    const logByHabitForDay = new Map<string, HabitLogEntry>();
    for (const row of rawHabitLogs) {
      if (row.date === safeDateKey && row.count !== 0) {
        logByHabitForDay.set(row.habitId, mapHabitLogRecord(row));
      }
    }

    const activeHabits = nonDeletedHabits
      .filter((h) => h.targetPerPeriod > 0)
      .sort((a, b) => a.createdAt - b.createdAt || a.name.localeCompare(b.name));

    const scheduledHabits: CalendarDayHabitItem[] = [];
    for (const habit of activeHabits) {
      const schedule = parseHabitSchedule(habit.frequency);
      const dayLog = logByHabitForDay.get(habit.id);
      if (!isHabitScheduledOnDate(schedule, safeDateKey) && !dayLog) {
        continue;
      }

      const meta = metaByHabit.get(habit.id) ?? parseHabitMetaValue(null);
      const status: HabitLogStatus | 'pending' = dayLog ? dayLog.status : 'pending';
      scheduledHabits.push({
        habit,
        schedule,
        icon: meta.icon,
        reminderTime: meta.reminderTime,
        status,
        completed: status === 'done',
        frozen: status === 'freeze',
      });
    }

    return { timeline, scheduledHabits };
  }, [activeTasks, nonDeletedHabits, rawHabitLogs, rawMeta, safeDateKey]);
}
