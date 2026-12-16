import { format } from 'date-fns';
import { isNotNull } from 'drizzle-orm';
import { z } from 'zod';
import { ensureTasksFts } from '@/db/fts';
import {
  ALARM_LOG_STATUSES,
  alarmLogs,
  alarms,
  ATTACHMENT_TYPES,
  attachments,
  checklistItems,
  FOCUS_TYPES,
  focusSessions,
  habitLogs,
  habits,
  locations,
  projects,
  REMINDER_TYPES,
  reminders,
  settings,
  SYNC_STATES,
  tags,
  TASK_STATUSES,
  tasks,
  taskTags,
} from '@/db/schema';
import { DEFAULT_INBOX_PROJECT_ID, seedDefaults } from '@/db/seed';
import type {
  DinacharyaDb,
  ProjectRecord,
  TagRecord,
  TaskRecord,
  TaskTagRecord,
} from '@/db/types';
import { toLocalDateKey } from '@/services/habit-service';

export const BACKUP_SCHEMA_VERSION = 1;

const projectRowSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  color: z.string().min(1),
  icon: z.string().min(1),
  sortOrder: z.number(),
  isArchived: z.boolean(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
  deletedAt: z.number().int().nullable(),
  syncState: z.enum(SYNC_STATES),
});

const locationRowSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  lat: z.number(),
  lng: z.number(),
  radiusM: z.number().int(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
  deletedAt: z.number().int().nullable(),
  syncState: z.enum(SYNC_STATES),
});

const taskRowSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  notes: z.string().nullable(),
  projectId: z.string().min(1),
  dueAt: z.number().int().nullable(),
  hasTime: z.boolean(),
  priority: z.number().int().min(0).max(3),
  status: z.enum(TASK_STATUSES),
  completedAt: z.number().int().nullable(),
  isPinned: z.boolean(),
  parentId: z.string().nullable(),
  sortOrder: z.number(),
  repeatRule: z.string().nullable(),
  repeatEndAt: z.number().int().nullable(),
  reminderOffsetMin: z.number().int().nullable(),
  locationId: z.string().nullable(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
  deletedAt: z.number().int().nullable(),
  syncState: z.enum(SYNC_STATES),
});

const tagRowSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  color: z.string().min(1),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
  deletedAt: z.number().int().nullable(),
  syncState: z.enum(SYNC_STATES),
});

const taskTagRowSchema = z.object({
  taskId: z.string().min(1),
  tagId: z.string().min(1),
});

const checklistItemRowSchema = z.object({
  id: z.string().min(1),
  taskId: z.string().min(1),
  text: z.string().min(1),
  isDone: z.boolean(),
  sortOrder: z.number(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
  deletedAt: z.number().int().nullable(),
  syncState: z.enum(SYNC_STATES),
});

const reminderRowSchema = z.object({
  id: z.string().min(1),
  taskId: z.string().min(1),
  triggerAt: z.number().int(),
  notificationId: z.string().nullable(),
  type: z.enum(REMINDER_TYPES),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
  deletedAt: z.number().int().nullable(),
  syncState: z.enum(SYNC_STATES),
});

const habitRowSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  color: z.string().min(1),
  frequency: z.string().min(1),
  targetPerPeriod: z.number().int(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
  deletedAt: z.number().int().nullable(),
  syncState: z.enum(SYNC_STATES),
});

const habitLogRowSchema = z.object({
  id: z.string().min(1),
  habitId: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid habit log date format'),
  count: z.number().int(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
  deletedAt: z.number().int().nullable(),
  syncState: z.enum(SYNC_STATES),
});

const attachmentRowSchema = z.object({
  id: z.string().min(1),
  taskId: z.string().min(1),
  type: z.enum(ATTACHMENT_TYPES),
  localUri: z.string().min(1),
  name: z.string().min(1),
  size: z.number().int().min(0),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
  deletedAt: z.number().int().nullable(),
  syncState: z.enum(SYNC_STATES),
});

const focusSessionRowSchema = z.object({
  id: z.string().min(1),
  taskId: z.string().nullable(),
  startedAt: z.number().int(),
  endedAt: z.number().int().nullable(),
  plannedMin: z.number().int(),
  type: z.enum(FOCUS_TYPES),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
  deletedAt: z.number().int().nullable(),
  syncState: z.enum(SYNC_STATES),
});

const settingRowSchema = z.object({
  key: z.string().min(1),
  value: z.string(),
  updatedAt: z.number().int(),
});

const alarmRowSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  hour: z.number().int().min(0).max(23),
  minute: z.number().int().min(0).max(59),
  repeatDaysJson: z.string(),
  enabled: z.boolean(),
  snoozeMinutes: z.number().int().min(1).max(30),
  maxSnoozes: z.number().int().min(0).max(10),
  vibrate: z.boolean(),
  soundKey: z.string().min(1),
  nextTriggerAt: z.number().int().nullable(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
});

const alarmLogRowSchema = z.object({
  id: z.string().min(1),
  alarmId: z.string().nullable(),
  alarmLabel: z.string().min(1),
  dateKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid alarm log date format'),
  scheduledAt: z.number().int(),
  firstFiredAt: z.number().int().nullable(),
  snoozeCount: z.number().int().min(0),
  snoozeTimestampsJson: z.string(),
  dismissedAt: z.number().int().nullable(),
  wakeDelayMinutes: z.number().int().nullable(),
  status: z.enum(ALARM_LOG_STATUSES),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
});

const backupCountsSchema = z.object({
  projects: z.number().int().min(0),
  locations: z.number().int().min(0).optional().default(0),
  tags: z.number().int().min(0),
  tasks: z.number().int().min(0),
  taskTags: z.number().int().min(0),
  checklistItems: z.number().int().min(0),
  reminders: z.number().int().min(0),
  habits: z.number().int().min(0),
  habitLogs: z.number().int().min(0),
  attachments: z.number().int().min(0).optional().default(0),
  focusSessions: z.number().int().min(0),
  settings: z.number().int().min(0),
  alarms: z.number().int().min(0).optional().default(0),
  alarmLogs: z.number().int().min(0).optional().default(0),
});

const backupEnvelopeSchema = z.object({
  schemaVersion: z.literal(BACKUP_SCHEMA_VERSION),
  appVersion: z.string().min(1),
  exportedAt: z.number().int(),
  counts: backupCountsSchema.optional(),
  data: z.object({
    projects: z.array(projectRowSchema),
    locations: z.array(locationRowSchema).default([]),
    tags: z.array(tagRowSchema),
    tasks: z.array(taskRowSchema),
    taskTags: z.array(taskTagRowSchema),
    checklistItems: z.array(checklistItemRowSchema),
    reminders: z.array(reminderRowSchema),
    habits: z.array(habitRowSchema),
    habitLogs: z.array(habitLogRowSchema),
    attachments: z.array(attachmentRowSchema).default([]),
    focusSessions: z.array(focusSessionRowSchema),
    settings: z.array(settingRowSchema),
    alarms: z.array(alarmRowSchema).default([]),
    alarmLogs: z.array(alarmLogRowSchema).default([]),
  }),
});

export type DinacharyaBackupV1 = z.infer<typeof backupEnvelopeSchema>;

export type BackupCounts = {
  projects: number;
  locations: number;
  tags: number;
  tasks: number;
  taskTags: number;
  checklistItems: number;
  reminders: number;
  habits: number;
  habitLogs: number;
  attachments: number;
  focusSessions: number;
  settings: number;
  alarms: number;
  alarmLogs: number;
};

export type BackupValidationResult =
  | { valid: false; errors: string[] }
  | { valid: true; summary: BackupCounts; payload: DinacharyaBackupV1 };

export interface BackupRestoreSummary {
  restoredAt: number;
  counts: BackupCounts;
  ftsRebuilt: boolean;
}

function buildCounts(data: DinacharyaBackupV1['data']): BackupCounts {
  return {
    projects: data.projects.length,
    locations: data.locations.length,
    tags: data.tags.length,
    tasks: data.tasks.length,
    taskTags: data.taskTags.length,
    checklistItems: data.checklistItems.length,
    reminders: data.reminders.length,
    habits: data.habits.length,
    habitLogs: data.habitLogs.length,
    attachments: data.attachments.length,
    focusSessions: data.focusSessions.length,
    settings: data.settings.length,
    alarms: data.alarms.length,
    alarmLogs: data.alarmLogs.length,
  };
}

function collectUniqueIds(
  rows: readonly { id: string }[],
  label: string,
  errors: string[]
): Set<string> {
  const ids = new Set<string>();
  for (const row of rows) {
    if (ids.has(row.id)) {
      errors.push(`Duplicate ${label} id: "${row.id}"`);
    }
    ids.add(row.id);
  }
  return ids;
}

export function exportWorkspaceJson(
  db: DinacharyaDb,
  appVersion: string,
  nowMs: number = Date.now()
): string {
  const data: DinacharyaBackupV1['data'] = {
    projects: db.select().from(projects).all(),
    locations: db.select().from(locations).all(),
    tags: db.select().from(tags).all(),
    tasks: db.select().from(tasks).all(),
    taskTags: db.select().from(taskTags).all(),
    checklistItems: db.select().from(checklistItems).all(),
    reminders: db.select().from(reminders).all(),
    habits: db.select().from(habits).all(),
    habitLogs: db.select().from(habitLogs).all(),
    attachments: db.select().from(attachments).all(),
    focusSessions: db.select().from(focusSessions).all(),
    settings: db.select().from(settings).all(),
    alarms: db.select().from(alarms).all(),
    alarmLogs: db.select().from(alarmLogs).all(),
  };

  const envelope: DinacharyaBackupV1 = {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    appVersion: appVersion.trim() || '1.0.0',
    exportedAt: nowMs,
    counts: buildCounts(data),
    data,
  };

  return JSON.stringify(envelope, null, 2);
}

export function validateBackupPayload(rawJson: string): BackupValidationResult {
  let parsedRaw: unknown;
  try {
    parsedRaw = JSON.parse(rawJson);
  } catch {
    return { valid: false, errors: ['Malformed JSON backup payload'] };
  }

  if (typeof parsedRaw !== 'object' || parsedRaw === null || Array.isArray(parsedRaw)) {
    return { valid: false, errors: ['Backup payload must be a JSON object'] };
  }

  const rawVersion = (parsedRaw as { schemaVersion?: unknown }).schemaVersion;
  if (rawVersion !== BACKUP_SCHEMA_VERSION) {
    return {
      valid: false,
      errors: [`Unsupported backup schemaVersion: ${String(rawVersion)}`],
    };
  }

  const schemaResult = backupEnvelopeSchema.safeParse(parsedRaw);
  if (!schemaResult.success) {
    const errors = schemaResult.error.issues.map((issue) => {
      const loc = issue.path.length > 0 ? `${issue.path.join('.')}: ` : '';
      return `${loc}${issue.message}`;
    });
    return { valid: false, errors };
  }

  const payload = schemaResult.data;
  const { data } = payload;
  const errors: string[] = [];

  const projectIds = collectUniqueIds(data.projects, 'project', errors);
  const locationIds = collectUniqueIds(data.locations, 'location', errors);
  const tagIds = collectUniqueIds(data.tags, 'tag', errors);
  collectUniqueIds(data.tasks, 'task', errors);
  collectUniqueIds(data.checklistItems, 'checklistItem', errors);
  collectUniqueIds(data.reminders, 'reminder', errors);
  const habitIds = collectUniqueIds(data.habits, 'habit', errors);
  collectUniqueIds(data.habitLogs, 'habitLog', errors);
  collectUniqueIds(data.attachments, 'attachment', errors);
  collectUniqueIds(data.focusSessions, 'focusSession', errors);
  const alarmIds = collectUniqueIds(data.alarms, 'alarm', errors);
  collectUniqueIds(data.alarmLogs, 'alarmLog', errors);

  const settingKeys = new Set<string>();
  for (const s of data.settings) {
    if (settingKeys.has(s.key)) {
      errors.push(`Duplicate settings key: "${s.key}"`);
    }
    settingKeys.add(s.key);
  }

  const inboxProject = data.projects.find((p) => p.id === DEFAULT_INBOX_PROJECT_ID);
  if (!inboxProject || inboxProject.deletedAt !== null) {
    errors.push(`Required default "${DEFAULT_INBOX_PROJECT_ID}" project is missing`);
  }

  const taskById = new Map(data.tasks.map((t) => [t.id, t]));
  for (const task of data.tasks) {
    if (!projectIds.has(task.projectId)) {
      errors.push(
        `Task "${task.id}" references missing projectId "${task.projectId}"`
      );
    }
    if (task.locationId !== null && !locationIds.has(task.locationId)) {
      errors.push(
        `Task "${task.id}" references missing locationId "${task.locationId}"`
      );
    }
    if (task.parentId !== null) {
      if (task.parentId === task.id) {
        errors.push(`Task "${task.id}" cannot be its own parent`);
      } else {
        const parent = taskById.get(task.parentId);
        if (!parent) {
          errors.push(
            `Task "${task.id}" references missing parentId "${task.parentId}"`
          );
        } else if (parent.parentId !== null) {
          errors.push(
            `Task "${task.id}" exceeds the 2-level subtask nesting limit`
          );
        }
      }
    }
  }

  const seenTaskTags = new Set<string>();
  for (const link of data.taskTags) {
    const pairKey = `${link.taskId}::${link.tagId}`;
    if (seenTaskTags.has(pairKey)) {
      errors.push(`Duplicate taskTag link: ${pairKey}`);
    }
    seenTaskTags.add(pairKey);
    if (!taskById.has(link.taskId)) {
      errors.push(`taskTag references missing taskId "${link.taskId}"`);
    }
    if (!tagIds.has(link.tagId)) {
      errors.push(`taskTag references missing tagId "${link.tagId}"`);
    }
  }

  for (const item of data.checklistItems) {
    if (!taskById.has(item.taskId)) {
      errors.push(`checklistItem "${item.id}" references missing taskId "${item.taskId}"`);
    }
  }

  for (const reminder of data.reminders) {
    if (!taskById.has(reminder.taskId)) {
      errors.push(`reminder "${reminder.id}" references missing taskId "${reminder.taskId}"`);
    }
  }

  for (const log of data.habitLogs) {
    if (!habitIds.has(log.habitId)) {
      errors.push(`habitLog "${log.id}" references missing habitId "${log.habitId}"`);
    }
  }

  for (const att of data.attachments) {
    if (!taskById.has(att.taskId)) {
      errors.push(`attachment "${att.id}" references missing taskId "${att.taskId}"`);
    }
  }

  for (const session of data.focusSessions) {
    if (session.taskId !== null && !taskById.has(session.taskId)) {
      errors.push(
        `focusSession "${session.id}" references missing taskId "${session.taskId}"`
      );
    }
  }

  for (const log of data.alarmLogs) {
    if (log.alarmId !== null && !alarmIds.has(log.alarmId)) {
      errors.push(
        `alarmLog "${log.id}" references missing alarmId "${log.alarmId}"`
      );
    }
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    summary: buildCounts(data),
    payload,
  };
}

function insertRowsChunked<T extends Record<string, unknown>>(
  insertFn: (chunk: T[]) => void,
  rows: readonly T[],
  chunkSize: number = 40
): void {
  for (let i = 0; i < rows.length; i += chunkSize) {
    insertFn(rows.slice(i, i + chunkSize) as T[]);
  }
}

export function restoreWorkspaceJson(
  db: DinacharyaDb,
  rawJson: string,
  nowMs: number = Date.now()
): BackupRestoreSummary {
  const validation = validateBackupPayload(rawJson);
  if (!validation.valid) {
    throw new Error(`Invalid backup payload: ${validation.errors.join('; ')}`);
  }

  const { data } = validation.payload;
  const topLevelTasks = data.tasks.filter((t) => t.parentId === null);
  const subtaskRows = data.tasks.filter((t) => t.parentId !== null);

  db.transaction((tx) => {
    // 1. Delete children before parents to preserve PRAGMA foreign_keys = ON
    tx.delete(alarmLogs).run();
    tx.delete(alarms).run();
    tx.delete(settings).run();
    tx.delete(focusSessions).run();
    tx.delete(attachments).run();
    tx.delete(habitLogs).run();
    tx.delete(habits).run();
    tx.delete(reminders).run();
    tx.delete(checklistItems).run();
    tx.delete(taskTags).run();
    tx.delete(tasks).where(isNotNull(tasks.parentId)).run();
    tx.delete(tasks).run();
    tx.delete(tags).run();
    tx.delete(locations).run();
    tx.delete(projects).run();

    // 2. Re-insert parents before children
    insertRowsChunked((c) => tx.insert(projects).values(c).run(), data.projects);
    insertRowsChunked((c) => tx.insert(locations).values(c).run(), data.locations);
    insertRowsChunked((c) => tx.insert(tags).values(c).run(), data.tags);
    insertRowsChunked((c) => tx.insert(tasks).values(c).run(), topLevelTasks);
    insertRowsChunked((c) => tx.insert(tasks).values(c).run(), subtaskRows);
    insertRowsChunked((c) => tx.insert(taskTags).values(c).run(), data.taskTags);
    insertRowsChunked(
      (c) => tx.insert(checklistItems).values(c).run(),
      data.checklistItems
    );
    insertRowsChunked((c) => tx.insert(reminders).values(c).run(), data.reminders);
    insertRowsChunked((c) => tx.insert(habits).values(c).run(), data.habits);
    insertRowsChunked((c) => tx.insert(habitLogs).values(c).run(), data.habitLogs);
    insertRowsChunked(
      (c) => tx.insert(attachments).values(c).run(),
      data.attachments
    );
    insertRowsChunked(
      (c) => tx.insert(focusSessions).values(c).run(),
      data.focusSessions
    );
    insertRowsChunked((c) => tx.insert(alarms).values(c).run(), data.alarms);
    insertRowsChunked((c) => tx.insert(alarmLogs).values(c).run(), data.alarmLogs);
    insertRowsChunked((c) => tx.insert(settings).values(c).run(), data.settings);
  });

  seedDefaults(db, nowMs);
  const ftsResult = ensureTasksFts(db);

  return {
    restoredAt: nowMs,
    counts: validation.summary,
    ftsRebuilt: ftsResult.ftsEnabled,
  };
}

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function exportTasksToCsv(params: {
  tasks: readonly TaskRecord[];
  projects: readonly ProjectRecord[];
  tags: readonly TagRecord[];
  taskTags: readonly TaskTagRecord[];
  includeDeleted?: boolean;
}): string {
  const includeDeleted = params.includeDeleted ?? false;
  const projectMap = new Map(params.projects.map((p) => [p.id, p.name]));
  const tagMap = new Map(
    params.tags.filter((t) => t.deletedAt === null).map((t) => [t.id, t.name])
  );

  const tagsByTask = new Map<string, string[]>();
  for (const link of params.taskTags) {
    const tagName = tagMap.get(link.tagId);
    if (!tagName) continue;
    const list = tagsByTask.get(link.taskId) ?? [];
    list.push(tagName);
    tagsByTask.set(link.taskId, list);
  }

  const header = [
    'id',
    'title',
    'notes',
    'project',
    'status',
    'priority',
    'due_date',
    'has_time',
    'is_pinned',
    'repeat_rule',
    'tags',
    'created_at',
    'completed_at',
  ].join(',');

  const filtered = params.tasks.filter(
    (t) => includeDeleted || t.deletedAt === null
  );

  const lines = filtered.map((task) => {
    const dueDateStr =
      task.dueAt !== null
        ? task.hasTime
          ? format(new Date(task.dueAt), 'yyyy-MM-dd HH:mm')
          : toLocalDateKey(task.dueAt)
        : '';
    const taskTagList = tagsByTask.get(task.id) ?? [];

    const cells = [
      task.id,
      task.title,
      task.notes ?? '',
      projectMap.get(task.projectId) ?? task.projectId,
      task.status,
      String(task.priority),
      dueDateStr,
      task.hasTime ? 'true' : 'false',
      task.isPinned ? 'true' : 'false',
      task.repeatRule ?? '',
      taskTagList.join(', '),
      new Date(task.createdAt).toISOString(),
      task.completedAt !== null ? new Date(task.completedAt).toISOString() : '',
    ];

    return cells.map(escapeCsvCell).join(',');
  });

  return [header, ...lines].join('\n');
}
