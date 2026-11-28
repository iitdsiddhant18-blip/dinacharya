import { DEFAULT_TRASH_RETENTION_DAYS } from '@/repositories/task-repo';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Returns the whole number of days remaining before a soft-deleted item is purged.
 * Clamped to [0, retentionDays] so expired items never display negative days.
 */
export function getTrashDaysRemaining(
  deletedAt: number | null,
  nowMs: number = Date.now(),
  retentionDays: number = DEFAULT_TRASH_RETENTION_DAYS
): number {
  if (deletedAt === null || retentionDays < 1) {
    return 0;
  }
  const purgeAtMs = deletedAt + retentionDays * DAY_MS;
  const remainingMs = purgeAtMs - nowMs;
  if (remainingMs <= 0) {
    return 0;
  }
  return Math.min(retentionDays, Math.ceil(remainingMs / DAY_MS));
}
