import { and, asc, eq, isNull } from 'drizzle-orm';
import { tags, tasks, taskTags } from '@/db/schema';
import type { DinacharyaDb, TagRecord, TaskTagRecord } from '@/db/types';
import { generateId } from '@/utils/id';
import { MAX_TAG_NAME_LENGTH } from '@/utils/organization';

export interface CreateTagInput {
  id?: string;
  name: string;
  color: string;
}

export interface UpdateTagInput {
  name?: string;
  color?: string;
}

function validateTagName(rawName: string): string {
  const trimmed = rawName.trim();
  if (!trimmed) {
    throw new Error('Tag name is required');
  }
  if (trimmed.length > MAX_TAG_NAME_LENGTH) {
    throw new Error(`Tag name cannot exceed ${MAX_TAG_NAME_LENGTH} characters`);
  }
  return trimmed;
}

export function createTagRepo(db: DinacharyaDb) {
  return {
    listActive(): TagRecord[] {
      return db
        .select()
        .from(tags)
        .where(isNull(tags.deletedAt))
        .orderBy(asc(tags.name), asc(tags.createdAt))
        .all();
    },

    getById(id: string): TagRecord | undefined {
      return db
        .select()
        .from(tags)
        .where(and(eq(tags.id, id), isNull(tags.deletedAt)))
        .get();
    },

    create(input: CreateTagInput, nowMs: number = Date.now()): TagRecord {
      const trimmed = validateTagName(input.name);
      const lower = trimmed.toLowerCase();

      const active = this.listActive();
      if (active.some((t) => t.name.toLowerCase() === lower)) {
        throw new Error('A tag with this name already exists');
      }

      const record: TagRecord = {
        id: input.id ?? generateId(),
        name: trimmed,
        color: input.color,
        createdAt: nowMs,
        updatedAt: nowMs,
        deletedAt: null,
        syncState: 'dirty',
      };

      db.insert(tags).values(record).run();
      return record;
    },

    update(id: string, patch: UpdateTagInput, nowMs: number = Date.now()): TagRecord {
      const existing = this.getById(id);
      if (!existing) {
        throw new Error(`Tag not found: ${id}`);
      }

      const nextName =
        patch.name !== undefined ? validateTagName(patch.name) : existing.name;

      if (patch.name !== undefined) {
        const lower = nextName.toLowerCase();
        const active = this.listActive();
        if (active.some((t) => t.id !== id && t.name.toLowerCase() === lower)) {
          throw new Error('A tag with this name already exists');
        }
      }

      const updatedFields = {
        name: nextName,
        color: patch.color !== undefined ? patch.color : existing.color,
        updatedAt: nowMs,
        syncState: 'dirty' as const,
      };

      db.update(tags).set(updatedFields).where(eq(tags.id, id)).run();
      return {
        ...existing,
        ...updatedFields,
      };
    },

    softDelete(id: string, nowMs: number = Date.now()): void {
      const existing = this.getById(id);
      if (!existing) {
        throw new Error(`Tag not found: ${id}`);
      }

      db.transaction((tx) => {
        tx.delete(taskTags).where(eq(taskTags.tagId, id)).run();
        tx.update(tags)
          .set({
            deletedAt: nowMs,
            updatedAt: nowMs,
            syncState: 'dirty',
          })
          .where(eq(tags.id, id))
          .run();
      });
    },

    getTagsForTask(taskId: string): TagRecord[] {
      const rows = db
        .select({ tag: tags })
        .from(taskTags)
        .innerJoin(tags, eq(taskTags.tagId, tags.id))
        .where(and(eq(taskTags.taskId, taskId), isNull(tags.deletedAt)))
        .orderBy(asc(tags.name))
        .all();

      return rows.map((r) => r.tag);
    },

    listAllTaskTags(): TaskTagRecord[] {
      return db.select().from(taskTags).all();
    },

    setTaskTags(taskId: string, tagIds: readonly string[], nowMs: number = Date.now()): TagRecord[] {
      const activeTask = db
        .select({ id: tasks.id })
        .from(tasks)
        .where(and(eq(tasks.id, taskId), isNull(tasks.deletedAt)))
        .get();

      if (!activeTask) {
        throw new Error(`Task not found: ${taskId}`);
      }

      const uniqueTagIds = Array.from(new Set(tagIds));
      for (const tagId of uniqueTagIds) {
        const activeTag = this.getById(tagId);
        if (!activeTag) {
          throw new Error(`Tag not found: ${tagId}`);
        }
      }

      db.transaction((tx) => {
        tx.delete(taskTags).where(eq(taskTags.taskId, taskId)).run();
        for (const tagId of uniqueTagIds) {
          tx.insert(taskTags).values({ taskId, tagId }).run();
        }
        tx.update(tasks)
          .set({ updatedAt: nowMs, syncState: 'dirty' })
          .where(eq(tasks.id, taskId))
          .run();
      });

      return this.getTagsForTask(taskId);
    },
  };
}
