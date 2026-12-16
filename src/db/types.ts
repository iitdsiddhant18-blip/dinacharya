import type { BaseSQLiteDatabase } from 'drizzle-orm/sqlite-core';
import type * as schema from './schema';

export type DinacharyaSchema = typeof schema;
export type DinacharyaDb = BaseSQLiteDatabase<'sync', unknown, DinacharyaSchema>;

export type ProjectRecord = typeof schema.projects.$inferSelect;
export type TaskRecord = typeof schema.tasks.$inferSelect;
export type TagRecord = typeof schema.tags.$inferSelect;
export type TaskTagRecord = typeof schema.taskTags.$inferSelect;
export type ChecklistItemRecord = typeof schema.checklistItems.$inferSelect;
export type ReminderRecord = typeof schema.reminders.$inferSelect;
export type HabitRecord = typeof schema.habits.$inferSelect;
export type HabitLogRecord = typeof schema.habitLogs.$inferSelect;
export type FocusSessionRecord = typeof schema.focusSessions.$inferSelect;
export type LocationRecord = typeof schema.locations.$inferSelect;
export type AttachmentRecord = typeof schema.attachments.$inferSelect;
export type Alarm = typeof schema.alarms.$inferSelect;
export type NewAlarm = typeof schema.alarms.$inferInsert;
export type AlarmLog = typeof schema.alarmLogs.$inferSelect;
export type NewAlarmLog = typeof schema.alarmLogs.$inferInsert;
