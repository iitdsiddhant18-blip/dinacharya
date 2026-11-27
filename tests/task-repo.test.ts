/// <reference types="jest" />
/// <reference types="node" />
/**
 * @jest-environment node
 */
import fs from 'node:fs';
import path from 'node:path';
import { drizzle } from 'drizzle-orm/sql-js';
import initSqlJs from 'sql.js';
import * as schema from '@/db/schema';
import { DEFAULT_INBOX_PROJECT_ID, seedDefaults } from '@/db/seed';
import type { DinacharyaDb } from '@/db/types';
import { createProjectRepo } from '@/repositories/project-repo';
import { createTaskRepo } from '@/repositories/task-repo';

const FIXED_NOW = new Date(2026, 10, 27, 10, 0, 0, 0).getTime(); // 2026-11-27 10:00 local
const ONE_HOUR = 60 * 60 * 1000;
const ONE_DAY = 24 * ONE_HOUR;

async function createInMemoryMigratedDb(): Promise<{
  db: DinacharyaDb;
  close: () => void;
}> {
  const SQL = await initSqlJs();
  const sqlDb = new SQL.Database();
  sqlDb.run('PRAGMA foreign_keys = ON;');

  const drizzleDir = path.join(process.cwd(), 'drizzle');
  const migrationFiles = fs
    .readdirSync(drizzleDir)
    .filter((f: string) => f.endsWith('.sql'))
    .sort();

  if (migrationFiles.length === 0) {
    throw new Error('No generated SQL migration files found in ./drizzle');
  }

  for (const file of migrationFiles) {
    const rawSql = fs.readFileSync(path.join(drizzleDir, file), 'utf8');
    const statements = rawSql
      .split('--> statement-breakpoint')
      .map((s: string) => s.trim())
      .filter(Boolean);

    for (const stmt of statements) {
      sqlDb.run(stmt);
    }
  }

  const db = drizzle(sqlDb, { schema }) as unknown as DinacharyaDb;
  seedDefaults(db, FIXED_NOW);

  return {
    db,
    close: () => sqlDb.close(),
  };
}

describe('Dinacharya SQLite schema, TaskRepo & ProjectRepo (real SQLite)', () => {
  let db: DinacharyaDb;
  let closeDb: () => void;

  beforeEach(async () => {
    const setup = await createInMemoryMigratedDb();
    db = setup.db;
    closeDb = setup.close;
  });

  afterEach(() => {
    closeDb();
  });

  // 1. Happy path: idempotent default Inbox seeding + default task assignment
  it('seeds default Inbox project idempotently and assigns tasks to Inbox by default', () => {
    seedDefaults(db, FIXED_NOW + 1000);
    const projectRepo = createProjectRepo(db);
    const taskRepo = createTaskRepo(db);

    const activeProjects = projectRepo.listActive();
    expect(activeProjects).toHaveLength(1);
    expect(activeProjects[0].id).toBe(DEFAULT_INBOX_PROJECT_ID);
    expect(activeProjects[0].name).toBe('Inbox');

    const created = taskRepo.create({ title: 'Review architecture' }, FIXED_NOW);
    expect(created.projectId).toBe(DEFAULT_INBOX_PROJECT_ID);
  });

  // 2. Happy path: create, read, and update with sync metadata
  it('creates, reads, and updates a task with sync-ready metadata', () => {
    const taskRepo = createTaskRepo(db);
    const created = taskRepo.create(
      {
        title: '  Buy groceries  ',
        notes: 'Milk and oats',
        priority: 2,
        dueAt: FIXED_NOW + 2 * ONE_HOUR,
        hasTime: true,
      },
      FIXED_NOW
    );

    expect(created.title).toBe('Buy groceries');
    expect(created.syncState).toBe('dirty');
    expect(created.deletedAt).toBeNull();

    const fetched = taskRepo.getById(created.id);
    expect(fetched?.notes).toBe('Milk and oats');

    const updated = taskRepo.update(
      created.id,
      { title: 'Buy groceries & fruit', priority: 3 },
      FIXED_NOW + 5000
    );
    expect(updated.title).toBe('Buy groceries & fruit');
    expect(updated.priority).toBe(3);
    expect(updated.updatedAt).toBe(FIXED_NOW + 5000);
  });

  // 3. Happy path: toggleDone both ways
  it('toggles task completion both ways and manages completedAt timestamp', () => {
    const taskRepo = createTaskRepo(db);
    const task = taskRepo.create({ title: 'Finish lab sheet' }, FIXED_NOW);

    const done = taskRepo.toggleDone(task.id, FIXED_NOW + 10_000);
    expect(done.status).toBe('done');
    expect(done.completedAt).toBe(FIXED_NOW + 10_000);

    const reopened = taskRepo.toggleDone(task.id, FIXED_NOW + 20_000);
    expect(reopened.status).toBe('todo');
    expect(reopened.completedAt).toBeNull();
  });

  // 4. Happy path: deterministic Today sorting (pinned -> overdue -> priority -> dueAt -> sortOrder)
  it('lists today tasks ordered by pinned, overdue, priority desc, dueAt asc, sortOrder asc', () => {
    const taskRepo = createTaskRepo(db);

    const lowToday = taskRepo.create(
      { title: 'Low today', priority: 0, dueAt: FIXED_NOW + ONE_HOUR, sortOrder: 10 },
      FIXED_NOW
    );
    const highToday = taskRepo.create(
      { title: 'High today', priority: 3, dueAt: FIXED_NOW + 3 * ONE_HOUR, sortOrder: 20 },
      FIXED_NOW
    );
    const overdue = taskRepo.create(
      { title: 'Overdue task', priority: 1, dueAt: FIXED_NOW - ONE_HOUR, sortOrder: 30 },
      FIXED_NOW
    );
    const pinned = taskRepo.create(
      { title: 'Pinned task', priority: 0, dueAt: FIXED_NOW + 4 * ONE_HOUR, isPinned: true, sortOrder: 40 },
      FIXED_NOW
    );

    const ordered = taskRepo.listToday(FIXED_NOW);
    expect(ordered.map((t) => t.id)).toEqual([
      pinned.id,
      overdue.id,
      highToday.id,
      lowToday.id,
    ]);
  });

  // 5. Happy path: overdue, upcoming, and completed view separation
  it('lists overdue, upcoming, and completed views accurately for deterministic timestamps', () => {
    const taskRepo = createTaskRepo(db);

    const overdue = taskRepo.create(
      { title: 'Past due', dueAt: FIXED_NOW - 2 * ONE_HOUR },
      FIXED_NOW
    );
    const upcoming = taskRepo.create(
      { title: 'Next week', dueAt: FIXED_NOW + 3 * ONE_DAY },
      FIXED_NOW
    );
    const toComplete = taskRepo.create({ title: 'Done task' }, FIXED_NOW);
    taskRepo.toggleDone(toComplete.id, FIXED_NOW + 1000);

    expect(taskRepo.listOverdue(FIXED_NOW).map((t) => t.id)).toEqual([overdue.id]);
    expect(taskRepo.listUpcoming(FIXED_NOW, 30).map((t) => t.id)).toEqual([upcoming.id]);
    expect(taskRepo.listCompleted().map((t) => t.id)).toEqual([toComplete.id]);
  });

  // 6. Happy path: softDelete -> listTrash -> restore
  it('soft-deletes to trash and restores back to active views cleanly', () => {
    const taskRepo = createTaskRepo(db);
    const task = taskRepo.create({ title: 'Temporary note' }, FIXED_NOW);

    taskRepo.softDelete(task.id, FIXED_NOW + 1000);
    expect(taskRepo.getById(task.id)).toBeUndefined();
    expect(taskRepo.listTrash().map((t) => t.id)).toEqual([task.id]);

    const restored = taskRepo.restore(task.id, FIXED_NOW + 2000);
    expect(restored.deletedAt).toBeNull();
    expect(taskRepo.getById(task.id)?.id).toBe(task.id);
    expect(taskRepo.listTrash()).toHaveLength(0);
  });

  // 7. Negative guardrail: empty/whitespace title rejected
  it('rejects empty or whitespace-only task titles', () => {
    const taskRepo = createTaskRepo(db);
    expect(() => taskRepo.create({ title: '' }, FIXED_NOW)).toThrow('Task title cannot be empty');
    expect(() => taskRepo.create({ title: '    ' }, FIXED_NOW)).toThrow(
      'Task title cannot be empty'
    );
  });

  // 8. Negative guardrail: out-of-range priority rejected
  it('rejects out-of-range priority values (-1 and 4)', () => {
    const taskRepo = createTaskRepo(db);
    expect(() => taskRepo.create({ title: 'Invalid low', priority: -1 }, FIXED_NOW)).toThrow(
      'Priority must be an integer between 0 and 3'
    );
    expect(() => taskRepo.create({ title: 'Invalid high', priority: 4 }, FIXED_NOW)).toThrow(
      'Priority must be an integer between 0 and 3'
    );
  });

  // 9. Negative guardrail: default Inbox project cannot be deleted
  it('prevents deleting the default Inbox project', () => {
    const projectRepo = createProjectRepo(db);
    expect(() => projectRepo.softDelete(DEFAULT_INBOX_PROJECT_ID, FIXED_NOW)).toThrow(
      'Cannot delete the default Inbox project'
    );
  });

  // 10. Negative guardrail: soft-deleted tasks excluded from ALL active views
  it('excludes soft-deleted tasks from today, overdue, upcoming, and completed views', () => {
    const taskRepo = createTaskRepo(db);
    const overdue = taskRepo.create(
      { title: 'Deleted overdue', dueAt: FIXED_NOW - ONE_HOUR },
      FIXED_NOW
    );
    const upcoming = taskRepo.create(
      { title: 'Deleted upcoming', dueAt: FIXED_NOW + 2 * ONE_DAY },
      FIXED_NOW
    );
    const done = taskRepo.create({ title: 'Deleted done' }, FIXED_NOW);
    taskRepo.toggleDone(done.id, FIXED_NOW + 500);

    taskRepo.softDelete(overdue.id, FIXED_NOW + 1000);
    taskRepo.softDelete(upcoming.id, FIXED_NOW + 1000);
    taskRepo.softDelete(done.id, FIXED_NOW + 1000);

    expect(taskRepo.listToday(FIXED_NOW)).toHaveLength(0);
    expect(taskRepo.listOverdue(FIXED_NOW)).toHaveLength(0);
    expect(taskRepo.listUpcoming(FIXED_NOW, 30)).toHaveLength(0);
    expect(taskRepo.listCompleted()).toHaveLength(0);
    expect(taskRepo.listTrash()).toHaveLength(3);
  });

  // 11. Negative guardrail: SQLite foreign key constraint enforced
  it('enforces SQLite foreign key constraint when projectId does not exist', () => {
    const taskRepo = createTaskRepo(db);
    expect(() =>
      taskRepo.create({ title: 'Orphan task', projectId: 'non-existent-project' }, FIXED_NOW)
    ).toThrow();
  });

  // 12. Negative guardrail: primary key uniqueness enforced on projects
  it('prevents creating duplicate project IDs via primary key constraint', () => {
    const projectRepo = createProjectRepo(db);
    projectRepo.create(
      { id: 'proj-work', name: 'Work', color: '#498A82', icon: 'briefcase' },
      FIXED_NOW
    );
    expect(() =>
      projectRepo.create(
        { id: 'proj-work', name: 'Work Duplicate', color: '#498A82', icon: 'briefcase' },
        FIXED_NOW + 1000
      )
    ).toThrow();
  });
});
