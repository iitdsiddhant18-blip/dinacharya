import { and, asc, eq, isNull } from 'drizzle-orm';
import { checklistItems, tasks } from '@/db/schema';
import type { ChecklistItemRecord, DinacharyaDb } from '@/db/types';
import { generateId } from '@/utils/id';
import { MAX_CHECKLIST_ITEM_LENGTH } from '@/utils/organization';
import { SORT_ORDER_STEP } from '@/utils/sort-order';

export interface CreateChecklistItemInput {
  id?: string;
  taskId: string;
  text: string;
  sortOrder?: number;
}

export interface ProgressCounts {
  done: number;
  total: number;
}

function validateChecklistText(rawText: string): string {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error('Checklist item text cannot be empty');
  }
  if (trimmed.length > MAX_CHECKLIST_ITEM_LENGTH) {
    throw new Error(
      `Checklist item cannot exceed ${MAX_CHECKLIST_ITEM_LENGTH} characters`
    );
  }
  return trimmed;
}

export function createChecklistRepo(db: DinacharyaDb) {
  return {
    listByTask(taskId: string): ChecklistItemRecord[] {
      return db
        .select()
        .from(checklistItems)
        .where(
          and(eq(checklistItems.taskId, taskId), isNull(checklistItems.deletedAt))
        )
        .orderBy(asc(checklistItems.sortOrder), asc(checklistItems.createdAt))
        .all();
    },

    getById(id: string): ChecklistItemRecord | undefined {
      return db
        .select()
        .from(checklistItems)
        .where(and(eq(checklistItems.id, id), isNull(checklistItems.deletedAt)))
        .get();
    },

    create(
      input: CreateChecklistItemInput,
      nowMs: number = Date.now()
    ): ChecklistItemRecord {
      const text = validateChecklistText(input.text);
      const activeTask = db
        .select({ id: tasks.id })
        .from(tasks)
        .where(and(eq(tasks.id, input.taskId), isNull(tasks.deletedAt)))
        .get();

      if (!activeTask) {
        throw new Error(`Task not found: ${input.taskId}`);
      }

      const existing = this.listByTask(input.taskId);
      const nextSortOrder =
        input.sortOrder ??
        (existing.length > 0
          ? existing[existing.length - 1].sortOrder + SORT_ORDER_STEP
          : SORT_ORDER_STEP);

      const record: ChecklistItemRecord = {
        id: input.id ?? generateId(),
        taskId: input.taskId,
        text,
        isDone: false,
        sortOrder: nextSortOrder,
        createdAt: nowMs,
        updatedAt: nowMs,
        deletedAt: null,
        syncState: 'dirty',
      };

      db.insert(checklistItems).values(record).run();
      return record;
    },

    toggleDone(id: string, nowMs: number = Date.now()): ChecklistItemRecord {
      const existing = this.getById(id);
      if (!existing) {
        throw new Error(`Checklist item not found: ${id}`);
      }

      const nextIsDone = !existing.isDone;
      db.update(checklistItems)
        .set({
          isDone: nextIsDone,
          updatedAt: nowMs,
          syncState: 'dirty',
        })
        .where(eq(checklistItems.id, id))
        .run();

      return {
        ...existing,
        isDone: nextIsDone,
        updatedAt: nowMs,
        syncState: 'dirty',
      };
    },

    updateText(
      id: string,
      rawText: string,
      nowMs: number = Date.now()
    ): ChecklistItemRecord {
      const existing = this.getById(id);
      if (!existing) {
        throw new Error(`Checklist item not found: ${id}`);
      }

      const text = validateChecklistText(rawText);
      db.update(checklistItems)
        .set({
          text,
          updatedAt: nowMs,
          syncState: 'dirty',
        })
        .where(eq(checklistItems.id, id))
        .run();

      return {
        ...existing,
        text,
        updatedAt: nowMs,
        syncState: 'dirty',
      };
    },

    softDelete(id: string, nowMs: number = Date.now()): void {
      const existing = this.getById(id);
      if (!existing) {
        throw new Error(`Checklist item not found: ${id}`);
      }

      db.update(checklistItems)
        .set({
          deletedAt: nowMs,
          updatedAt: nowMs,
          syncState: 'dirty',
        })
        .where(eq(checklistItems.id, id))
        .run();
    },

    getProgressForTask(taskId: string): ProgressCounts {
      const items = this.listByTask(taskId);
      let done = 0;
      for (const item of items) {
        if (item.isDone) done++;
      }
      return { done, total: items.length };
    },
  };
}
