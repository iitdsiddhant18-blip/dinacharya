import { format, isToday, isTomorrow, isYesterday } from 'date-fns';
import { z } from 'zod';
import { MAX_TASK_TITLE_LENGTH } from '@/repositories/task-repo';
import { themeTokens } from '@/theme/tokens';

export const MAX_TASK_NOTES_LENGTH = 2000;

export const PRIORITY_OPTIONS = [
  { value: 0, label: 'None', color: themeTokens.colors.textSecondary },
  { value: 1, label: 'Low', color: themeTokens.colors.accentSoftMint },
  { value: 2, label: 'Medium', color: themeTokens.colors.accentAmber },
  { value: 3, label: 'High', color: themeTokens.colors.accentCoral },
] as const;

export function getPriorityMeta(priority: number) {
  return PRIORITY_OPTIONS.find((opt) => opt.value === priority) ?? PRIORITY_OPTIONS[0];
}

export const taskFormSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, 'Task title is required')
      .max(MAX_TASK_TITLE_LENGTH, `Title cannot exceed ${MAX_TASK_TITLE_LENGTH} characters`),
    notes: z
      .string()
      .max(MAX_TASK_NOTES_LENGTH, `Notes cannot exceed ${MAX_TASK_NOTES_LENGTH} characters`),
    priority: z
      .number()
      .int('Priority must be an integer')
      .min(0, 'Priority must be between 0 and 3')
      .max(3, 'Priority must be between 0 and 3'),
    dueAt: z.number().int().nullable(),
    hasTime: z.boolean(),
    isPinned: z.boolean(),
  })
  .refine((data) => !(data.hasTime && data.dueAt === null), {
    message: 'A due date is required when a time is set',
    path: ['hasTime'],
  });

export type TaskFormValues = z.infer<typeof taskFormSchema>;

/**
 * Builds a deterministic local-zone timestamp:
 * - All-day (hasTime = false): local 23:59:59.999 of datePart so the task stays due
 *   for the entire day and transitions to overdue at 00:00 the next day.
 * - Timed (hasTime = true): exact local hour/minute of timePart (sec=0, ms=0).
 */
export function buildDueTimestamp(
  datePart: Date,
  timePart: Date | null,
  hasTime: boolean
): number {
  const result = new Date(
    datePart.getFullYear(),
    datePart.getMonth(),
    datePart.getDate(),
    23,
    59,
    59,
    999
  );

  if (hasTime) {
    const sourceTime = timePart ?? datePart;
    result.setHours(sourceTime.getHours(), sourceTime.getMinutes(), 0, 0);
  }

  return result.getTime();
}

export function formatTaskDueLabel(
  dueAt: number | null,
  hasTime: boolean,
  referenceMs: number = Date.now()
): { label: string; isOverdue: boolean } | null {
  if (dueAt === null) {
    return null;
  }

  const dueDate = new Date(dueAt);
  const isOverdue = dueAt < referenceMs;

  let dayText: string;
  if (isToday(dueDate)) {
    dayText = 'Today';
  } else if (isTomorrow(dueDate)) {
    dayText = 'Tomorrow';
  } else if (isYesterday(dueDate)) {
    dayText = 'Yesterday';
  } else {
    dayText = format(dueDate, 'EEE, dd MMM');
  }

  const label = hasTime ? `${dayText} · ${format(dueDate, 'h:mm a')}` : dayText;
  return { label, isOverdue };
}
