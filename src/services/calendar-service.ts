import type { TaskRecord } from '@/db/types';
import type { WeekStartDay } from '@/repositories/settings-repo';
import {
  isValidDateKey,
  parseLocalDateKey,
  toLocalDateKey,
} from '@/services/habit-service';

export const CALENDAR_GRID_CELL_COUNT = 42; // 6 rows x 7 cols
export const DEFAULT_TIMELINE_DURATION_MIN = 60;
export const MAX_DOT_MARKERS_PER_DAY = 3;

export interface CalendarDotMarker {
  kind: 'overdue' | 'high' | 'task' | 'habit';
}

export interface CalendarDayCell {
  dateKey: string;
  dayOfMonth: number;
  inCurrentMonth: boolean;
  isToday: boolean;
  openTaskCount: number;
  completedTaskCount: number;
  overdueCount: number;
  habitDoneCount: number;
  dots: CalendarDotMarker[];
}

export interface TimelineBlock {
  task: TaskRecord;
  hour: number;
  minute: number;
  startMinutes: number;
  endMinutes: number;
  laneIndex: number;
  laneCount: number;
}

export interface DayTimelineLayout {
  dateKey: string;
  allDayTasks: TaskRecord[];
  timedBlocks: TimelineBlock[];
  completedTasks: TaskRecord[];
}

export function getWeekdayHeaderLabels(weekStartDay: WeekStartDay): readonly string[] {
  return weekStartDay === 'sunday'
    ? (['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const)
    : (['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const);
}

/**
 * Builds a deterministic 42-cell (6x7) month calendar grid with real task & habit markers.
 * `month1` is 1-based (1 = January .. 12 = December).
 */
export function buildCalendarMonthGrid(params: {
  year: number;
  month1: number;
  weekStartDay: WeekStartDay;
  tasks: readonly TaskRecord[];
  habitDoneCountByDate?: ReadonlyMap<string, number>;
  referenceMs: number;
}): CalendarDayCell[] {
  if (!Number.isInteger(params.year) || params.year < 1970 || params.year > 2100) {
    throw new Error(`Invalid calendar year: ${params.year}`);
  }
  if (!Number.isInteger(params.month1) || params.month1 < 1 || params.month1 > 12) {
    throw new Error(`Invalid calendar month (expected 1..12): ${params.month1}`);
  }

  const todayKey = toLocalDateKey(params.referenceMs);
  const firstOfMonth = new Date(params.year, params.month1 - 1, 1, 12, 0, 0, 0);
  const firstDow = firstOfMonth.getDay(); // 0=Sun..6=Sat
  const leadingOffset =
    params.weekStartDay === 'monday' ? (firstDow + 6) % 7 : firstDow;

  const gridStart = new Date(firstOfMonth);
  gridStart.setDate(1 - leadingOffset);

  // Index top-level non-deleted tasks by local YYYY-MM-DD due date
  const tasksByDate = new Map<string, TaskRecord[]>();
  for (const task of params.tasks) {
    if (task.deletedAt !== null || task.parentId !== null || task.dueAt === null) {
      continue;
    }
    const key = toLocalDateKey(task.dueAt);
    const list = tasksByDate.get(key) ?? [];
    list.push(task);
    tasksByDate.set(key, list);
  }

  const cells: CalendarDayCell[] = [];
  for (let i = 0; i < CALENDAR_GRID_CELL_COUNT; i++) {
    const cellDate = new Date(gridStart);
    cellDate.setDate(gridStart.getDate() + i);
    const dateKey = toLocalDateKey(cellDate);
    const inCurrentMonth =
      cellDate.getFullYear() === params.year &&
      cellDate.getMonth() === params.month1 - 1;

    const dayTasks = tasksByDate.get(dateKey) ?? [];
    let openTaskCount = 0;
    let completedTaskCount = 0;
    let overdueCount = 0;
    let hasHighPriorityOpen = false;

    for (const t of dayTasks) {
      if (t.status === 'done') {
        completedTaskCount++;
      } else {
        openTaskCount++;
        if (t.dueAt !== null && t.dueAt < params.referenceMs) {
          overdueCount++;
        }
        if (t.priority === 3) {
          hasHighPriorityOpen = true;
        }
      }
    }

    const habitDoneCount = params.habitDoneCountByDate?.get(dateKey) ?? 0;
    const dots: CalendarDotMarker[] = [];

    if (overdueCount > 0) {
      dots.push({ kind: 'overdue' });
    } else if (hasHighPriorityOpen) {
      dots.push({ kind: 'high' });
    }

    if (openTaskCount > 0 && dots.length < MAX_DOT_MARKERS_PER_DAY) {
      dots.push({ kind: 'task' });
    }

    if (habitDoneCount > 0 && dots.length < MAX_DOT_MARKERS_PER_DAY) {
      dots.push({ kind: 'habit' });
    }

    cells.push({
      dateKey,
      dayOfMonth: cellDate.getDate(),
      inCurrentMonth,
      isToday: dateKey === todayKey,
      openTaskCount,
      completedTaskCount,
      overdueCount,
      habitDoneCount,
      dots: dots.slice(0, MAX_DOT_MARKERS_PER_DAY),
    });
  }

  return cells;
}

/**
 * Builds the Day Agenda & Hourly Timeline for `dateKey`, assigning deterministic
 * side-by-side overlap lanes (`laneIndex`, `laneCount`) for colliding timed tasks.
 */
export function buildDayTimeline(
  tasks: readonly TaskRecord[],
  dateKey: string,
  durationMin: number = DEFAULT_TIMELINE_DURATION_MIN
): DayTimelineLayout {
  if (!isValidDateKey(dateKey)) {
    throw new Error(`Invalid timeline dateKey: "${dateKey}"`);
  }

  const allDayTasks: TaskRecord[] = [];
  const timedOpen: TaskRecord[] = [];
  const completedTasks: TaskRecord[] = [];

  for (const task of tasks) {
    if (task.deletedAt !== null || task.parentId !== null || task.dueAt === null) {
      continue;
    }
    if (toLocalDateKey(task.dueAt) !== dateKey) {
      continue;
    }
    if (task.status === 'done') {
      completedTasks.push(task);
    } else if (task.hasTime) {
      timedOpen.push(task);
    } else {
      allDayTasks.push(task);
    }
  }

  allDayTasks.sort((a, b) => {
    if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
    if (a.priority !== b.priority) return b.priority - a.priority;
    return a.sortOrder - b.sortOrder;
  });

  completedTasks.sort(
    (a, b) => (b.completedAt ?? b.updatedAt) - (a.completedAt ?? a.updatedAt)
  );

  // Convert timed tasks to minute intervals and sort earliest-first
  const rawBlocks = timedOpen
    .map((task) => {
      const d = new Date(task.dueAt as number);
      const hour = d.getHours();
      const minute = d.getMinutes();
      const startMinutes = hour * 60 + minute;
      const endMinutes = Math.min(24 * 60, startMinutes + Math.max(15, durationMin));
      return { task, hour, minute, startMinutes, endMinutes };
    })
    .sort((a, b) => {
      if (a.startMinutes !== b.startMinutes) return a.startMinutes - b.startMinutes;
      if (a.task.priority !== b.task.priority) return b.task.priority - a.task.priority;
      return a.task.createdAt - b.task.createdAt;
    });

  // Group connected overlapping clusters and assign lanes greedily
  const timedBlocks: TimelineBlock[] = [];
  let cluster: typeof rawBlocks = [];
  let clusterMaxEnd = -1;

  const flushCluster = () => {
    if (cluster.length === 0) return;
    const laneEnds: number[] = [];
    const assigned: { item: (typeof rawBlocks)[number]; laneIndex: number }[] = [];

    for (const item of cluster) {
      let chosenLane = -1;
      for (let lane = 0; lane < laneEnds.length; lane++) {
        if (laneEnds[lane] <= item.startMinutes) {
          chosenLane = lane;
          break;
        }
      }
      if (chosenLane === -1) {
        chosenLane = laneEnds.length;
        laneEnds.push(item.endMinutes);
      } else {
        laneEnds[chosenLane] = item.endMinutes;
      }
      assigned.push({ item, laneIndex: chosenLane });
    }

    const laneCount = Math.max(1, laneEnds.length);
    for (const entry of assigned) {
      timedBlocks.push({
        ...entry.item,
        laneIndex: entry.laneIndex,
        laneCount,
      });
    }
    cluster = [];
    clusterMaxEnd = -1;
  };

  for (const item of rawBlocks) {
    if (cluster.length === 0) {
      cluster.push(item);
      clusterMaxEnd = item.endMinutes;
    } else if (item.startMinutes < clusterMaxEnd) {
      cluster.push(item);
      clusterMaxEnd = Math.max(clusterMaxEnd, item.endMinutes);
    } else {
      flushCluster();
      cluster.push(item);
      clusterMaxEnd = item.endMinutes;
    }
  }
  flushCluster();

  return {
    dateKey,
    allDayTasks,
    timedBlocks,
    completedTasks,
  };
}

/**
 * Reschedules a task onto `targetDateKey` while preserving its existing local HH:mm
 * if timed (or overriding hour/minute when dropped on a timeline slot).
 */
export function computeRescheduledDueAt(params: {
  targetDateKey: string;
  currentDueAt: number | null;
  hasTime: boolean;
  overrideHour?: number;
  overrideMinute?: number;
}): { dueAt: number; hasTime: boolean } {
  const base = parseLocalDateKey(params.targetDateKey);

  if (params.overrideHour !== undefined) {
    if (
      !Number.isInteger(params.overrideHour) ||
      params.overrideHour < 0 ||
      params.overrideHour > 23
    ) {
      throw new Error('overrideHour must be an integer between 0 and 23');
    }
    const minute = params.overrideMinute ?? 0;
    if (!Number.isInteger(minute) || minute < 0 || minute > 59) {
      throw new Error('overrideMinute must be an integer between 0 and 59');
    }
    return {
      dueAt: new Date(
        base.getFullYear(),
        base.getMonth(),
        base.getDate(),
        params.overrideHour,
        minute,
        0,
        0
      ).getTime(),
      hasTime: true,
    };
  }

  if (params.hasTime && params.currentDueAt !== null) {
    const prev = new Date(params.currentDueAt);
    return {
      dueAt: new Date(
        base.getFullYear(),
        base.getMonth(),
        base.getDate(),
        prev.getHours(),
        prev.getMinutes(),
        0,
        0
      ).getTime(),
      hasTime: true,
    };
  }

  return {
    dueAt: new Date(
      base.getFullYear(),
      base.getMonth(),
      base.getDate(),
      23,
      59,
      59,
      999
    ).getTime(),
    hasTime: false,
  };
}
