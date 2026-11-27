import { and, asc, desc, eq, gt, gte, isNotNull, isNull, lt, lte, or } from 'drizzle-orm';
import { tasks, type TaskStatus } from '@/db/schema';
import { DEFAULT_INBOX_PROJECT_ID } from '@/db/seed';
import type { DinacharyaDb, TaskRecord } from '@/db/types';
import { generateId } from '@/utils/id';

export const MAX_TASK_TITLE_LENGTH = 200;

export interface CreateTaskInput {
  id?: string;
  title: string;
  notes?: string | null;
  projectId?: string;
  dueAt?: number | null;
  hasTime?: boolean;
  priority?: number;
  isPinned?: boolean;
  parentId?: string | null;
  sortOrder?: number;
  repeatRule?: string | null;
  repeatEndAt?: number | null;
  reminderOffsetMin?: number | null;
}

export interface UpdateTaskInput {
  title?: string;
  notes?: string | null;
  projectId?: string;
  dueAt?: number | null;
  hasTime?: boolean;
  priority?: number;
  isPinned?: boolean;
  sortOrder?: number;
  repeatRule?: string | null;
  repeatEndAt?: number | null;
  reminderOffsetMin?: number | null;
}

function validateTitle(rawTitle: string): string {
  const trimmed = rawTitle.trim();
  if (!trimmed) {
    throw new Error('Task title cannot be empty');
  }
  if (trimmed.length > MAX_TASK_TITLE_LENGTH) {
    throw new Error(`Task title cannot exceed ${MAX_TASK_TITLE_LENGTH} characters`);
  }
  return trimmed;
}

function validatePriority(priority: number): number {
  if (!Number.isInteger(priority) || priority < 0 || priority > 3) {
    throw new Error('Priority must be an integer between 0 and 3');
  }
  return priority;
}

function getLocalDayBounds(referenceMs: number): { startOfDayMs: number; endOfDayMs: number } {
  const start = new Date(referenceMs);
  start.setHours(0, 0, 0, 0);
  const end = new Date(referenceMs);
  end.setHours(23, 59, 59, 999);
  return {
    startOfDayMs: start.getTime(),
    endOfDayMs: end.getTime(),
  };
}

export function sortTodayTasks(items: TaskRecord[], nowMs: number): TaskRecord[] {
  return [...items].sort((a, b) => {
    // 1. Pinned tasks first
    if (a.isPinned !== b.isPinned) {
      return a.isPinned ? -1 : 1;
    }
    // 2. Overdue tasks first
    const aOverdue = a.dueAt !== null && a.dueAt < nowMs;
    const bOverdue = b.dueAt !== null && b.dueAt < nowMs;
    if (aOverdue !== bOverdue) {
      return aOverdue ? -1 : 1;
    }
    // 3. Priority descending (3 -> 0)
    if (a.priority !== b.priority) {
      return b.priority - a.priority;
    }
    // 4. Due timestamp ascending (earliest first, nulls last)
    if (a.dueAt !== b.dueAt) {
      if (a.dueAt === null) return 1;
      if (b.dueAt === null) return -1;
      return a.dueAt - b.dueAt;
    }
    // 5. Manual sortOrder ascending
    if (a.sortOrder !== b.sortOrder) {
      return a.sortOrder - b.sortOrder;
    }
    return a.createdAt - b.createdAt;
  });
}

export function createTaskRepo(db: DinacharyaDb) {
  return {
    create(input: CreateTaskInput, nowMs: number = Date.now()): TaskRecord {
      const title = validateTitle(input.title);
      const priority = validatePriority(input.priority ?? 0);
      const id = input.id ?? generateId();

      const record: TaskRecord = {
        id,
        title,
        notes: input.notes ?? null,
        projectId: input.projectId ?? DEFAULT_INBOX_PROJECT_ID,
        dueAt: input.dueAt ?? null,
        hasTime: input.hasTime ?? false,
        priority,
        status: 'todo',
        completedAt: null,
        isPinned: input.isPinned ?? false,
        parentId: input.parentId ?? null,
        sortOrder: input.sortOrder ?? nowMs,
        repeatRule: input.repeatRule ?? null,
        repeatEndAt: input.repeatEndAt ?? null,
        reminderOffsetMin: input.reminderOffsetMin ?? null,
        locationId: null,
        createdAt: nowMs,
        updatedAt: nowMs,
        deletedAt: null,
        syncState: 'dirty',
      };

      db.insert(tasks).values(record).run();
      return record;
    },

    getById(id: string): TaskRecord | undefined {
      return db
        .select()
        .from(tasks)
        .where(and(eq(tasks.id, id), isNull(tasks.deletedAt)))
        .get();
    },

    update(id: string, patch: UpdateTaskInput, nowMs: number = Date.now()): TaskRecord {
      const existing = this.getById(id);
      if (!existing) {
        throw new Error(`Task not found: ${id}`);
      }

      const nextTitle = patch.title !== undefined ? validateTitle(patch.title) : existing.title;
      const nextPriority =
        patch.priority !== undefined ? validatePriority(patch.priority) : existing.priority;

      const updatedFields = {
        title: nextTitle,
        notes: patch.notes !== undefined ? patch.notes : existing.notes,
        projectId: patch.projectId !== undefined ? patch.projectId : existing.projectId,
        dueAt: patch.dueAt !== undefined ? patch.dueAt : existing.dueAt,
        hasTime: patch.hasTime !== undefined ? patch.hasTime : existing.hasTime,
        priority: nextPriority,
        isPinned: patch.isPinned !== undefined ? patch.isPinned : existing.isPinned,
        sortOrder: patch.sortOrder !== undefined ? patch.sortOrder : existing.sortOrder,
        repeatRule: patch.repeatRule !== undefined ? patch.repeatRule : existing.repeatRule,
        repeatEndAt: patch.repeatEndAt !== undefined ? patch.repeatEndAt : existing.repeatEndAt,
        reminderOffsetMin:
          patch.reminderOffsetMin !== undefined
            ? patch.reminderOffsetMin
            : existing.reminderOffsetMin,
        updatedAt: nowMs,
        syncState: 'dirty' as const,
      };

      db.update(tasks).set(updatedFields).where(eq(tasks.id, id)).run();

      return {
        ...existing,
        ...updatedFields,
      };
    },

    toggleDone(id: string, nowMs: number = Date.now()): TaskRecord {
      const existing = this.getById(id);
      if (!existing) {
        throw new Error(`Task not found: ${id}`);
      }

      const nextStatus: TaskStatus = existing.status === 'done' ? 'todo' : 'done';
      const nextCompletedAt = nextStatus === 'done' ? nowMs : null;

      db.update(tasks)
        .set({
          status: nextStatus,
          completedAt: nextCompletedAt,
          updatedAt: nowMs,
          syncState: 'dirty',
        })
        .where(eq(tasks.id, id))
        .run();

      return {
        ...existing,
        status: nextStatus,
        completedAt: nextCompletedAt,
        updatedAt: nowMs,
        syncState: 'dirty',
      };
    },

    softDelete(id: string, nowMs: number = Date.now()): void {
      const existing = this.getById(id);
      if (!existing) {
        throw new Error(`Task not found: ${id}`);
      }
      db.update(tasks)
        .set({
          deletedAt: nowMs,
          updatedAt: nowMs,
          syncState: 'dirty',
        })
        .where(eq(tasks.id, id))
        .run();
    },

    restore(id: string, nowMs: number = Date.now()): TaskRecord {
      const deleted = db
        .select()
        .from(tasks)
        .where(and(eq(tasks.id, id), isNotNull(tasks.deletedAt)))
        .get();

      if (!deleted) {
        throw new Error(`Deleted task not found in trash: ${id}`);
      }

      db.update(tasks)
        .set({
          deletedAt: null,
          updatedAt: nowMs,
          syncState: 'dirty',
        })
        .where(eq(tasks.id, id))
        .run();

      return {
        ...deleted,
        deletedAt: null,
        updatedAt: nowMs,
        syncState: 'dirty',
      };
    },

    listToday(nowMs: number = Date.now()): TaskRecord[] {
      const { endOfDayMs } = getLocalDayBounds(nowMs);
      const rows = db
        .select()
        .from(tasks)
        .where(
          and(
            isNull(tasks.deletedAt),
            eq(tasks.status, 'todo'),
            or(isNull(tasks.dueAt), lte(tasks.dueAt, endOfDayMs))
          )
        )
        .all();

      return sortTodayTasks(rows, nowMs);
    },

    listOverdue(nowMs: number = Date.now()): TaskRecord[] {
      return db
        .select()
        .from(tasks)
        .where(
          and(
            isNull(tasks.deletedAt),
            eq(tasks.status, 'todo'),
            isNotNull(tasks.dueAt),
            lt(tasks.dueAt, nowMs)
          )
        )
        .orderBy(asc(tasks.dueAt), desc(tasks.priority))
        .all();
    },

    listUpcoming(nowMs: number = Date.now(), daysAhead: number = 30): TaskRecord[] {
      const { endOfDayMs } = getLocalDayBounds(nowMs);
      const horizonMs = endOfDayMs + daysAhead * 24 * 60 * 60 * 1000;

      return db
        .select()
        .from(tasks)
        .where(
          and(
            isNull(tasks.deletedAt),
            eq(tasks.status, 'todo'),
            isNotNull(tasks.dueAt),
            gt(tasks.dueAt, endOfDayMs),
            lte(tasks.dueAt, horizonMs)
          )
        )
        .orderBy(asc(tasks.dueAt), desc(tasks.priority), asc(tasks.sortOrder))
        .all();
    },

    listCompleted(): TaskRecord[] {
      return db
        .select()
        .from(tasks)
        .where(and(isNull(tasks.deletedAt), eq(tasks.status, 'done')))
        .orderBy(desc(tasks.completedAt), desc(tasks.updatedAt))
        .all();
    },

    listTrash(): TaskRecord[] {
      return db
        .select()
        .from(tasks)
        .where(isNotNull(tasks.deletedAt))
        .orderBy(desc(tasks.deletedAt))
        .all();
    },

    listAllActive(): TaskRecord[] {
      return db
        .select()
        .from(tasks)
        .where(isNull(tasks.deletedAt))
        .orderBy(desc(tasks.isPinned), desc(tasks.priority), asc(tasks.sortOrder))
        .all();
    },

    countByStatus(nowMs: number = Date.now()): {
      today: number;
      overdue: number;
      upcoming: number;
      completed: number;
      trash: number;
    } {
      const { startOfDayMs, endOfDayMs } = getLocalDayBounds(nowMs);
      const activeTodo = db
        .select()
        .from(tasks)
        .where(and(isNull(tasks.deletedAt), eq(tasks.status, 'todo')))
        .all();
      const completed = db
        .select({ id: tasks.id })
        .from(tasks)
        .where(and(isNull(tasks.deletedAt), eq(tasks.status, 'done')))
        .all();
      const trash = db
        .select({ id: tasks.id })
        .from(tasks)
        .where(isNotNull(tasks.deletedAt))
        .all();

      let todayCount = 0;
      let overdueCount = 0;
      let upcomingCount = 0;

      for (const task of activeTodo) {
        if (task.dueAt === null) {
          todayCount++;
        } else if (task.dueAt < nowMs) {
          overdueCount++;
          todayCount++;
        } else if (task.dueAt >= startOfDayMs && task.dueAt <= endOfDayMs) {
          todayCount++;
        } else {
          upcomingCount++;
        }
      }

      return {
        today: todayCount,
        overdue: overdueCount,
        upcoming: upcomingCount,
        completed: completed.length,
        trash: trash.length,
      };
    },
  };
}

// Re-export gte usage guard (unused import prevention handled cleanly)
void gte;
