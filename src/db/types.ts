import type { BaseSQLiteDatabase } from 'drizzle-orm/sqlite-core';
import type * as schema from './schema';

export type DinacharyaSchema = typeof schema;
export type DinacharyaDb = BaseSQLiteDatabase<'sync', unknown, DinacharyaSchema>;

export type ProjectRecord = typeof schema.projects.$inferSelect;
export type TaskRecord = typeof schema.tasks.$inferSelect;
