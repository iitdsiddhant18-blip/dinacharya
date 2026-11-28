import { z } from 'zod';

export const MAX_SMART_LIST_NAME_LENGTH = 48;

export const DATE_RANGE_FILTERS = [
  'any',
  'today',
  'overdue',
  'upcoming7',
  'upcoming30',
  'nodate',
] as const;
export type DateRangeFilter = (typeof DATE_RANGE_FILTERS)[number];

export const STATUS_FILTERS = ['todo', 'done', 'all'] as const;
export type StatusFilter = (typeof STATUS_FILTERS)[number];

export const taskSearchFilterSchema = z.object({
  query: z.string().default(''),
  projectId: z.string().nullable().default(null),
  tagIds: z.array(z.string()).default([]),
  priorities: z.array(z.number().int().min(0).max(3)).default([]),
  dateRange: z.enum(DATE_RANGE_FILTERS).default('any'),
  hasReminder: z.boolean().nullable().default(null),
  status: z.enum(STATUS_FILTERS).default('todo'),
});

export type TaskSearchFilter = z.infer<typeof taskSearchFilterSchema>;

export const DEFAULT_TASK_SEARCH_FILTER: TaskSearchFilter = {
  query: '',
  projectId: null,
  tagIds: [],
  priorities: [],
  dateRange: 'any',
  hasReminder: null,
  status: 'todo',
};

export const smartListSchema = z.object({
  id: z.string().min(1),
  name: z
    .string()
    .trim()
    .min(1, 'Smart list name is required')
    .max(
      MAX_SMART_LIST_NAME_LENGTH,
      `Smart list name cannot exceed ${MAX_SMART_LIST_NAME_LENGTH} characters`
    ),
  filter: taskSearchFilterSchema,
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
});

export type SmartListRecord = z.infer<typeof smartListSchema>;

export function normalizeSearchFilter(
  partial: Partial<TaskSearchFilter>
): TaskSearchFilter {
  return taskSearchFilterSchema.parse({
    ...DEFAULT_TASK_SEARCH_FILTER,
    ...partial,
  });
}

export function hasActiveFilterCriteria(filter: TaskSearchFilter): boolean {
  return (
    filter.query.trim().length > 0 ||
    filter.projectId !== null ||
    filter.tagIds.length > 0 ||
    filter.priorities.length > 0 ||
    filter.dateRange !== 'any' ||
    filter.hasReminder !== null ||
    filter.status !== 'todo'
  );
}
