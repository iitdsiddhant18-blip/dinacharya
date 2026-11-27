import { eq } from 'drizzle-orm';
import { projects } from './schema';
import type { DinacharyaDb } from './types';

export const DEFAULT_INBOX_PROJECT_ID = 'inbox';

export function seedDefaults(db: DinacharyaDb, nowMs: number = Date.now()): void {
  const existing = db
    .select({ id: projects.id })
    .from(projects)
    .where(eq(projects.id, DEFAULT_INBOX_PROJECT_ID))
    .get();

  if (!existing) {
    db.insert(projects)
      .values({
        id: DEFAULT_INBOX_PROJECT_ID,
        name: 'Inbox',
        color: '#0D3B37',
        icon: 'inbox',
        sortOrder: 0,
        isArchived: false,
        createdAt: nowMs,
        updatedAt: nowMs,
        deletedAt: null,
        syncState: 'dirty',
      })
      .run();
  }
}
