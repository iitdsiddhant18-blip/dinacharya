import { and, asc, eq, isNull } from 'drizzle-orm';
import { projects, tasks } from '@/db/schema';
import { DEFAULT_INBOX_PROJECT_ID } from '@/db/seed';
import type { DinacharyaDb, ProjectRecord } from '@/db/types';
import { generateId } from '@/utils/id';
import { MAX_PROJECT_NAME_LENGTH } from '@/utils/organization';

export interface CreateProjectInput {
  id?: string;
  name: string;
  color: string;
  icon: string;
  sortOrder?: number;
}

export interface UpdateProjectInput {
  name?: string;
  color?: string;
  icon?: string;
  sortOrder?: number;
}

function validateProjectName(rawName: string): string {
  const trimmed = rawName.trim();
  if (!trimmed) {
    throw new Error('Project name is required');
  }
  if (trimmed.length > MAX_PROJECT_NAME_LENGTH) {
    throw new Error(`Project name cannot exceed ${MAX_PROJECT_NAME_LENGTH} characters`);
  }
  return trimmed;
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

    listArchived(): ProjectRecord[] {
      return db
        .select()
        .from(projects)
        .where(and(isNull(projects.deletedAt), eq(projects.isArchived, true)))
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
      const trimmed = validateProjectName(input.name);
      const id = input.id ?? generateId();
      const record: ProjectRecord = {
        id,
        name: trimmed,
        color: input.color,
        icon: input.icon,
        sortOrder: input.sortOrder ?? nowMs,
        isArchived: false,
        createdAt: nowMs,
        updatedAt: nowMs,
        deletedAt: null,
        syncState: 'dirty',
      };

      db.insert(projects).values(record).run();
      return record;
    },

    update(
      id: string,
      patch: UpdateProjectInput,
      nowMs: number = Date.now()
    ): ProjectRecord {
      const existing = this.getById(id);
      if (!existing) {
        throw new Error(`Project not found: ${id}`);
      }

      const nextName =
        patch.name !== undefined ? validateProjectName(patch.name) : existing.name;

      const updatedFields = {
        name: nextName,
        color: patch.color !== undefined ? patch.color : existing.color,
        icon: patch.icon !== undefined ? patch.icon : existing.icon,
        sortOrder: patch.sortOrder !== undefined ? patch.sortOrder : existing.sortOrder,
        updatedAt: nowMs,
        syncState: 'dirty' as const,
      };

      db.update(projects).set(updatedFields).where(eq(projects.id, id)).run();
      return {
        ...existing,
        ...updatedFields,
      };
    },

    archive(id: string, nowMs: number = Date.now()): ProjectRecord {
      if (id === DEFAULT_INBOX_PROJECT_ID) {
        throw new Error('Cannot archive the default Inbox project');
      }
      const existing = this.getById(id);
      if (!existing) {
        throw new Error(`Project not found: ${id}`);
      }

      db.update(projects)
        .set({
          isArchived: true,
          updatedAt: nowMs,
          syncState: 'dirty',
        })
        .where(eq(projects.id, id))
        .run();

      return {
        ...existing,
        isArchived: true,
        updatedAt: nowMs,
        syncState: 'dirty',
      };
    },

    unarchive(id: string, nowMs: number = Date.now()): ProjectRecord {
      const existing = this.getById(id);
      if (!existing) {
        throw new Error(`Project not found: ${id}`);
      }

      db.update(projects)
        .set({
          isArchived: false,
          updatedAt: nowMs,
          syncState: 'dirty',
        })
        .where(eq(projects.id, id))
        .run();

      return {
        ...existing,
        isArchived: false,
        updatedAt: nowMs,
        syncState: 'dirty',
      };
    },

    softDelete(id: string, nowMs: number = Date.now()): void {
      if (id === DEFAULT_INBOX_PROJECT_ID) {
        throw new Error('Cannot delete the default Inbox project');
      }
      const existing = this.getById(id);
      if (!existing) {
        throw new Error(`Project not found: ${id}`);
      }

      db.transaction((tx) => {
        // Safely reassign any non-deleted tasks to Inbox so no task is orphaned
        tx.update(tasks)
          .set({
            projectId: DEFAULT_INBOX_PROJECT_ID,
            updatedAt: nowMs,
            syncState: 'dirty',
          })
          .where(and(eq(tasks.projectId, id), isNull(tasks.deletedAt)))
          .run();

        tx.update(projects)
          .set({
            deletedAt: nowMs,
            updatedAt: nowMs,
            syncState: 'dirty',
          })
          .where(and(eq(projects.id, id), isNull(projects.deletedAt)))
          .run();
      });
    },
  };
}
