import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, lt, lte, or } from 'drizzle-orm';
import { checklistItems, projects, tags, tasks, taskTags } from '@/db/schema';
import { computeNextOccurrence, parseStoredRepeatRule } from '@/services/recurrence-service';
import { DEFAULT_INBOX_PROJECT_ID } from '@/db/seed';
import type { DinacharyaDb, TaskRecord } from '@/db/types';
import { generateId } from '@/utils/id';
import { computeMoveSortOrder, rebalanceSortOrders } from '@/utils/sort-order';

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
  parentId?: string | null;
  sortOrder?: number;
  repeatRule?: string | null;
  repeatEndAt?: number | null;
  reminderOffsetMin?: number | null;
}

export interface ReorderResult {
  movedId: string;
  sortOrder: number;
  rebalanced: boolean;
  updatedRows: number;
}

export interface SubtaskProgress {
  done: number;
  total: number;
  allDone: boolean;
}

export const DEFAULT_TRASH_RETENTION_DAYS = 30;

export interface PurgeTrashResult {
  tasksPurged: number;
  projectsPurged: number;
  tagsPurged: number;
  checklistItemsPurged: number;
  totalPurged: number;
}

export interface CompleteTaskResult {
  task: TaskRecord;
  spawnedNext: TaskRecord | null;
}

export interface BulkCompleteResult {
  completedCount: number;
  spawnedCount: number;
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
  function validateParentAssignment(taskId: string, parentId: string): TaskRecord {
    if (parentId === taskId) {
      throw new Error('A task cannot be its own parent');
    }

    const parent = db
      .select()
      .from(tasks)
      .where(and(eq(tasks.id, parentId), isNull(tasks.deletedAt)))
      .get();

    if (!parent) {
      throw new Error(`Parent task not found: ${parentId}`);
    }

    if (parent.parentId !== null) {
      throw new Error('Subtasks cannot be nested more than two levels deep');
    }

    return parent;
  }

  return {
    create(input: CreateTaskInput, nowMs: number = Date.now()): TaskRecord {
      const title = validateTitle(input.title);
      const priority = validatePriority(input.priority ?? 0);
      const id = input.id ?? generateId();
      if (input.repeatRule !== undefined && input.repeatRule !== null) {
        parseStoredRepeatRule(input.repeatRule);
      }

      let resolvedProjectId = input.projectId ?? DEFAULT_INBOX_PROJECT_ID;
      const parentId = input.parentId ?? null;

      if (parentId !== null) {
        const parent = validateParentAssignment(id, parentId);
        if (input.projectId === undefined) {
          resolvedProjectId = parent.projectId;
        }
      }

      const record: TaskRecord = {
        id,
        title,
        notes: input.notes ?? null,
        projectId: resolvedProjectId,
        dueAt: input.dueAt ?? null,
        hasTime: input.hasTime ?? false,
        priority,
        status: 'todo',
        completedAt: null,
        isPinned: input.isPinned ?? false,
        parentId,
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

      if (patch.repeatRule !== undefined && patch.repeatRule !== null) {
        parseStoredRepeatRule(patch.repeatRule);
      }

      let nextParentId = existing.parentId;
      if (patch.parentId !== undefined) {
        if (patch.parentId !== null) {
          validateParentAssignment(id, patch.parentId);
          const existingChildren = this.listSubtasks(id);
          if (existingChildren.length > 0) {
            throw new Error('Cannot convert a task with subtasks into a subtask');
          }
        }
        nextParentId = patch.parentId;
      }

      const updatedFields = {
        title: nextTitle,
        notes: patch.notes !== undefined ? patch.notes : existing.notes,
        projectId: patch.projectId !== undefined ? patch.projectId : existing.projectId,
        dueAt: patch.dueAt !== undefined ? patch.dueAt : existing.dueAt,
        hasTime: patch.hasTime !== undefined ? patch.hasTime : existing.hasTime,
        priority: nextPriority,
        isPinned: patch.isPinned !== undefined ? patch.isPinned : existing.isPinned,
        parentId: nextParentId,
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

    completeTask(id: string, nowMs: number = Date.now()): CompleteTaskResult {
      const existing = this.getById(id);
      if (!existing) {
        throw new Error(`Task not found: ${id}`);
      }

      if (existing.status === 'done') {
        return { task: existing, spawnedNext: null };
      }

      let spawnedNext: TaskRecord | null = null;

      db.transaction((tx) => {
        tx.update(tasks)
          .set({
            status: 'done',
            completedAt: nowMs,
            updatedAt: nowMs,
            syncState: 'dirty',
          })
          .where(eq(tasks.id, id))
          .run();

        if (existing.repeatRule) {
          const nextDueAt = computeNextOccurrence({
            repeatRule: existing.repeatRule,
            dueAt: existing.dueAt,
            completedAt: nowMs,
            hasTime: existing.hasTime,
            repeatEndAt: existing.repeatEndAt,
          });

          if (nextDueAt !== null) {
            const nextId = generateId();
            const nextRecord: TaskRecord = {
              id: nextId,
              title: existing.title,
              notes: existing.notes,
              projectId: existing.projectId,
              dueAt: nextDueAt,
              hasTime: existing.hasTime,
              priority: existing.priority,
              status: 'todo',
              completedAt: null,
              isPinned: existing.isPinned,
              parentId: existing.parentId,
              sortOrder: existing.sortOrder,
              repeatRule: existing.repeatRule,
              repeatEndAt: existing.repeatEndAt,
              reminderOffsetMin: existing.reminderOffsetMin,
              locationId: existing.locationId,
              createdAt: nowMs,
              updatedAt: nowMs,
              deletedAt: null,
              syncState: 'dirty',
            };

            tx.insert(tasks).values(nextRecord).run();

            // Clone tags onto the next occurrence
            const existingTags = tx
              .select({ tagId: taskTags.tagId })
              .from(taskTags)
              .where(eq(taskTags.taskId, existing.id))
              .all();

            for (const link of existingTags) {
              tx.insert(taskTags)
                .values({ taskId: nextId, tagId: link.tagId })
                .onConflictDoNothing()
                .run();
            }

            // Clone active checklist items reset to unchecked (isDone = false)
            const existingChecklist = tx
              .select()
              .from(checklistItems)
              .where(
                and(
                  eq(checklistItems.taskId, existing.id),
                  isNull(checklistItems.deletedAt)
                )
              )
              .orderBy(asc(checklistItems.sortOrder), asc(checklistItems.createdAt))
              .all();

            for (const item of existingChecklist) {
              tx.insert(checklistItems)
                .values({
                  id: generateId(),
                  taskId: nextId,
                  text: item.text,
                  isDone: false,
                  sortOrder: item.sortOrder,
                  createdAt: nowMs,
                  updatedAt: nowMs,
                  deletedAt: null,
                  syncState: 'dirty',
                })
                .run();
            }

            spawnedNext = nextRecord;
          }
        }
      });

      return {
        task: {
          ...existing,
          status: 'done',
          completedAt: nowMs,
          updatedAt: nowMs,
          syncState: 'dirty',
        },
        spawnedNext,
      };
    },

    toggleDone(id: string, nowMs: number = Date.now()): TaskRecord {
      const existing = this.getById(id);
      if (!existing) {
        throw new Error(`Task not found: ${id}`);
      }

      if (existing.status === 'todo') {
        return this.completeTask(id, nowMs).task;
      }

      db.update(tasks)
        .set({
          status: 'todo',
          completedAt: null,
          updatedAt: nowMs,
          syncState: 'dirty',
        })
        .where(eq(tasks.id, id))
        .run();

      return {
        ...existing,
        status: 'todo',
        completedAt: null,
        updatedAt: nowMs,
        syncState: 'dirty',
      };
    },

    togglePin(id: string, nowMs: number = Date.now()): TaskRecord {
      const existing = this.getById(id);
      if (!existing) {
        throw new Error(`Task not found: ${id}`);
      }

      const nextPinned = !existing.isPinned;
      db.update(tasks)
        .set({
          isPinned: nextPinned,
          updatedAt: nowMs,
          syncState: 'dirty',
        })
        .where(eq(tasks.id, id))
        .run();

      return {
        ...existing,
        isPinned: nextPinned,
        updatedAt: nowMs,
        syncState: 'dirty',
      };
    },

    /**
     * Reorders one task inside an ordered list of task IDs using fractional indexing.
     * Updates a SINGLE row when neighbor gap > 1e-4; automatically rebalances all rows
     * in one transaction when precision runs low or timestamps collide.
     */
    reorderInList(
      orderedIds: readonly string[],
      fromIndex: number,
      toIndex: number,
      nowMs: number = Date.now()
    ): ReorderResult {
      if (orderedIds.length === 0) {
        throw new Error('Cannot reorder an empty list');
      }

      const records: TaskRecord[] = orderedIds.map((id) => {
        const rec = this.getById(id);
        if (!rec) {
          throw new Error(`Task not found in reorder list: ${id}`);
        }
        return rec;
      });

      const currentOrders = records.map((r) => r.sortOrder);
      const move = computeMoveSortOrder(currentOrders, fromIndex, toIndex);
      const movedId = orderedIds[fromIndex];

      if (!move.changed) {
        return {
          movedId,
          sortOrder: move.sortOrder,
          rebalanced: false,
          updatedRows: 0,
        };
      }

      if (!move.needsRebalance) {
        db.update(tasks)
          .set({
            sortOrder: move.sortOrder,
            updatedAt: nowMs,
            syncState: 'dirty',
          })
          .where(eq(tasks.id, movedId))
          .run();

        return {
          movedId,
          sortOrder: move.sortOrder,
          rebalanced: false,
          updatedRows: 1,
        };
      }

      const nextOrderIds = [...orderedIds];
      const [pulled] = nextOrderIds.splice(fromIndex, 1);
      nextOrderIds.splice(toIndex, 0, pulled);
      const spacedOrders = rebalanceSortOrders(nextOrderIds.length);

      db.transaction((tx) => {
        for (let i = 0; i < nextOrderIds.length; i++) {
          tx.update(tasks)
            .set({
              sortOrder: spacedOrders[i],
              updatedAt: nowMs,
              syncState: 'dirty',
            })
            .where(eq(tasks.id, nextOrderIds[i]))
            .run();
        }
      });

      return {
        movedId,
        sortOrder: spacedOrders[toIndex],
        rebalanced: true,
        updatedRows: nextOrderIds.length,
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

    hardDelete(id: string): void {
      const trashed = db
        .select({ id: tasks.id })
        .from(tasks)
        .where(and(eq(tasks.id, id), isNotNull(tasks.deletedAt)))
        .get();

      if (!trashed) {
        throw new Error('Only soft-deleted tasks in Trash can be permanently deleted');
      }

      db.delete(tasks).where(eq(tasks.id, id)).run();
    },

    emptyTrash(): number {
      const trashed = db
        .select({ id: tasks.id })
        .from(tasks)
        .where(isNotNull(tasks.deletedAt))
        .all();

      if (trashed.length === 0) {
        return 0;
      }

      db.transaction((tx) => {
        tx.delete(tasks).where(isNotNull(tasks.deletedAt)).run();
      });

      return trashed.length;
    },

    purgeExpiredTrash(
      nowMs: number = Date.now(),
      retentionDays: number = DEFAULT_TRASH_RETENTION_DAYS
    ): PurgeTrashResult {
      if (!Number.isInteger(retentionDays) || retentionDays < 1) {
        throw new Error('Retention days must be a positive integer');
      }

      const cutoffMs = nowMs - retentionDays * 24 * 60 * 60 * 1000;

      const expiredChecklist = db
        .select({ id: checklistItems.id })
        .from(checklistItems)
        .where(and(isNotNull(checklistItems.deletedAt), lte(checklistItems.deletedAt, cutoffMs)))
        .all();

      const expiredTasks = db
        .select({ id: tasks.id })
        .from(tasks)
        .where(and(isNotNull(tasks.deletedAt), lte(tasks.deletedAt, cutoffMs)))
        .all();

      const expiredTags = db
        .select({ id: tags.id })
        .from(tags)
        .where(and(isNotNull(tags.deletedAt), lte(tags.deletedAt, cutoffMs)))
        .all();

      const expiredProjects = db
        .select({ id: projects.id })
        .from(projects)
        .where(and(isNotNull(projects.deletedAt), lte(projects.deletedAt, cutoffMs)))
        .all();

      const totalPurged =
        expiredChecklist.length +
        expiredTasks.length +
        expiredTags.length +
        expiredProjects.length;

      if (totalPurged > 0) {
        db.transaction((tx) => {
          if (expiredChecklist.length > 0) {
            tx.delete(checklistItems)
              .where(
                and(isNotNull(checklistItems.deletedAt), lte(checklistItems.deletedAt, cutoffMs))
              )
              .run();
          }
          if (expiredTasks.length > 0) {
            tx.delete(tasks)
              .where(and(isNotNull(tasks.deletedAt), lte(tasks.deletedAt, cutoffMs)))
              .run();
          }
          if (expiredTags.length > 0) {
            tx.delete(tags)
              .where(and(isNotNull(tags.deletedAt), lte(tags.deletedAt, cutoffMs)))
              .run();
          }
          if (expiredProjects.length > 0) {
            tx.delete(projects)
              .where(and(isNotNull(projects.deletedAt), lte(projects.deletedAt, cutoffMs)))
              .run();
          }
        });
      }

      return {
        tasksPurged: expiredTasks.length,
        projectsPurged: expiredProjects.length,
        tagsPurged: expiredTags.length,
        checklistItemsPurged: expiredChecklist.length,
        totalPurged,
      };
    },

    listSubtasks(parentId: string): TaskRecord[] {
      return db
        .select()
        .from(tasks)
        .where(and(eq(tasks.parentId, parentId), isNull(tasks.deletedAt)))
        .orderBy(asc(tasks.sortOrder), asc(tasks.createdAt))
        .all();
    },

    getSubtaskProgress(parentId: string): SubtaskProgress {
      const children = this.listSubtasks(parentId);
      let done = 0;
      for (const child of children) {
        if (child.status === 'done') done++;
      }
      return {
        done,
        total: children.length,
        allDone: children.length > 0 && done === children.length,
      };
    },

    listByProject(projectId: string, includeCompleted: boolean = false): TaskRecord[] {
      const conditions = [
        isNull(tasks.deletedAt),
        isNull(tasks.parentId),
        eq(tasks.projectId, projectId),
      ];
      if (!includeCompleted) {
        conditions.push(eq(tasks.status, 'todo'));
      }

      return db
        .select()
        .from(tasks)
        .where(and(...conditions))
        .orderBy(desc(tasks.isPinned), asc(tasks.sortOrder), asc(tasks.createdAt))
        .all();
    },

    listToday(nowMs: number = Date.now()): TaskRecord[] {
      const { endOfDayMs } = getLocalDayBounds(nowMs);
      const rows = db
        .select()
        .from(tasks)
        .where(
          and(
            isNull(tasks.deletedAt),
            isNull(tasks.parentId),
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
            isNull(tasks.parentId),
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
            isNull(tasks.parentId),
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
        .where(
          and(
            isNull(tasks.deletedAt),
            isNull(tasks.parentId),
            eq(tasks.status, 'done')
          )
        )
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
        .where(
          and(
            isNull(tasks.deletedAt),
            isNull(tasks.parentId),
            eq(tasks.status, 'todo')
          )
        )
        .all();
      const completed = db
        .select({ id: tasks.id })
        .from(tasks)
        .where(
          and(
            isNull(tasks.deletedAt),
            isNull(tasks.parentId),
            eq(tasks.status, 'done')
          )
        )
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

    bulkComplete(
      ids: readonly string[],
      nowMs: number = Date.now()
    ): BulkCompleteResult {
      const uniqueIds = Array.from(new Set(ids));
      if (uniqueIds.length === 0) {
        return { completedCount: 0, spawnedCount: 0 };
      }

      let completedCount = 0;
      let spawnedCount = 0;

      db.transaction((tx) => {
        const targets = tx
          .select()
          .from(tasks)
          .where(
            and(
              inArray(tasks.id, uniqueIds),
              isNull(tasks.deletedAt),
              eq(tasks.status, 'todo')
            )
          )
          .all();

        for (const existing of targets) {
          tx.update(tasks)
            .set({
              status: 'done',
              completedAt: nowMs,
              updatedAt: nowMs,
              syncState: 'dirty',
            })
            .where(eq(tasks.id, existing.id))
            .run();
          completedCount++;

          if (existing.repeatRule) {
            const nextDueAt = computeNextOccurrence({
              repeatRule: existing.repeatRule,
              dueAt: existing.dueAt,
              completedAt: nowMs,
              hasTime: existing.hasTime,
              repeatEndAt: existing.repeatEndAt,
            });
            if (nextDueAt !== null) {
              const nextId = generateId();
              tx.insert(tasks)
                .values({
                  id: nextId,
                  title: existing.title,
                  notes: existing.notes,
                  projectId: existing.projectId,
                  dueAt: nextDueAt,
                  hasTime: existing.hasTime,
                  priority: existing.priority,
                  status: 'todo',
                  completedAt: null,
                  isPinned: existing.isPinned,
                  parentId: existing.parentId,
                  sortOrder: existing.sortOrder,
                  repeatRule: existing.repeatRule,
                  repeatEndAt: existing.repeatEndAt,
                  reminderOffsetMin: existing.reminderOffsetMin,
                  locationId: existing.locationId,
                  createdAt: nowMs,
                  updatedAt: nowMs,
                  deletedAt: null,
                  syncState: 'dirty',
                })
                .run();
              spawnedCount++;
            }
          }
        }
      });

      return { completedCount, spawnedCount };
    },

    bulkMoveProject(
      ids: readonly string[],
      projectId: string,
      nowMs: number = Date.now()
    ): number {
      const project = db
        .select({ id: projects.id })
        .from(projects)
        .where(and(eq(projects.id, projectId), isNull(projects.deletedAt)))
        .get();

      if (!project) {
        throw new Error(`Project not found: ${projectId}`);
      }

      const uniqueIds = Array.from(new Set(ids));
      if (uniqueIds.length === 0) return 0;

      let movedCount = 0;
      db.transaction((tx) => {
        const activeRows = tx
          .select({ id: tasks.id })
          .from(tasks)
          .where(and(inArray(tasks.id, uniqueIds), isNull(tasks.deletedAt)))
          .all();

        if (activeRows.length === 0) return;

        const activeIds = activeRows.map((r) => r.id);
        tx.update(tasks)
          .set({
            projectId,
            updatedAt: nowMs,
            syncState: 'dirty',
          })
          .where(inArray(tasks.id, activeIds))
          .run();
        movedCount = activeIds.length;
      });

      return movedCount;
    },

    bulkSetPriority(
      ids: readonly string[],
      priority: number,
      nowMs: number = Date.now()
    ): number {
      const validPriority = validatePriority(priority);
      const uniqueIds = Array.from(new Set(ids));
      if (uniqueIds.length === 0) return 0;

      let updatedCount = 0;
      db.transaction((tx) => {
        const activeRows = tx
          .select({ id: tasks.id })
          .from(tasks)
          .where(and(inArray(tasks.id, uniqueIds), isNull(tasks.deletedAt)))
          .all();

        if (activeRows.length === 0) return;

        const activeIds = activeRows.map((r) => r.id);
        tx.update(tasks)
          .set({
            priority: validPriority,
            updatedAt: nowMs,
            syncState: 'dirty',
          })
          .where(inArray(tasks.id, activeIds))
          .run();
        updatedCount = activeIds.length;
      });

      return updatedCount;
    },

    bulkAddTag(
      ids: readonly string[],
      tagId: string,
      nowMs: number = Date.now()
    ): number {
      const tag = db
        .select({ id: tags.id })
        .from(tags)
        .where(and(eq(tags.id, tagId), isNull(tags.deletedAt)))
        .get();

      if (!tag) {
        throw new Error(`Tag not found: ${tagId}`);
      }

      const uniqueIds = Array.from(new Set(ids));
      if (uniqueIds.length === 0) return 0;

      let taggedCount = 0;
      db.transaction((tx) => {
        const activeRows = tx
          .select({ id: tasks.id })
          .from(tasks)
          .where(and(inArray(tasks.id, uniqueIds), isNull(tasks.deletedAt)))
          .all();

        for (const row of activeRows) {
          tx.insert(taskTags)
            .values({ taskId: row.id, tagId })
            .onConflictDoNothing()
            .run();
          tx.update(tasks)
            .set({ updatedAt: nowMs, syncState: 'dirty' })
            .where(eq(tasks.id, row.id))
            .run();
          taggedCount++;
        }
      });

      return taggedCount;
    },

    bulkSoftDelete(
      ids: readonly string[],
      nowMs: number = Date.now()
    ): number {
      const uniqueIds = Array.from(new Set(ids));
      if (uniqueIds.length === 0) return 0;

      let deletedCount = 0;
      db.transaction((tx) => {
        const activeRows = tx
          .select({ id: tasks.id })
          .from(tasks)
          .where(and(inArray(tasks.id, uniqueIds), isNull(tasks.deletedAt)))
          .all();

        if (activeRows.length === 0) return;

        const activeIds = activeRows.map((r) => r.id);
        tx.update(tasks)
          .set({
            deletedAt: nowMs,
            updatedAt: nowMs,
            syncState: 'dirty',
          })
          .where(inArray(tasks.id, activeIds))
          .run();
        deletedCount = activeIds.length;
      });

      return deletedCount;
    },
  };
}
