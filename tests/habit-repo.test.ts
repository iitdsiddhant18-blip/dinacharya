/**
 * @jest-environment node
 */
import fs from 'node:fs';
import path from 'node:path';
import { drizzle } from 'drizzle-orm/sql-js';
import initSqlJs from 'sql.js';
import * as schema from '@/db/schema';
import { seedDefaults } from '@/db/seed';
import type { DinacharyaDb } from '@/db/types';
import { createHabitRepo } from '@/repositories/habit-repo';
import { MAX_HABIT_NAME_LENGTH, parseHabitSchedule } from '@/services/habit-service';

const FIXED_NOW = new Date(2026, 11, 13, 14, 0, 0, 0).getTime(); // Sun Dec 13 2026, 14:00 local

async function createMigratedTestDb(): Promise<{ db: DinacharyaDb; close: () => void }> {
  const SQL = await initSqlJs();
  const sqlDb = new SQL.Database();
  sqlDb.run('PRAGMA foreign_keys = ON;');

  const drizzleDir = path.join(process.cwd(), 'drizzle');
  const migrationFiles = fs
    .readdirSync(drizzleDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  for (const file of migrationFiles) {
    const rawSql = fs.readFileSync(path.join(drizzleDir, file), 'utf8');
    const statements = rawSql
      .split('--> statement-breakpoint')
      .map((s) => s.trim())
      .filter(Boolean);
    for (const stmt of statements) {
      sqlDb.run(stmt);
    }
  }

  const db = drizzle(sqlDb, { schema }) as unknown as DinacharyaDb;
  seedDefaults(db, FIXED_NOW);
  return { db, close: () => sqlDb.close() };
}

describe('Part 4a-i: HabitRepo CRUD, check-ins, freeze days & constraints (real SQLite)', () => {
  let db: DinacharyaDb;
  let closeDb: () => void;

  beforeEach(async () => {
    const setup = await createMigratedTestDb();
    db = setup.db;
    closeDb = setup.close;
  });

  afterEach(() => {
    closeDb();
  });

  // 1. Happy path: create, update, archive, unarchive, and soft-delete
  it('creates, updates, archives, unarchives, and soft-deletes a habit cleanly', () => {
    const habitRepo = createHabitRepo(db);

    const created = habitRepo.create(
      {
        name: '  Morning Pranayama  ',
        color: '#74B49B',
        icon: 'flame',
        schedule: { kind: 'daily' },
        reminderTime: '06:45',
      },
      FIXED_NOW
    );

    expect(created.name).toBe('Morning Pranayama');
    expect(created.syncState).toBe('dirty');
    expect(created.deletedAt).toBeNull();
    expect(habitRepo.getMeta(created.id)).toEqual({
      icon: 'flame',
      reminderTime: '06:45',
    });
    expect(habitRepo.listActive().map((h) => h.id)).toEqual([created.id]);

    const updated = habitRepo.update(
      created.id,
      {
        name: 'Guided Pranayama',
        color: '#FF5D22',
        icon: 'sparkles',
        reminderTime: null,
      },
      FIXED_NOW + 1000
    );
    expect(updated.name).toBe('Guided Pranayama');
    expect(updated.color).toBe('#FF5D22');
    expect(habitRepo.getMeta(created.id)).toEqual({
      icon: 'sparkles',
      reminderTime: null,
    });

    habitRepo.archive(created.id, FIXED_NOW + 2000);
    expect(habitRepo.listActive()).toHaveLength(0);
    expect(habitRepo.listArchived().map((h) => h.id)).toEqual([created.id]);

    habitRepo.unarchive(created.id, FIXED_NOW + 3000);
    expect(habitRepo.listActive().map((h) => h.id)).toEqual([created.id]);
    expect(habitRepo.listArchived()).toHaveLength(0);

    habitRepo.softDelete(created.id, FIXED_NOW + 4000);
    expect(habitRepo.getById(created.id)).toBeUndefined();
    expect(habitRepo.listActive()).toHaveLength(0);
    expect(habitRepo.listArchived()).toHaveLength(0);
  });

  // 2. Happy path: idempotent check-in toggle and live streak via getHabitSummary
  it('toggles check-ins idempotently and computes live streak via getHabitSummary', () => {
    const habitRepo = createHabitRepo(db);
    const habit = habitRepo.create(
      {
        name: 'Read 20 pages',
        color: '#7D8871',
        icon: 'book-open',
        schedule: { kind: 'daily' },
      },
      FIXED_NOW
    );

    habitRepo.toggleCheckIn(habit.id, '2026-12-11', FIXED_NOW);
    habitRepo.toggleCheckIn(habit.id, '2026-12-12', FIXED_NOW);
    const onToday = habitRepo.toggleCheckIn(habit.id, '2026-12-13', FIXED_NOW);
    expect(onToday).toEqual({ completed: true, dateKey: '2026-12-13' });

    const summaryDone = habitRepo.getHabitSummary(habit.id, '2026-12-13');
    expect(summaryDone.currentStreak).toBe(3);
    expect(summaryDone.completedToday).toBe(true);

    // Toggle today off again -> returns false, streak preserves yesterday's 2 via grace rule
    const offToday = habitRepo.toggleCheckIn(habit.id, '2026-12-13', FIXED_NOW + 500);
    expect(offToday).toEqual({ completed: false, dateKey: '2026-12-13' });

    const summaryPending = habitRepo.getHabitSummary(habit.id, '2026-12-13');
    expect(summaryPending.currentStreak).toBe(2);
    expect(summaryPending.completedToday).toBe(false);
  });

  // 3. Happy path: freeze day preserves streak without incrementing completions
  it('logs a freeze day and preserves streak continuity across the frozen day', () => {
    const habitRepo = createHabitRepo(db);
    const habit = habitRepo.create(
      {
        name: 'Strength Training',
        color: '#FF5D22',
        icon: 'dumbbell',
        schedule: { kind: 'daily' },
      },
      FIXED_NOW
    );

    habitRepo.toggleCheckIn(habit.id, '2026-12-10', FIXED_NOW);
    habitRepo.toggleCheckIn(habit.id, '2026-12-11', FIXED_NOW);
    const freezeEntry = habitRepo.logFreezeDay(habit.id, '2026-12-12', FIXED_NOW);
    expect(freezeEntry).toEqual({ dateKey: '2026-12-12', status: 'freeze' });
    habitRepo.toggleCheckIn(habit.id, '2026-12-13', FIXED_NOW);

    const summary = habitRepo.getHabitSummary(habit.id, '2026-12-13');
    expect(summary.currentStreak).toBe(3);
    expect(summary.bestStreak).toBe(3);
    expect(summary.totalCompletions).toBe(3);
    expect(summary.freezesUsedInWindow).toBe(1);
  });

  // 4. Happy path: replacing a freeze day with a real check-in converts it cleanly to 'done'
  it('converts a freeze day into a completed check-in cleanly via toggleCheckIn', () => {
    const habitRepo = createHabitRepo(db);
    const habit = habitRepo.create(
      {
        name: 'Evening Walk',
        color: '#74B49B',
        icon: 'footprints',
        schedule: { kind: 'daily' },
      },
      FIXED_NOW
    );

    habitRepo.logFreezeDay(habit.id, '2026-12-12', FIXED_NOW);
    const toggled = habitRepo.toggleCheckIn(habit.id, '2026-12-12', FIXED_NOW + 100);
    expect(toggled).toEqual({ completed: true, dateKey: '2026-12-12' });

    const logs = habitRepo.listLogsForHabit(habit.id);
    expect(logs).toHaveLength(1);
    expect(logs[0]).toEqual({ dateKey: '2026-12-12', status: 'done', count: 1 });

    const summary = habitRepo.getHabitSummary(habit.id, '2026-12-13');
    expect(summary.freezesUsedInWindow).toBe(0);
    expect(summary.currentStreak).toBe(1);
  });

  // 5. Happy path: listAllLogs aggregates active logs and excludes soft-deleted habits
  it('aggregates active logs across multiple habits while excluding soft-deleted habits', () => {
    const habitRepo = createHabitRepo(db);
    const keepHabit = habitRepo.create(
      { name: 'Hydrate', color: '#5A7D8C', icon: 'droplets', schedule: { kind: 'daily' } },
      FIXED_NOW
    );
    const dropHabit = habitRepo.create(
      { name: 'Old Habit', color: '#8C6B7A', icon: 'moon', schedule: { kind: 'daily' } },
      FIXED_NOW + 1
    );

    habitRepo.toggleCheckIn(keepHabit.id, '2026-12-12', FIXED_NOW);
    habitRepo.toggleCheckIn(dropHabit.id, '2026-12-13', FIXED_NOW);
    expect(habitRepo.listAllLogs()).toHaveLength(2);

    habitRepo.softDelete(dropHabit.id, FIXED_NOW + 500);
    const remaining = habitRepo.listAllLogs();
    expect(remaining).toHaveLength(1);
    expect(remaining[0].habitId).toBe(keepHabit.id);
    expect(remaining[0].dateKey).toBe('2026-12-12');
  });

  // 6. Happy path: custom weekday schedule stores and round-trips cleanly from SQLite
  it('stores and round-trips custom weekday schedules cleanly from SQLite', () => {
    const habitRepo = createHabitRepo(db);
    const habit = habitRepo.create(
      {
        name: 'DSA Practice',
        color: '#B87D4B',
        icon: 'code',
        schedule: { kind: 'custom', weekdays: ['MO', 'WE', 'FR'] },
      },
      FIXED_NOW
    );

    const fetched = habitRepo.getById(habit.id);
    expect(fetched).toBeDefined();
    expect(fetched!.frequency).toBe('CUSTOM:MO,WE,FR');
    expect(parseHabitSchedule(fetched!.frequency)).toEqual({
      kind: 'custom',
      weekdays: ['MO', 'WE', 'FR'],
    });
  });

  // 7. Negative guardrail: rejects invalid names and invalid hex colors
  it('rejects empty, whitespace-only, overlong (>80 char) names and invalid hex colors', () => {
    const habitRepo = createHabitRepo(db);

    for (const badName of ['', '   ', 'a'.repeat(MAX_HABIT_NAME_LENGTH + 1)]) {
      expect(() =>
        habitRepo.create(
          { name: badName, color: '#74B49B', icon: 'flame', schedule: { kind: 'daily' } },
          FIXED_NOW
        )
      ).toThrow();
    }

    for (const badColor of ['green', '#12345', '#GGGGGG', '74B49B']) {
      expect(() =>
        habitRepo.create(
          { name: 'Valid Name', color: badColor, icon: 'flame', schedule: { kind: 'daily' } },
          FIXED_NOW
        )
      ).toThrow();
    }
  });

  // 8. Negative guardrail: rejects logging check-in or freeze day for future dates
  it('rejects logging a check-in or freeze day for a future date', () => {
    const habitRepo = createHabitRepo(db);
    const habit = habitRepo.create(
      { name: 'Journal', color: '#74B49B', icon: 'leaf', schedule: { kind: 'daily' } },
      FIXED_NOW
    );

    expect(() =>
      habitRepo.toggleCheckIn(habit.id, '2026-12-14', FIXED_NOW)
    ).toThrow('Cannot log a habit for a future date');

    expect(() =>
      habitRepo.logFreezeDay(habit.id, '2026-12-14', FIXED_NOW)
    ).toThrow('Cannot freeze a future date');
  });

  // 9. Negative guardrail: enforces weekly freeze quota per ISO week
  it('enforces weekly freeze quota when attempting a second freeze in the same ISO week', () => {
    const habitRepo = createHabitRepo(db);
    const habit = habitRepo.create(
      { name: 'Meditate', color: '#74B49B', icon: 'brain', schedule: { kind: 'daily' } },
      FIXED_NOW
    );

    // 2026-12-11 (Fri) and 2026-12-12 (Sat) are in the same ISO week (Mon Dec 07..Sun Dec 13)
    expect(habitRepo.logFreezeDay(habit.id, '2026-12-11', FIXED_NOW)).toEqual({
      dateKey: '2026-12-11',
      status: 'freeze',
    });

    // Idempotent repeat on the same date does not fail
    expect(habitRepo.logFreezeDay(habit.id, '2026-12-11', FIXED_NOW)).toEqual({
      dateKey: '2026-12-11',
      status: 'freeze',
    });

    // Second freeze inside the same ISO week must fail
    expect(() =>
      habitRepo.logFreezeDay(habit.id, '2026-12-12', FIXED_NOW)
    ).toThrow('Weekly freeze limit reached for this habit');

    // Previous ISO week (Sun Dec 06) still has quota available
    expect(habitRepo.logFreezeDay(habit.id, '2026-12-06', FIXED_NOW)).toEqual({
      dateKey: '2026-12-06',
      status: 'freeze',
    });
  });

  // 10. Negative guardrail: rejects freezing completed days and operations on missing/deleted habits
  it('rejects freezing an already completed day and rejects operations on missing or soft-deleted habits', () => {
    const habitRepo = createHabitRepo(db);
    const habit = habitRepo.create(
      { name: 'Stretch', color: '#7D8871', icon: 'sun', schedule: { kind: 'daily' } },
      FIXED_NOW
    );

    habitRepo.toggleCheckIn(habit.id, '2026-12-13', FIXED_NOW);
    expect(() =>
      habitRepo.logFreezeDay(habit.id, '2026-12-13', FIXED_NOW)
    ).toThrow('Cannot freeze a day that is already completed');

    expect(() =>
      habitRepo.toggleCheckIn('non-existent-habit', '2026-12-13', FIXED_NOW)
    ).toThrow('Habit not found');
    expect(() =>
      habitRepo.logFreezeDay('non-existent-habit', '2026-12-13', FIXED_NOW)
    ).toThrow('Habit not found');

    habitRepo.softDelete(habit.id, FIXED_NOW + 100);
    expect(() =>
      habitRepo.toggleCheckIn(habit.id, '2026-12-12', FIXED_NOW)
    ).toThrow('Habit not found');
    expect(() =>
      habitRepo.getHabitSummary(habit.id, '2026-12-13')
    ).toThrow('Habit not found');
  });
});
