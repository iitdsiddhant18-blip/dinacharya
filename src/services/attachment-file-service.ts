import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import type { AttachmentRecord } from '@/db/types';
import {
  attachmentRepo,
  type AttachmentInputType,
} from '@/repositories';
import { MAX_ATTACHMENT_BYTES } from '@/repositories/attachment-repo';
import { generateId } from '@/utils/id';

export interface PersistAttachmentParams {
  taskId: string;
  type: AttachmentInputType;
  sourceUri: string;
  fileName: string;
  mimeType?: string | null;
  sizeBytes?: number | null;
}

function extractSafeExtension(fileName: string, sourceUri: string): string {
  const fromName = /\.([a-zA-Z0-9]{1,8})$/.exec(fileName.trim())?.[1];
  if (fromName) return `.${fromName.toLowerCase()}`;
  const fromUri = /\.([a-zA-Z0-9]{1,8})(?:[?#]|$)/.exec(sourceUri.trim())?.[1];
  if (fromUri) return `.${fromUri.toLowerCase()}`;
  return '';
}

export async function persistTaskAttachment(
  params: PersistAttachmentParams
): Promise<AttachmentRecord> {
  const trimmedUri = params.sourceUri.trim();
  const trimmedName = params.fileName.trim();
  if (!trimmedUri || !trimmedName) {
    throw new Error('Attachment file URI and name are required');
  }

  if (params.sizeBytes !== undefined && params.sizeBytes !== null) {
    if (!Number.isFinite(params.sizeBytes) || params.sizeBytes <= 0) {
      throw new Error('Attachment size must be greater than 0 bytes');
    }
    if (params.sizeBytes > MAX_ATTACHMENT_BYTES) {
      throw new Error('Attachment exceeds the 25 MB limit');
    }
  }

  if (Platform.OS === 'web') {
    return attachmentRepo.create({
      taskId: params.taskId,
      type: params.type,
      uri: trimmedUri,
      fileName: trimmedName,
      mimeType: params.mimeType,
      sizeBytes: params.sizeBytes ?? 1,
    });
  }

  const srcFile = new File(trimmedUri);
  let inspectedSize: number | null = params.sizeBytes ?? null;
  try {
    const srcInfo = srcFile.info();
    if (inspectedSize === null && srcInfo.size && srcInfo.size > 0) {
      inspectedSize = srcInfo.size;
    }
  } catch {
    // Ignore pre-copy info lookup errors on content URIs
  }

  if (inspectedSize !== null && inspectedSize > MAX_ATTACHMENT_BYTES) {
    throw new Error('Attachment exceeds the 25 MB limit');
  }

  const dir = new Directory(Paths.document, 'attachments');
  if (!dir.exists) {
    dir.create({ intermediates: true, idempotent: true });
  }

  const ext = extractSafeExtension(trimmedName, trimmedUri);
  const destFile = new File(dir, `${generateId()}${ext}`);

  try {
    await srcFile.copy(destFile, { overwrite: true });
  } catch {
    const bytes = await srcFile.bytes();
    destFile.create({ intermediates: true, overwrite: true });
    await destFile.write(bytes);
  }

  let finalSize = inspectedSize ?? 1;
  try {
    const destInfo = destFile.info();
    if (destInfo.size && destInfo.size > 0) {
      finalSize = destInfo.size;
    }
  } catch {
    // Fallback to inspectedSize
  }

  if (finalSize > MAX_ATTACHMENT_BYTES) {
    try {
      if (destFile.exists) destFile.delete();
    } catch {
      // Ignore cleanup error
    }
    throw new Error('Attachment exceeds the 25 MB limit');
  }

  try {
    return attachmentRepo.create({
      taskId: params.taskId,
      type: params.type,
      uri: destFile.uri,
      fileName: trimmedName,
      mimeType: params.mimeType,
      sizeBytes: finalSize,
    });
  } catch (err) {
    try {
      if (destFile.exists) destFile.delete();
    } catch {
      // Ignore cleanup error
    }
    throw err;
  }
}

export function removeTaskAttachment(attachmentId: string): AttachmentRecord {
  const deleted = attachmentRepo.softDelete(attachmentId);
  if (Platform.OS !== 'web' && deleted.localUri) {
    try {
      const file = new File(deleted.localUri);
      if (file.exists) {
        file.delete();
      }
    } catch {
      // Ignore file removal failures after soft-delete
    }
  }
  return deleted;
}

export async function shareOrOpenAttachment(
  record: AttachmentRecord
): Promise<boolean> {
  if (Platform.OS === 'web') {
    return false;
  }
  const available = await Sharing.isAvailableAsync();
  if (!available) {
    return false;
  }
  await Sharing.shareAsync(record.localUri, {
    dialogTitle: record.name,
  });
  return true;
}
