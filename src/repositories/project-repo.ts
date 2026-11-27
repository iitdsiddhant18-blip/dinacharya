import { and, asc, eq, isNull } from 'drizzle-orm';
import { projects } from '@/db/schema';
import { DEFAULT_INBOX_PROJECT_ID } from '@/db/seed';
import type { DinacharyaDb, ProjectRecord } from '@/db/types';
import { generateId } from '@/utils/id';

export interface CreateProjectInput {
  id?: string;
  name: string;
  color: string;
  icon: string;
  sortOrder?: number;
}

export function createProjectRepo(db: DinacharyaDb) {
  return {
    listActive(): ProjectRecord[] {
      return db
        .select()
        .from(projects)
        .where(and(isNull(projects.deletedAt), eq(projects.isArchived, false)))
        .orderBy(asc(projects.sortOrder), asc(projects.createdAt))
        .all();
    },

    getById(id: string): ProjectRecord | undefined {
      return db
        .select()
        .from(projects)
        .where(and(eq(projects.id, id), isNull(projects.deletedAt)))
        .get();
    },

    create(input: CreateProjectInput, nowMs: number = Date.now()): ProjectRecord {
      const trimmed = input.name.trim();
      if (!trimmed) {
        throw new Error('Project name is required');
      }

      const id = input.id ?? generateId();
      const record = {
        id,
        name: trimmed,
        color: input.color,
        icon: input.icon,
        sortOrder: input.sortOrder ?? nowMs,
        isArchived: false,
        createdAt: nowMs,
        updatedAt: nowMs,
        deletedAt: null,
        syncState: 'dirty' as const,
      };

      db.insert(projects).values(record).run();
      return record;
    },

    softDelete(id: string, nowMs: number = Date.now()): void {
      if (id === DEFAULT_INBOX_PROJECT_ID) {
        throw new Error('Cannot delete the default Inbox project');
      }
      db.update(projects)
        .set({
          deletedAt: nowMs,
          updatedAt: nowMs,
          syncState: 'dirty',
        })
        .where(and(eq(projects.id, id), isNull(projects.deletedAt)))
        .run();
    },
  };
}
