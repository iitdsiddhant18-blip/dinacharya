import type { TaskRecord } from '@/db/types';

export interface SplitPinnedResult {
  pinned: TaskRecord[];
  unpinned: TaskRecord[];
}

export function filterTopLevelTasks(items: readonly TaskRecord[]): TaskRecord[] {
  return items.filter((t) => t.parentId === null);
}

export function splitPinnedTasks(items: readonly TaskRecord[]): SplitPinnedResult {
  const pinned: TaskRecord[] = [];
  const unpinned: TaskRecord[] = [];
  for (const item of items) {
    if (item.isPinned) {
      pinned.push(item);
    } else {
      unpinned.push(item);
    }
  }
  return { pinned, unpinned };
}

/**
 * Returns true ONLY when a parent task is still open ('todo'), has at least 1 subtask,
 * and every subtask is now completed ('done').
 */
export function shouldPromptParentCompletion(
  parentStatus: TaskRecord['status'],
  doneSubtasks: number,
  totalSubtasks: number
): boolean {
  if (parentStatus !== 'todo') return false;
  if (totalSubtasks <= 0) return false;
  return doneSubtasks === totalSubtasks;
}
