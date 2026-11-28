/**
 * @jest-environment node
 */
import fs from 'node:fs';
import path from 'node:path';
import { drizzle } from 'drizzle-orm/sql-js';
import initSqlJs from 'sql.js';
import { buildFts5MatchQuery, ensureTasksFts } from '@/db/fts';
import * as schema from '@/db/schema';
import { seedDefaults } from '@/db/seed';
import type { DinacharyaDb } from '@/db/types';
import { createProjectRepo } from '@/repositories/project-repo';
import { createSearchRepo } from '@/repositories/search-repo';
import {
  createSettingsRepo,
  DEFAULT_APP_PREFERENCES,
} from '@/repositories/settings-repo';
import { createTagRepo } from '@/repositories/tag-repo';
import { createTaskRepo } from '@/repositories/task-repo';
import { ACCENT_PRESETS, resolveAppTheme } from '@/theme/palettes';

const FIXED_NOW = new Date(2026, 10, 29, 10, 0, 0, 0).getTime();
const ONE_HOUR = 60 * 60 * 1000;
const ONE_DAY = 24 * ONE_HOUR;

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
  ensureTasksFts(db);
  return { db, close: () => sqlDb.close() };
}

describe('Part 2b-i: FTS5 Search, Smart Lists, 30-Day Trash Purge, Settings & Dynamic Themes', () => {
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

  // 1. Happy path: FTS5 query builder generates prefix-wildcard tokens
  it('builds safe FTS5 prefix queries for multi-word search text', () => {
    expect(buildFts5MatchQuery('pay electricity bill')).toBe('"pay"* "electricity"* "bill"*');
    expect(buildFts5MatchQuery('  DBMS  ')).toBe('"DBMS"*');
  });

  // 2. Negative/edge guardrail: FTS5 query builder neutralizes punctuation, quotes & reserved operators
  it('sanitizes punctuation, quotes, and FTS5 operators safely without returning broken syntax', () => {
    expect(buildFts5MatchQuery('C++ "NOT" OR work:urgent*')).toBe(
      '"C"* "NOT"* "OR"* "work"* "urgent"*'
    );
    expect(buildFts5MatchQuery('   !!! ---   ')).toBeNull();
  });

  // 3. Happy path: full-text search matches across both title and notes in real SQLite
  it('searches across task title and notes accurately in real SQLite', () => {
    const taskRepo = createTaskRepo(db);
    const searchRepo = createSearchRepo(db);

    const t1 = taskRepo.create(
      { title: 'Submit OS lab', notes: 'Include deadlock diagrams' },
      FIXED_NOW
    );
    const t2 = taskRepo.create(
      { title: 'Buy oats', notes: 'From supermarket near Avalahalli' },
      FIXED_NOW + 1
    );

    const titleHit = searchRepo.searchTasks({ query: 'OS lab' }, FIXED_NOW);
    expect(titleHit.tasks.map((t) => t.id)).toEqual([t1.id]);

    const notesHit = searchRepo.searchTasks({ query: 'deadlock' }, FIXED_NOW);
    expect(notesHit.tasks.map((t) => t.id)).toEqual([t1.id]);

    const otherHit = searchRepo.searchTasks({ query: 'supermarket' }, FIXED_NOW);
    expect(otherHit.tasks.map((t) => t.id)).toEqual([t2.id]);
  });

  // 4. Happy path: multi-criteria filtering (project, tags, priorities, dateRange, hasReminder)
  it('combines project, tag, priority, date range, and reminder filters accurately', () => {
    const projectRepo = createProjectRepo(db);
    const tagRepo = createTagRepo(db);
    const taskRepo = createTaskRepo(db);
    const searchRepo = createSearchRepo(db);

    const college = projectRepo.create(
      { name: 'College', color: '#74B49B', icon: 'book-open' },
      FIXED_NOW
    );
    const tagUrgent = tagRepo.create({ name: 'Urgent', color: '#FF5D22' }, FIXED_NOW);
    const tagExam = tagRepo.create({ name: 'Exam', color: '#7D8871' }, FIXED_NOW + 1);

    const matching = taskRepo.create(
      {
        title: 'Revise Computer Networks',
        projectId: college.id,
        priority: 3,
        dueAt: FIXED_NOW + 2 * ONE_DAY,
        reminderOffsetMin: 30,
      },
      FIXED_NOW
    );
    tagRepo.setTaskTags(matching.id, [tagUrgent.id, tagExam.id], FIXED_NOW);

    const noReminder = taskRepo.create(
      {
        title: 'Read textbook chapter',
        projectId: college.id,
        priority: 3,
        dueAt: FIXED_NOW + 2 * ONE_DAY,
        reminderOffsetMin: null,
      },
      FIXED_NOW + 2
    );
    tagRepo.setTaskTags(noReminder.id, [tagUrgent.id, tagExam.id], FIXED_NOW);

    const res = searchRepo.searchTasks(
      {
        projectId: college.id,
        tagIds: [tagUrgent.id, tagExam.id],
        priorities: [3],
        dateRange: 'upcoming7',
        hasReminder: true,
      },
      FIXED_NOW
    );

    expect(res.tasks.map((t) => t.id)).toEqual([matching.id]);
  });

  // 5. Happy path: SettingsRepo persists preferences and onboarding flag in SQLite
  it('persists and reloads theme, preferences, and onboarding state via SettingsRepo', () => {
    const settingsRepo = createSettingsRepo(db);
    expect(settingsRepo.getPreferences()).toEqual(DEFAULT_APP_PREFERENCES);

    settingsRepo.setThemeMode('amoled', FIXED_NOW);
    settingsRepo.setAccentKey('mint', FIXED_NOW + 1);
    settingsRepo.updatePreferences(
      {
        defaultReminderOffsetMin: 30,
        weekStartDay: 'sunday',
        dailySummaryTime: '07:30',
        eveningReviewEnabled: true,
        eveningReviewTime: '21:15',
      },
      FIXED_NOW + 2
    );
    settingsRepo.markOnboardingCompleted(true, FIXED_NOW + 3);

    const reloaded = settingsRepo.getPreferences();
    expect(reloaded.themeMode).toBe('amoled');
    expect(reloaded.accentKey).toBe('mint');
    expect(reloaded.defaultReminderOffsetMin).toBe(30);
    expect(reloaded.weekStartDay).toBe('sunday');
    expect(reloaded.dailySummaryTime).toBe('07:30');
    expect(reloaded.eveningReviewEnabled).toBe(true);
    expect(reloaded.onboardingCompleted).toBe(true);
  });

  // 6. Happy path: Smart Lists save, list, execute via SearchRepo, and delete
  it('saves, executes, and deletes Smart Lists cleanly', () => {
    const settingsRepo = createSettingsRepo(db);
    const taskRepo = createTaskRepo(db);
    const searchRepo = createSearchRepo(db);

    const highTask = taskRepo.create({ title: 'High priority focus', priority: 3 }, FIXED_NOW);
    taskRepo.create({ title: 'Low priority chore', priority: 1 }, FIXED_NOW + 1);

    const saved = settingsRepo.saveSmartList(
      {
        name: '  High Focus  ',
        filter: { priorities: [3], status: 'todo' },
      },
      FIXED_NOW
    );
    expect(saved.name).toBe('High Focus');
    expect(settingsRepo.listSmartLists()).toHaveLength(1);

    const results = searchRepo.searchTasks(saved.filter, FIXED_NOW);
    expect(results.tasks.map((t) => t.id)).toEqual([highTask.id]);

    settingsRepo.deleteSmartList(saved.id, FIXED_NOW + 10);
    expect(settingsRepo.listSmartLists()).toHaveLength(0);
  });

  // 7. Happy path: hardDelete removes a trashed task and emptyTrash clears remaining trash
  it('permanently deletes a trashed task and empties remaining Trash without touching active tasks', () => {
    const taskRepo = createTaskRepo(db);
    const active = taskRepo.create({ title: 'Keep me' }, FIXED_NOW);
    const trash1 = taskRepo.create({ title: 'Delete one' }, FIXED_NOW + 1);
    const trash2 = taskRepo.create({ title: 'Delete two' }, FIXED_NOW + 2);

    taskRepo.softDelete(trash1.id, FIXED_NOW + 10);
    taskRepo.softDelete(trash2.id, FIXED_NOW + 11);

    taskRepo.hardDelete(trash1.id);
    expect(taskRepo.listTrash().map((t) => t.id)).toEqual([trash2.id]);

    const emptiedCount = taskRepo.emptyTrash();
    expect(emptiedCount).toBe(1);
    expect(taskRepo.listTrash()).toHaveLength(0);
    expect(taskRepo.getById(active.id)?.id).toBe(active.id);
  });

  // 8. Happy path: 30-day auto-purge deletes expired trash and preserves recent trash + active rows
  it('purges soft-deleted tasks older than 30 days while keeping 29-day-old trash and active tasks', () => {
    const taskRepo = createTaskRepo(db);
    const active = taskRepo.create({ title: 'Active task' }, FIXED_NOW - 40 * ONE_DAY);
    const recentTrash = taskRepo.create({ title: 'Deleted 29 days ago' }, FIXED_NOW - 35 * ONE_DAY);
    const expiredTrash = taskRepo.create({ title: 'Deleted 31 days ago' }, FIXED_NOW - 40 * ONE_DAY);

    taskRepo.softDelete(recentTrash.id, FIXED_NOW - 29 * ONE_DAY);
    taskRepo.softDelete(expiredTrash.id, FIXED_NOW - 31 * ONE_DAY);

    const summary = taskRepo.purgeExpiredTrash(FIXED_NOW, 30);
    expect(summary.tasksPurged).toBe(1);
    expect(summary.totalPurged).toBe(1);

    expect(taskRepo.getById(active.id)?.id).toBe(active.id);
    expect(taskRepo.listTrash().map((t) => t.id)).toEqual([recentTrash.id]);
  });

  // 9. Negative guardrail: hardDelete REFUSES to delete active (non-trashed) tasks
  it('blocks hardDelete on an active task that has not been moved to Trash first', () => {
    const taskRepo = createTaskRepo(db);
    const active = taskRepo.create({ title: 'Active protected task' }, FIXED_NOW);

    expect(() => taskRepo.hardDelete(active.id)).toThrow(
      'Only soft-deleted tasks in Trash can be permanently deleted'
    );
    expect(taskRepo.getById(active.id)?.id).toBe(active.id);
  });

  // 10. Negative guardrail: SearchRepo NEVER returns soft-deleted tasks or level-2 subtasks
  it('excludes soft-deleted tasks and subtasks from all SearchRepo queries', () => {
    const taskRepo = createTaskRepo(db);
    const searchRepo = createSearchRepo(db);

    const parent = taskRepo.create({ title: 'Alpha parent' }, FIXED_NOW);
    taskRepo.create({ title: 'Alpha subtask', parentId: parent.id }, FIXED_NOW + 1);
    const trashed = taskRepo.create({ title: 'Alpha trashed' }, FIXED_NOW + 2);
    taskRepo.softDelete(trashed.id, FIXED_NOW + 10);

    const res = searchRepo.searchTasks({ query: 'Alpha', status: 'all' }, FIXED_NOW);
    expect(res.tasks.map((t) => t.id)).toEqual([parent.id]);
  });

  // 11. Negative guardrail: SettingsRepo rejects invalid time format, duplicate Smart List names & empty names
  it('rejects malformed summary times, empty Smart List names, and duplicate Smart List names', () => {
    const settingsRepo = createSettingsRepo(db);

    expect(() =>
      settingsRepo.updatePreferences({ dailySummaryTime: '25:99' }, FIXED_NOW)
    ).toThrow();

    expect(() =>
      settingsRepo.saveSmartList({ name: '   ', filter: {} }, FIXED_NOW)
    ).toThrow();

    settingsRepo.saveSmartList({ name: 'Focus Queue', filter: { priorities: [3] } }, FIXED_NOW);
    expect(() =>
      settingsRepo.saveSmartList({ name: 'focus queue', filter: { priorities: [2] } }, FIXED_NOW + 1)
    ).toThrow('A Smart List with this name already exists');
  });

  // 12. Negative guardrail: purgeExpiredTrash rejects 0 or negative retentionDays
  it('rejects non-positive retentionDays in purgeExpiredTrash', () => {
    const taskRepo = createTaskRepo(db);
    expect(() => taskRepo.purgeExpiredTrash(FIXED_NOW, 0)).toThrow(
      'Retention days must be a positive integer'
    );
    expect(() => taskRepo.purgeExpiredTrash(FIXED_NOW, -5)).toThrow(
      'Retention days must be a positive integer'
    );
  });

  // 13. Theme resolution happy path: system mode tracks OS scheme cleanly
  it('resolves system theme dynamically between Botanical light and forest dark', () => {
    const sysLight = resolveAppTheme('system', 'light', 'tangerine');
    const sysDark = resolveAppTheme('system', 'dark', 'tangerine');

    expect(sysLight.resolvedMode).toBe('light');
    expect(sysLight.colors.canvasPrimary).toBe('#ECE9DD');
    expect(sysLight.statusBarPrimary).toBe('dark');
    expect(sysLight.statusBarSecondary).toBe('light');

    expect(sysDark.resolvedMode).toBe('dark');
    expect(sysDark.colors.canvasPrimary).toBe('#1C2019');
    expect(sysDark.statusBarPrimary).toBe('light');
  });

  // 14. Theme resolution happy path: AMOLED mode uses true #000000 canvas
  it('resolves AMOLED mode with true #000000 pure black canvas', () => {
    const amoled = resolveAppTheme('amoled', 'light', 'tangerine');
    expect(amoled.resolvedMode).toBe('amoled');
    expect(amoled.isDark).toBe(true);
    expect(amoled.colors.canvasPrimary).toBe('#000000');
    expect(amoled.colors.canvasSecondary).toBe('#000000');
    expect(amoled.statusBarPrimary).toBe('light');
  });

  // 15. Theme resolution happy path: all 5 accent presets resolve to opaque hex colors
  it('resolves all 5 accent presets cleanly with valid 6-digit hex codes', () => {
    expect(ACCENT_PRESETS).toHaveLength(5);
    for (const preset of ACCENT_PRESETS) {
      const resolved = resolveAppTheme('light', 'light', preset.key);
      expect(resolved.accentKey).toBe(preset.key);
      expect(resolved.colors.accent).toMatch(/^#[0-9A-Fa-f]{6}$/);
      expect(resolved.colors.inkOnAccent).toMatch(/^#[0-9A-Fa-f]{6}$/);
    }
  });

  // 16. Negative guardrail: corrupt stored themeMode or accentKey falls back safely without throwing
  it('falls back safely when resolving unknown theme modes or accent keys', () => {
    const fallback = resolveAppTheme('neon-invalid', 'light', 'unknown-color');
    expect(fallback.mode).toBe('system');
    expect(fallback.resolvedMode).toBe('light');
    expect(fallback.accentKey).toBe('tangerine');
  });
});
