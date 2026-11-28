import { and, asc, eq, isNull, lte } from 'drizzle-orm';
import { reminders, tasks, type ReminderType } from '@/db/schema';
import type { DinacharyaDb, ReminderRecord } from '@/db/types';
import { generateId } from '@/utils/id';

export interface CreateReminderInput {
  id?: string;
  taskId: string;
  triggerAt: number;
  notificationId: string | null;
  type?: ReminderType;
}

export function createReminderRepo(db: DinacharyaDb) {
  return {
    listAllActive(type: ReminderType = 'time'): ReminderRecord[] {
      return db
        .select()
        .from(reminders)
        .where(and(isNull(reminders.deletedAt), eq(reminders.type, type)))
        .orderBy(asc(reminders.triggerAt), asc(reminders.createdAt))
        .all();
    },

    listActiveByTask(taskId: string, type: ReminderType = 'time'): ReminderRecord[] {
      return db
        .select()
        .from(reminders)
        .where(
          and(
            eq(reminders.taskId, taskId),
            eq(reminders.type, type),
            isNull(reminders.deletedAt)
          )
        )
        .orderBy(asc(reminders.triggerAt), asc(reminders.createdAt))
        .all();
    },

    getByNotificationId(notificationId: string): ReminderRecord | undefined {
      return db
        .select()
        .from(reminders)
        .where(
          and(
            eq(reminders.notificationId, notificationId),
            isNull(reminders.deletedAt)
          )
        )
        .get();
    },

    create(
      input: CreateReminderInput,
      nowMs: number = Date.now()
    ): ReminderRecord {
      const activeTask = db
        .select({ id: tasks.id })
        .from(tasks)
        .where(and(eq(tasks.id, input.taskId), isNull(tasks.deletedAt)))
        .get();

      if (!activeTask) {
        throw new Error(`Task not found: ${input.taskId}`);
      }

      if (!Number.isFinite(input.triggerAt) || input.triggerAt <= 0) {
        throw new Error('Reminder triggerAt must be a positive timestamp');
      }

      const record: ReminderRecord = {
        id: input.id ?? generateId(),
        taskId: input.taskId,
        triggerAt: Math.floor(input.triggerAt),
        notificationId: input.notificationId,
        type: input.type ?? 'time',
        createdAt: nowMs,
        updatedAt: nowMs,
        deletedAt: null,
        syncState: 'dirty',
      };

      db.insert(reminders).values(record).run();
      return record;
    },

    softDeleteById(id: string, nowMs: number = Date.now()): string | null {
      const existing = db
        .select()
        .from(reminders)
        .where(and(eq(reminders.id, id), isNull(reminders.deletedAt)))
        .get();

      if (!existing) {
        return null;
      }

      db.update(reminders)
        .set({
          deletedAt: nowMs,
          updatedAt: nowMs,
          syncState: 'dirty',
        })
        .where(eq(reminders.id, id))
        .run();

      return existing.notificationId;
    },

    softDeleteByTask(
      taskId: string,
      nowMs: number = Date.now(),
      type: ReminderType = 'time'
    ): string[] {
      const active = this.listActiveByTask(taskId, type);
      if (active.length === 0) {
        return [];
      }

      const cancelledIds = active
        .map((r) => r.notificationId)
        .filter((nid): nid is string => typeof nid === 'string' && nid.length > 0);

      db.update(reminders)
        .set({
          deletedAt: nowMs,
          updatedAt: nowMs,
          syncState: 'dirty',
        })
        .where(
          and(
            eq(reminders.taskId, taskId),
            eq(reminders.type, type),
            isNull(reminders.deletedAt)
          )
        )
        .run();

      return cancelledIds;
    },

    softDeleteExpired(nowMs: number = Date.now()): string[] {
      const expired = db
        .select()
        .from(reminders)
        .where(and(isNull(reminders.deletedAt), lte(reminders.triggerAt, nowMs)))
        .all();

      if (expired.length === 0) {
        return [];
      }

      const cancelledIds = expired
        .map((r) => r.notificationId)
        .filter((nid): nid is string => typeof nid === 'string' && nid.length > 0);

      db.update(reminders)
        .set({
          deletedAt: nowMs,
          updatedAt: nowMs,
          syncState: 'dirty',
        })
        .where(and(isNull(reminders.deletedAt), lte(reminders.triggerAt, nowMs)))
        .run();

      return cancelledIds;
    },
  };
}
