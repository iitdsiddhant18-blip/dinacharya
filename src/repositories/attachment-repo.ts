import { and, asc, eq, isNull } from 'drizzle-orm';
import {
  ATTACHMENT_TYPES,
  attachments,
  tasks,
  type AttachmentType,
} from '@/db/schema';
import type { AttachmentRecord, DinacharyaDb } from '@/db/types';
import { generateId } from '@/utils/id';

export const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024;
export const MAX_ATTACHMENT_NAME_LENGTH = 255;

export type AttachmentInputType = AttachmentType | 'document';

export interface CreateAttachmentInput {
  id?: string;
  taskId: string;
  type: AttachmentInputType;
  uri: string;
  fileName: string;
  mimeType?: string | null;
  sizeBytes?: number | null;
}

const VALID_MIME_REGEX =
  /^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+(?:\s*;.*)?$/i;

function normalizeAttachmentType(rawType: AttachmentInputType): AttachmentType {
  const mapped: string = rawType === 'document' ? 'file' : rawType;
  if (!(ATTACHMENT_TYPES as readonly string[]).includes(mapped)) {
    throw new Error(`Unsupported attachment type: ${String(rawType)}`);
  }
  return mapped as AttachmentType;
}

export function createAttachmentRepo(db: DinacharyaDb) {
  return {
    listByTask(taskId: string): AttachmentRecord[] {
      return db
        .select()
        .from(attachments)
        .where(
          and(eq(attachments.taskId, taskId), isNull(attachments.deletedAt))
        )
        .orderBy(asc(attachments.createdAt), asc(attachments.name))
        .all();
    },

    listAllActive(): AttachmentRecord[] {
      return db
        .select()
        .from(attachments)
        .where(isNull(attachments.deletedAt))
        .orderBy(asc(attachments.createdAt), asc(attachments.name))
        .all();
    },

    countByTask(taskId: string): number {
      return this.listByTask(taskId).length;
    },

    create(
      input: CreateAttachmentInput,
      nowMs: number = Date.now()
    ): AttachmentRecord {
      const normalizedType = normalizeAttachmentType(input.type);

      const activeTask = db
        .select({ id: tasks.id })
        .from(tasks)
        .where(and(eq(tasks.id, input.taskId), isNull(tasks.deletedAt)))
        .get();
      if (!activeTask) {
        throw new Error(`Task not found: ${input.taskId}`);
      }

      const localUri = input.uri.trim();
      if (!localUri) {
        throw new Error('Attachment URI cannot be empty');
      }

      const name = input.fileName.trim();
      if (!name) {
        throw new Error('Attachment fileName cannot be empty');
      }
      if (name.length > MAX_ATTACHMENT_NAME_LENGTH) {
        throw new Error(
          `Attachment fileName cannot exceed ${MAX_ATTACHMENT_NAME_LENGTH} characters`
        );
      }

      if (
        input.mimeType !== undefined &&
        input.mimeType !== null &&
        input.mimeType.trim().length > 0 &&
        !VALID_MIME_REGEX.test(input.mimeType.trim())
      ) {
        throw new Error(`Invalid attachment MIME type: ${input.mimeType}`);
      }

      let size = 0;
      if (input.sizeBytes !== undefined && input.sizeBytes !== null) {
        if (!Number.isFinite(input.sizeBytes) || input.sizeBytes <= 0) {
          throw new Error('Attachment sizeBytes must be greater than 0');
        }
        const rounded = Math.round(input.sizeBytes);
        if (rounded > MAX_ATTACHMENT_BYTES) {
          throw new Error('Attachment exceeds 25 MB maximum size limit');
        }
        size = rounded;
      }

      const record: AttachmentRecord = {
        id: input.id ?? generateId(),
        taskId: input.taskId,
        type: normalizedType,
        localUri,
        name,
        size,
        createdAt: nowMs,
        updatedAt: nowMs,
        deletedAt: null,
        syncState: 'dirty',
      };

      db.insert(attachments).values(record).run();
      return record;
    },

    softDelete(id: string, nowMs: number = Date.now()): AttachmentRecord {
      const existing = db
        .select()
        .from(attachments)
        .where(and(eq(attachments.id, id), isNull(attachments.deletedAt)))
        .get();

      if (!existing) {
        throw new Error(`Attachment not found: ${id}`);
      }

      db.update(attachments)
        .set({
          deletedAt: nowMs,
          updatedAt: nowMs,
          syncState: 'dirty',
        })
        .where(eq(attachments.id, id))
        .run();

      return {
        ...existing,
        deletedAt: nowMs,
        updatedAt: nowMs,
        syncState: 'dirty',
      };
    },
  };
}
