import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { useMemo } from 'react';
import type { AttachmentRecord } from '@/db/types';
import { taskQueries } from '@/repositories';

export function useTaskAttachments(
  taskId: string | undefined
): AttachmentRecord[] {
  const safeTaskId = taskId ?? '';
  const { data: rows = [] } = useLiveQuery(
    taskQueries.attachmentsByTask(safeTaskId),
    [safeTaskId]
  );

  return useMemo(() => {
    if (!safeTaskId) return [];
    return rows;
  }, [safeTaskId, rows]);
}

export function useAttachmentCountsMap(): Map<string, number> {
  const { data: rows = [] } = useLiveQuery(taskQueries.allActiveAttachments());

  return useMemo(() => {
    const counts = new Map<string, number>();
    for (const row of rows) {
      counts.set(row.taskId, (counts.get(row.taskId) ?? 0) + 1);
    }
    return counts;
  }, [rows]);
}
