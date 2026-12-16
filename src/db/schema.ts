import {
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  type AnySQLiteColumn,
} from 'drizzle-orm/sqlite-core';

export const SYNC_STATES = ['synced', 'dirty'] as const;
export type SyncState = (typeof SYNC_STATES)[number];

export const TASK_STATUSES = ['todo', 'done'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const REMINDER_TYPES = ['time', 'location'] as const;
export type ReminderType = (typeof REMINDER_TYPES)[number];

export const ATTACHMENT_TYPES = ['image', 'file', 'audio'] as const;
export type AttachmentType = (typeof ATTACHMENT_TYPES)[number];

export const FOCUS_TYPES = ['focus', 'break'] as const;
export type FocusType = (typeof FOCUS_TYPES)[number];

export const ALARM_LOG_STATUSES = ['ringing', 'snoozed', 'awake', 'missed'] as const;
export type AlarmLogStatus = (typeof ALARM_LOG_STATUSES)[number];

export const projects = sqliteTable('projects', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  color: text('color').notNull(),
  icon: text('icon').notNull(),
  sortOrder: real('sort_order').notNull().default(0),
  isArchived: integer('is_archived', { mode: 'boolean' }).notNull().default(false),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
  deletedAt: integer('deleted_at'),
  syncState: text('sync_state').$type<SyncState>().notNull().default('dirty'),
});

export const locations = sqliteTable('locations', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  lat: real('lat').notNull(),
  lng: real('lng').notNull(),
  radiusM: integer('radius_m').notNull().default(150),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
  deletedAt: integer('deleted_at'),
  syncState: text('sync_state').$type<SyncState>().notNull().default('dirty'),
});

export const tasks = sqliteTable(
  'tasks',
  {
    id: text('id').primaryKey(),
    title: text('title').notNull(),
    notes: text('notes'),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'restrict' }),
    dueAt: integer('due_at'),
    hasTime: integer('has_time', { mode: 'boolean' }).notNull().default(false),
    priority: integer('priority').notNull().default(0),
    status: text('status').$type<TaskStatus>().notNull().default('todo'),
    completedAt: integer('completed_at'),
    isPinned: integer('is_pinned', { mode: 'boolean' }).notNull().default(false),
    parentId: text('parent_id').references((): AnySQLiteColumn => tasks.id, {
      onDelete: 'set null',
    }),
    sortOrder: real('sort_order').notNull().default(0),
    repeatRule: text('repeat_rule'),
    repeatEndAt: integer('repeat_end_at'),
    reminderOffsetMin: integer('reminder_offset_min'),
    locationId: text('location_id').references(() => locations.id, {
      onDelete: 'set null',
    }),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
    deletedAt: integer('deleted_at'),
    syncState: text('sync_state').$type<SyncState>().notNull().default('dirty'),
  },
  (table) => [
    index('idx_tasks_due_status_deleted').on(table.dueAt, table.status, table.deletedAt),
    index('idx_tasks_project').on(table.projectId),
    index('idx_tasks_parent').on(table.parentId),
  ]
);

export const tags = sqliteTable('tags', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  color: text('color').notNull(),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
  deletedAt: integer('deleted_at'),
  syncState: text('sync_state').$type<SyncState>().notNull().default('dirty'),
});

export const taskTags = sqliteTable(
  'task_tags',
  {
    taskId: text('task_id')
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    tagId: text('tag_id')
      .notNull()
      .references(() => tags.id, { onDelete: 'cascade' }),
  },
  (table) => [primaryKey({ columns: [table.taskId, table.tagId] })]
);

export const checklistItems = sqliteTable(
  'checklist_items',
  {
    id: text('id').primaryKey(),
    taskId: text('task_id')
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    text: text('text').notNull(),
    isDone: integer('is_done', { mode: 'boolean' }).notNull().default(false),
    sortOrder: real('sort_order').notNull().default(0),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
    deletedAt: integer('deleted_at'),
    syncState: text('sync_state').$type<SyncState>().notNull().default('dirty'),
  },
  (table) => [index('idx_checklist_task').on(table.taskId)]
);

export const reminders = sqliteTable(
  'reminders',
  {
    id: text('id').primaryKey(),
    taskId: text('task_id')
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    triggerAt: integer('trigger_at').notNull(),
    notificationId: text('notification_id'),
    type: text('type').$type<ReminderType>().notNull().default('time'),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
    deletedAt: integer('deleted_at'),
    syncState: text('sync_state').$type<SyncState>().notNull().default('dirty'),
  },
  (table) => [index('idx_reminders_task').on(table.taskId)]
);

export const habits = sqliteTable('habits', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  color: text('color').notNull(),
  frequency: text('frequency').notNull(),
  targetPerPeriod: integer('target_per_period').notNull().default(1),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
  deletedAt: integer('deleted_at'),
  syncState: text('sync_state').$type<SyncState>().notNull().default('dirty'),
});

export const habitLogs = sqliteTable(
  'habit_logs',
  {
    id: text('id').primaryKey(),
    habitId: text('habit_id')
      .notNull()
      .references(() => habits.id, { onDelete: 'cascade' }),
    date: text('date').notNull(),
    count: integer('count').notNull().default(1),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
    deletedAt: integer('deleted_at'),
    syncState: text('sync_state').$type<SyncState>().notNull().default('dirty'),
  },
  (table) => [index('idx_habit_logs_habit_date').on(table.habitId, table.date)]
);

export const attachments = sqliteTable(
  'attachments',
  {
    id: text('id').primaryKey(),
    taskId: text('task_id')
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    type: text('type').$type<AttachmentType>().notNull(),
    localUri: text('local_uri').notNull(),
    name: text('name').notNull(),
    size: integer('size').notNull(),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
    deletedAt: integer('deleted_at'),
    syncState: text('sync_state').$type<SyncState>().notNull().default('dirty'),
  },
  (table) => [index('idx_attachments_task').on(table.taskId)]
);

export const focusSessions = sqliteTable(
  'focus_sessions',
  {
    id: text('id').primaryKey(),
    taskId: text('task_id').references(() => tasks.id, { onDelete: 'set null' }),
    startedAt: integer('started_at').notNull(),
    endedAt: integer('ended_at'),
    plannedMin: integer('planned_min').notNull(),
    type: text('type').$type<FocusType>().notNull().default('focus'),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
    deletedAt: integer('deleted_at'),
    syncState: text('sync_state').$type<SyncState>().notNull().default('dirty'),
  },
  (table) => [index('idx_focus_task').on(table.taskId)]
);

export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: integer('updated_at').notNull(),
});

export const alarms = sqliteTable('alarms', {
  id: text('id').primaryKey(),
  label: text('label').notNull().default('Alarm'),
  hour: integer('hour').notNull(),
  minute: integer('minute').notNull(),
  repeatDaysJson: text('repeat_days_json').notNull().default('[]'),
  enabled: integer('enabled', { mode: 'boolean' }).notNull().default(true),
  snoozeMinutes: integer('snooze_minutes').notNull().default(5),
  maxSnoozes: integer('max_snoozes').notNull().default(3),
  vibrate: integer('vibrate', { mode: 'boolean' }).notNull().default(true),
  soundKey: text('sound_key').notNull().default('default'),
  nextTriggerAt: integer('next_trigger_at'),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
});

export const alarmLogs = sqliteTable(
  'alarm_logs',
  {
    id: text('id').primaryKey(),
    alarmId: text('alarm_id').references(() => alarms.id, { onDelete: 'set null' }),
    alarmLabel: text('alarm_label').notNull(),
    dateKey: text('date_key').notNull(),
    scheduledAt: integer('scheduled_at').notNull(),
    firstFiredAt: integer('first_fired_at'),
    snoozeCount: integer('snooze_count').notNull().default(0),
    snoozeTimestampsJson: text('snooze_timestamps_json').notNull().default('[]'),
    dismissedAt: integer('dismissed_at'),
    wakeDelayMinutes: integer('wake_delay_minutes'),
    status: text('status').$type<AlarmLogStatus>().notNull(),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    index('idx_alarm_logs_date_key').on(table.dateKey),
    index('idx_alarm_logs_alarm_scheduled').on(table.alarmId, table.scheduledAt),
  ]
);
