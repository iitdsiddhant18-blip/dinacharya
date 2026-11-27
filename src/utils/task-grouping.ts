import { addDays, format, startOfDay } from 'date-fns';
import type { TaskRecord } from '@/db/types';

export interface TaskDateSection {
  dateKey: string;
  title: string;
  data: TaskRecord[];
}

function getLocalDateKey(ms: number): string {
  return format(new Date(ms), 'yyyy-MM-dd');
}

function formatDaySectionTitle(targetDay: Date, referenceMs: number): string {
  const refStart = startOfDay(new Date(referenceMs));
  const targetStart = startOfDay(targetDay);

  if (targetStart.getTime() === refStart.getTime()) {
    return `Today · ${format(targetStart, 'dd MMM')}`;
  }
  if (targetStart.getTime() === addDays(refStart, 1).getTime()) {
    return `Tomorrow · ${format(targetStart, 'dd MMM')}`;
  }
  if (targetStart.getTime() === addDays(refStart, -1).getTime()) {
    return `Yesterday · ${format(targetStart, 'dd MMM')}`;
  }
  return format(targetStart, 'EEE, dd MMM');
}

/**
 * Groups upcoming tasks chronologically by local calendar day.
 * Within each day: priority descending, dueAt ascending, sortOrder ascending.
 */
export function groupUpcomingTasks(
  items: TaskRecord[],
  referenceMs: number = Date.now()
): TaskDateSection[] {
  const dated = items.filter((t) => t.dueAt !== null);
  const sorted = [...dated].sort((a, b) => {
    const aKey = getLocalDateKey(a.dueAt as number);
    const bKey = getLocalDateKey(b.dueAt as number);
    if (aKey !== bKey) return aKey.localeCompare(bKey);
    if (a.priority !== b.priority) return b.priority - a.priority;
    if ((a.dueAt as number) !== (b.dueAt as number)) {
      return (a.dueAt as number) - (b.dueAt as number);
    }
    return a.sortOrder - b.sortOrder;
  });

  const sections = new Map<string, TaskDateSection>();
  for (const task of sorted) {
    const dueMs = task.dueAt as number;
    const dateKey = getLocalDateKey(dueMs);
    const existing = sections.get(dateKey);
    if (existing) {
      existing.data.push(task);
    } else {
      sections.set(dateKey, {
        dateKey,
        title: formatDaySectionTitle(new Date(dueMs), referenceMs),
        data: [task],
      });
    }
  }

  return Array.from(sections.values());
}

/**
 * Groups completed tasks newest-first by completion date (falling back to updatedAt).
 */
export function groupCompletedTasks(
  items: TaskRecord[],
  referenceMs: number = Date.now()
): TaskDateSection[] {
  const sorted = [...items].sort((a, b) => {
    const aTs = a.completedAt ?? a.updatedAt;
    const bTs = b.completedAt ?? b.updatedAt;
    return bTs - aTs;
  });

  const sections = new Map<string, TaskDateSection>();
  for (const task of sorted) {
    const ts = task.completedAt ?? task.updatedAt;
    const dateKey = getLocalDateKey(ts);
    const existing = sections.get(dateKey);
    if (existing) {
      existing.data.push(task);
    } else {
      sections.set(dateKey, {
        dateKey,
        title: formatDaySectionTitle(new Date(ts), referenceMs),
        data: [task],
      });
    }
  }

  return Array.from(sections.values());
}
