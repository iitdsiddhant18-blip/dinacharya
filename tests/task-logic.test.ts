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
import { seedDefaults } from '@/db/seed';
import type { DinacharyaDb, TaskRecord } from '@/db/types';
import { createTaskRepo } from '@/repositories/task-repo';
import {
  buildDueTimestamp,
  formatTaskDueLabel,
  taskFormSchema,
} from '@/utils/task-form';
import { groupCompletedTasks, groupUpcomingTasks } from '@/utils/task-grouping';

const FIXED_NOW_DATE = new Date(2026, 10, 27, 10, 30, 0, 0); // 2026-11-27 10:30 local
const FIXED_NOW = FIXED_NOW_DATE.getTime();
const ONE_DAY = 24 * 60 * 60 * 1000;

function makeTask(overrides: Partial<TaskRecord> & { id: string; title: string }): TaskRecord {
  return {
    id: overrides.id,
    title: overrides.title,
    notes: overrides.notes ?? null,
    projectId: overrides.projectId ?? 'inbox',
    dueAt: overrides.dueAt ?? null,
    hasTime: overrides.hasTime ?? false,
    priority: overrides.priority ?? 0,
    status: overrides.status ?? 'todo',
    completedAt: overrides.completedAt ?? null,
    isPinned: overrides.isPinned ?? false,
    parentId: overrides.parentId ?? null,
    sortOrder: overrides.sortOrder ?? 0,
    repeatRule: overrides.repeatRule ?? null,
    repeatEndAt: overrides.repeatEndAt ?? null,
    reminderOffsetMin: overrides.reminderOffsetMin ?? null,
    locationId: overrides.locationId ?? null,
    createdAt: overrides.createdAt ?? FIXED_NOW,
    updatedAt: overrides.updatedAt ?? FIXED_NOW,
    deletedAt: overrides.deletedAt ?? null,
    syncState: overrides.syncState ?? 'dirty',
  };
}

async function createMigratedTestDb(): Promise<{ db: DinacharyaDb; close: () => void }> {
  const SQL = await initSqlJs();
  const sqlDb = new SQL.Database();
  sqlDb.run('PRAGMA foreign_keys = ON;');

  const drizzleDir = path.join(process.cwd(), 'drizzle');
  const migrationFiles = fs
    .readdirSync(drizzleDir)
    .filter((f: string) => f.endsWith('.sql'))
    .sort();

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
  return { db, close: () => sqlDb.close() };
}

describe('Part 1b: Task form validation, due-date semantics & view grouping', () => {
  // 1. Happy path: valid form payload trims title cleanly
  it('validates and trims a valid task form payload', () => {
    const dueAt = buildDueTimestamp(FIXED_NOW_DATE, null, false);
    const parsed = taskFormSchema.parse({
      title: '  Submit DBMS assignment  ',
      notes: 'Include ER diagram',
      priority: 3,
      dueAt,
      hasTime: false,
      isPinned: true,
    });

    expect(parsed.title).toBe('Submit DBMS assignment');
    expect(parsed.priority).toBe(3);
    expect(parsed.hasTime).toBe(false);
    expect(parsed.isPinned).toBe(true);
  });

  // 2. Happy path: all-day today sets 23:59:59.999 and is NOT overdue during the day
  it('stores all-day dueAt at local 23:59:59.999 so today tasks are not falsely overdue', () => {
    const dueAt = buildDueTimestamp(FIXED_NOW_DATE, null, false);
    const d = new Date(dueAt);
    expect(d.getHours()).toBe(23);
    expect(d.getMinutes()).toBe(59);
    expect(d.getSeconds()).toBe(59);
    expect(d.getMilliseconds()).toBe(999);

    const formatted = formatTaskDueLabel(dueAt, false, FIXED_NOW);
    expect(formatted?.isOverdue).toBe(false);
  });

  // 3. Happy path: timed task preserves hour/minute and becomes overdue once passed
  it('preserves exact local hour and minute for timed tasks and flags overdue once passed', () => {
    const nineFifteen = new Date(2026, 10, 27, 9, 15, 42, 500);
    const dueAt = buildDueTimestamp(FIXED_NOW_DATE, nineFifteen, true);
    const d = new Date(dueAt);

    expect(d.getHours()).toBe(9);
    expect(d.getMinutes()).toBe(15);
    expect(d.getSeconds()).toBe(0);
    expect(d.getMilliseconds()).toBe(0);

    const formatted = formatTaskDueLabel(dueAt, true, FIXED_NOW);
    expect(formatted?.isOverdue).toBe(true);
    expect(formatted?.label).toContain('9:15');
  });

  // 4. Happy path: groupUpcomingTasks groups by local calendar day with deterministic ordering
  it('groups upcoming tasks chronologically by day and sorts by priority within each day', () => {
    const tomorrow = new Date(2026, 10, 28, 12, 0, 0, 0);
    const inThreeDays = new Date(2026, 10, 30, 12, 0, 0, 0);

    const tLowTomorrow = makeTask({
      id: 't1',
      title: 'Low tomorrow',
      dueAt: buildDueTimestamp(tomorrow, null, false),
      priority: 1,
    });
    const tHighTomorrow = makeTask({
      id: 't2',
      title: 'High tomorrow',
      dueAt: buildDueTimestamp(tomorrow, null, false),
      priority: 3,
    });
    const tLater = makeTask({
      id: 't3',
      title: 'Later day',
      dueAt: buildDueTimestamp(inThreeDays, null, false),
      priority: 2,
    });

    const sections = groupUpcomingTasks([tLater, tLowTomorrow, tHighTomorrow], FIXED_NOW);
    expect(sections).toHaveLength(2);
    expect(sections[0].title).toBe('Tomorrow · 28 Nov');
    expect(sections[0].data.map((t) => t.id)).toEqual(['t2', 't1']);
    expect(sections[1].dateKey).toBe('2026-11-30');
    expect(sections[1].data.map((t) => t.id)).toEqual(['t3']);
  });

  // 5. Happy path: groupCompletedTasks orders sections newest-first
  it('groups completed tasks newest-first by completion date', () => {
    const doneYesterday = makeTask({
      id: 'c1',
      title: 'Done yesterday',
      status: 'done',
      completedAt: FIXED_NOW - ONE_DAY,
    });
    const doneToday = makeTask({
      id: 'c2',
      title: 'Done today',
      status: 'done',
      completedAt: FIXED_NOW - 1000,
    });

    const sections = groupCompletedTasks([doneYesterday, doneToday], FIXED_NOW);
    expect(sections).toHaveLength(2);
    expect(sections[0].title).toBe('Today · 27 Nov');
    expect(sections[0].data.map((t) => t.id)).toEqual(['c2']);
    expect(sections[1].title).toBe('Yesterday · 26 Nov');
    expect(sections[1].data.map((t) => t.id)).toEqual(['c1']);
  });

  // 6. Negative guardrail: rejects empty or whitespace-only title
  it('rejects empty or whitespace-only title in taskFormSchema', () => {
    const result = taskFormSchema.safeParse({
      title: '   ',
      notes: '',
      priority: 0,
      dueAt: null,
      hasTime: false,
      isPinned: false,
    });
    expect(result.success).toBe(false);
  });

  // 7. Boundary + negative guardrail: accepts 200-char title and rejects 201-char title
  it('accepts exact 200-char title boundary and rejects 201-char title', () => {
    const ok = taskFormSchema.safeParse({
      title: 'a'.repeat(200),
      notes: '',
      priority: 1,
      dueAt: null,
      hasTime: false,
      isPinned: false,
    });
    const tooLong = taskFormSchema.safeParse({
      title: 'a'.repeat(201),
      notes: '',
      priority: 1,
      dueAt: null,
      hasTime: false,
      isPinned: false,
    });
    expect(ok.success).toBe(true);
    expect(tooLong.success).toBe(false);
  });

  // 8. Negative guardrail: blocks impossible state hasTime=true when dueAt=null
  it('rejects hasTime=true when dueAt is null', () => {
    const result = taskFormSchema.safeParse({
      title: 'Impossible time without date',
      notes: '',
      priority: 1,
      dueAt: null,
      hasTime: true,
      isPinned: false,
    });
    expect(result.success).toBe(false);
  });

  // 9. Negative guardrail: rejects out-of-range or non-integer priorities
  it('rejects non-integer or out-of-range priority values (-1, 1.5, 4)', () => {
    for (const badPriority of [-1, 1.5, 4]) {
      const result = taskFormSchema.safeParse({
        title: 'Bad priority',
        notes: '',
        priority: badPriority,
        dueAt: null,
        hasTime: false,
        isPinned: false,
      });
      expect(result.success).toBe(false);
    }
  });

  // 10. End-to-end SQLite guardrail: all-day today is NOT overdue; all-day yesterday IS overdue
  it('classifies all-day today vs all-day yesterday correctly inside real SQLite TaskRepo', async () => {
    const { db, close } = await createMigratedTestDb();
    try {
      const taskRepo = createTaskRepo(db);
      const todayDue = buildDueTimestamp(FIXED_NOW_DATE, null, false);
      const yesterdayDate = new Date(2026, 10, 26, 10, 0, 0, 0);
      const yesterdayDue = buildDueTimestamp(yesterdayDate, null, false);

      const tToday = taskRepo.create(
        { title: 'All-day today', dueAt: todayDue, hasTime: false },
        FIXED_NOW
      );
      const tYesterday = taskRepo.create(
        { title: 'All-day yesterday', dueAt: yesterdayDue, hasTime: false },
        FIXED_NOW
      );

      expect(taskRepo.listToday(FIXED_NOW).map((t) => t.id)).toEqual([
        tYesterday.id,
        tToday.id,
      ]);
      expect(taskRepo.listOverdue(FIXED_NOW).map((t) => t.id)).toEqual([tYesterday.id]);
    } finally {
      close();
    }
  });
});
