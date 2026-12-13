/**
 * @jest-environment node
 */
import fs from 'node:fs';
import path from 'node:path';
import { drizzle } from 'drizzle-orm/sql-js';
import initSqlJs from 'sql.js';
import * as ftsModule from '@/db/fts';
import * as schema from '@/db/schema';
import { DEFAULT_INBOX_PROJECT_ID, seedDefaults } from '@/db/seed';
import type { DinacharyaDb } from '@/db/types';
import { createChecklistRepo } from '@/repositories/checklist-repo';
import { createFocusRepo } from '@/repositories/focus-repo';
import { createHabitRepo } from '@/repositories/habit-repo';
import { createProjectRepo } from '@/repositories/project-repo';
import { createSearchRepo } from '@/repositories/search-repo';
import { createSettingsRepo } from '@/repositories/settings-repo';
import { createTagRepo } from '@/repositories/tag-repo';
import { createTaskRepo } from '@/repositories/task-repo';
import {
  BACKUP_SCHEMA_VERSION,
  exportWorkspaceJson,
  restoreWorkspaceJson,
  validateBackupPayload,
} from '@/services/backup-service';
import { toLocalDateKey } from '@/services/habit-service';

const FIXED_NOW = new Date(2026, 11, 13, 15, 0, 0, 0).getTime(); // Sun Dec 13 2026 15:00 local
const MIN_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MIN_MS;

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
  ftsModule.ensureTasksFts(db);
  return { db, close: () => sqlDb.close() };
}

function populateSampleWorkspace(db: DinacharyaDb) {
  const projectRepo = createProjectRepo(db);
  const tagRepo = createTagRepo(db);
  const taskRepo = createTaskRepo(db);
  const checklistRepo = createChecklistRepo(db);
  const habitRepo = createHabitRepo(db);
  const focusRepo = createFocusRepo(db);
  const settingsRepo = createSettingsRepo(db);

  const studyProj = projectRepo.create(
    { name: 'GATE Prep', color: '#74B49B', icon: 'book-open' },
    FIXED_NOW
  );
  const tag = tagRepo.create({ name: 'deep-work', color: '#FF5D22' }, FIXED_NOW);
  const parentTask = taskRepo.create(
    {
      title: 'Revise Operating Systems notes',
      notes: 'Paging, segmentation and virtual memory',
      projectId: studyProj.id,
      priority: 3,
    },
    FIXED_NOW
  );
  const subtask = taskRepo.create(
    {
      title: 'Solve 10 TLB numericals',
      parentId: parentTask.id,
      projectId: studyProj.id,
    },
    FIXED_NOW + 10
  );
  tagRepo.setTaskTags(parentTask.id, [tag.id], FIXED_NOW + 20);
  checklistRepo.create({ taskId: parentTask.id, text: 'Review Belady anomaly' }, FIXED_NOW + 30);

  const habit = habitRepo.create(
    {
      name: 'Morning Run',
      color: '#74B49B',
      icon: 'footprints',
      schedule: { kind: 'daily' },
    },
    FIXED_NOW
  );
  habitRepo.toggleCheckIn(habit.id, '2026-12-12', FIXED_NOW);
  habitRepo.logFreezeDay(habit.id, '2026-12-13', FIXED_NOW);

  focusRepo.logSession(
    {
      taskId: parentTask.id,
      startedAt: FIXED_NOW - 25 * MIN_MS,
      endedAt: FIXED_NOW,
      durationSeconds: 25 * 60,
      completed: true,
    },
    FIXED_NOW
  );
  settingsRepo.setThemeMode('dark', FIXED_NOW);

  return { studyProj, tag, parentTask, subtask, habit };
}

describe('Part 4b-i: FocusRepo & BackupService atomic JSON restore (real SQLite)', () => {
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

  // 1. Happy path: FocusRepo logs task-linked and standalone sessions & computes daily minutes
  it('persists task-linked and standalone completed focus sessions and computes daily minutes', () => {
    const taskRepo = createTaskRepo(db);
    const focusRepo = createFocusRepo(db);
    const task = taskRepo.create({ title: 'Write unit tests' }, FIXED_NOW);
    const todayKey = toLocalDateKey(FIXED_NOW);

    const s1 = focusRepo.logSession(
      {
        taskId: task.id,
        startedAt: FIXED_NOW - 30 * MIN_MS,
        endedAt: FIXED_NOW - 5 * MIN_MS,
        durationSeconds: 25 * 60,
        completed: true,
      },
      FIXED_NOW
    );
    const s2 = focusRepo.logSession(
      {
        taskId: null,
        startedAt: FIXED_NOW - 120 * MIN_MS,
        endedAt: FIXED_NOW - 105 * MIN_MS,
        durationSeconds: 15 * 60,
        completed: true,
      },
      FIXED_NOW
    );
    // Aborted session must NOT count toward completed daily minutes
    focusRepo.logSession(
      {
        taskId: task.id,
        startedAt: FIXED_NOW - 40 * MIN_MS,
        endedAt: FIXED_NOW - 35 * MIN_MS,
        durationSeconds: 5 * 60,
        completed: false,
      },
      FIXED_NOW
    );

    expect(s1.taskId).toBe(task.id);
    expect(s2.taskId).toBeNull();
    expect(focusRepo.listAll()).toHaveLength(3);
    expect(focusRepo.getTotalMinutesForDate(todayKey)).toBe(40);
  });

  // 2. Happy path: listByTask, listInDateRange, and softDelete
  it('filters sessions by task and local date range and soft-deletes sessions cleanly', () => {
    const taskRepo = createTaskRepo(db);
    const focusRepo = createFocusRepo(db);
    const tA = taskRepo.create({ title: 'Task A' }, FIXED_NOW);
    const tB = taskRepo.create({ title: 'Task B' }, FIXED_NOW);

    const oldSession = focusRepo.logSession(
      {
        taskId: tA.id,
        startedAt: FIXED_NOW - 10 * DAY_MS,
        endedAt: FIXED_NOW - 10 * DAY_MS + 25 * MIN_MS,
        durationSeconds: 25 * 60,
        completed: true,
      },
      FIXED_NOW
    );
    const recentSession = focusRepo.logSession(
      {
        taskId: tB.id,
        startedAt: FIXED_NOW - 20 * MIN_MS,
        endedAt: FIXED_NOW,
        durationSeconds: 20 * 60,
        completed: true,
      },
      FIXED_NOW
    );

    expect(focusRepo.listByTask(tA.id).map((s) => s.id)).toEqual([oldSession.id]);
    expect(
      focusRepo
        .listInDateRange(toLocalDateKey(FIXED_NOW - DAY_MS), toLocalDateKey(FIXED_NOW))
        .map((s) => s.id)
    ).toEqual([recentSession.id]);

    focusRepo.softDelete(oldSession.id, FIXED_NOW + 100);
    expect(focusRepo.listByTask(tA.id)).toHaveLength(0);
    expect(focusRepo.listAll().map((s) => s.id)).toEqual([recentSession.id]);
  });

  // 3. Happy path: exportWorkspaceJson produces valid schemaVersion 1 envelope with exact counts
  it('exports schemaVersion 1 JSON with accurate counts across all workspace entities', () => {
    populateSampleWorkspace(db);
    const raw = exportWorkspaceJson(db, '1.0.0', FIXED_NOW);
    const parsed = JSON.parse(raw);

    expect(parsed.schemaVersion).toBe(BACKUP_SCHEMA_VERSION);
    expect(parsed.appVersion).toBe('1.0.0');
    expect(parsed.counts).toMatchObject({
      projects: 2,
      tasks: 2,
      tags: 1,
      taskTags: 1,
      checklistItems: 1,
      habits: 1,
      habitLogs: 2,
      focusSessions: 1,
    });
  });

  // 4. Happy path: Full round-trip export -> fresh DB -> restoreWorkspaceJson preserves all entities
  it('Full round-trip: exports and restores subtasks, tags, checklists, habit freezes, focus sessions & settings into fresh DB', async () => {
    const sample = populateSampleWorkspace(db);
    const rawBackup = exportWorkspaceJson(db, '1.0.0', FIXED_NOW);

    const fresh = await createMigratedTestDb();
    try {
      const summary = restoreWorkspaceJson(fresh.db, rawBackup, FIXED_NOW + 5000);
      expect(summary.counts.tasks).toBe(2);
      expect(summary.counts.habits).toBe(1);
      expect(summary.counts.habitLogs).toBe(2);
      expect(summary.counts.focusSessions).toBe(1);

      const fProjectRepo = createProjectRepo(fresh.db);
      const fTaskRepo = createTaskRepo(fresh.db);
      const fTagRepo = createTagRepo(fresh.db);
      const fChecklistRepo = createChecklistRepo(fresh.db);
      const fHabitRepo = createHabitRepo(fresh.db);
      const fFocusRepo = createFocusRepo(fresh.db);
      const fSettingsRepo = createSettingsRepo(fresh.db);

      expect(fProjectRepo.getById(sample.studyProj.id)?.name).toBe('GATE Prep');
      expect(fTaskRepo.listSubtasks(sample.parentTask.id).map((s) => s.id)).toEqual([
        sample.subtask.id,
      ]);
      expect(fTagRepo.getTagsForTask(sample.parentTask.id).map((t) => t.name)).toEqual([
        'deep-work',
      ]);
      expect(fChecklistRepo.listByTask(sample.parentTask.id)).toHaveLength(1);
      expect(fHabitRepo.listLogsForHabit(sample.habit.id)).toEqual([
        { dateKey: '2026-12-12', status: 'done', count: 1 },
        { dateKey: '2026-12-13', status: 'freeze' },
      ]);
      expect(fFocusRepo.listAll()).toHaveLength(1);
      expect(fSettingsRepo.getPreferences().themeMode).toBe('dark');
    } finally {
      fresh.close();
    }
  });

  // 5. Happy path: restored tasks are immediately searchable via SearchRepo (FTS5 rebuild invoked post-restore)
  it('rebuilds search index post-restore so restored tasks are immediately searchable via SearchRepo', async () => {
    populateSampleWorkspace(db);
    const rawBackup = exportWorkspaceJson(db, '1.0.0', FIXED_NOW);

    const fresh = await createMigratedTestDb();
    try {
      const preTaskRepo = createTaskRepo(fresh.db);
      preTaskRepo.create({ title: 'Stale phantom task before restore' }, FIXED_NOW - 1000);

      const ftsSpy = jest.spyOn(ftsModule, 'ensureTasksFts');
      const restoreSummary = restoreWorkspaceJson(fresh.db, rawBackup, FIXED_NOW + 1000);
      expect(ftsSpy).toHaveBeenCalledWith(fresh.db);
      ftsSpy.mockRestore();

      const searchRepo = createSearchRepo(fresh.db);
      const staleHit = searchRepo.searchTasks({ query: 'phantom' }, FIXED_NOW);
      expect(staleHit.tasks).toHaveLength(0);

      const notesHit = searchRepo.searchTasks({ query: 'virtual memory' }, FIXED_NOW);
      expect(notesHit.usedFts5).toBe(restoreSummary.ftsRebuilt);
      expect(notesHit.tasks.map((t) => t.title)).toEqual([
        'Revise Operating Systems notes',
      ]);
    } finally {
      fresh.close();
    }
  });

  // 6. Happy path: restoring over an already-populated database replaces rows cleanly without collisions
  it('replaces existing populated rows cleanly on restore without PK or FK collisions', () => {
    const taskRepo = createTaskRepo(db);
    taskRepo.create({ title: 'Existing before restore' }, FIXED_NOW - 1000);
    const initialBackup = exportWorkspaceJson(db, '1.0.0', FIXED_NOW);

    // Mutate DB heavily with another project, task, and tag
    populateSampleWorkspace(db);
    expect(createTaskRepo(db).listToday(FIXED_NOW).length).toBeGreaterThanOrEqual(2);

    // Restore older snapshot over populated DB
    restoreWorkspaceJson(db, initialBackup, FIXED_NOW + 2000);
    const tasksAfter = createTaskRepo(db).listToday(FIXED_NOW);
    expect(tasksAfter.map((t) => t.title)).toEqual(['Existing before restore']);
  });

  // 7. Happy path: validateBackupPayload returns valid=true with exact summary counts
  it('returns valid=true and exact summary counts from validateBackupPayload', () => {
    populateSampleWorkspace(db);
    const rawBackup = exportWorkspaceJson(db, '1.0.0', FIXED_NOW);
    const result = validateBackupPayload(rawBackup);

    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.summary.projects).toBe(2);
      expect(result.summary.tasks).toBe(2);
      expect(result.summary.habits).toBe(1);
      expect(result.summary.focusSessions).toBe(1);
    }
  });

  // 8. Negative guardrail: FocusRepo rejects bad durations, inverted timestamps, and missing/deleted tasks
  it('rejects invalid durationSeconds, endedAt < startedAt, and missing or deleted taskId in FocusRepo', () => {
    const taskRepo = createTaskRepo(db);
    const focusRepo = createFocusRepo(db);
    const deletedTask = taskRepo.create({ title: 'Gone' }, FIXED_NOW);
    taskRepo.softDelete(deletedTask.id, FIXED_NOW + 10);

    expect(() =>
      focusRepo.logSession({
        startedAt: FIXED_NOW,
        endedAt: FIXED_NOW + 1000,
        durationSeconds: 0,
        completed: true,
      })
    ).toThrow();

    expect(() =>
      focusRepo.logSession({
        startedAt: FIXED_NOW + 5000,
        endedAt: FIXED_NOW,
        durationSeconds: 60,
        completed: true,
      })
    ).toThrow('endedAt must be greater than or equal to startedAt');

    expect(() =>
      focusRepo.logSession({
        taskId: 'non-existent-task',
        startedAt: FIXED_NOW,
        endedAt: FIXED_NOW + 60_000,
        durationSeconds: 60,
        completed: true,
      })
    ).toThrow('Task not found');

    expect(() =>
      focusRepo.logSession({
        taskId: deletedTask.id,
        startedAt: FIXED_NOW,
        endedAt: FIXED_NOW + 60_000,
        durationSeconds: 60,
        completed: true,
      })
    ).toThrow('Task not found');
  });

  // 9. Negative guardrail: validateBackupPayload rejects malformed JSON and unsupported schemaVersion
  it('rejects malformed JSON strings and unsupported schemaVersion numbers', () => {
    const malformed = validateBackupPayload('{ not valid json');
    expect(malformed.valid).toBe(false);

    const wrongVersion = validateBackupPayload(
      JSON.stringify({ schemaVersion: 99, appVersion: '1.0.0', exportedAt: FIXED_NOW, data: {} })
    );
    expect(wrongVersion.valid).toBe(false);
    if (!wrongVersion.valid) {
      expect(wrongVersion.errors.join(' ')).toContain('schemaVersion');
    }
  });

  // 10. Negative guardrail: rejects missing Inbox project and broken projectId / habitId FKs
  it('rejects backups missing default Inbox project or containing dangling projectId / habitId FKs', () => {
    populateSampleWorkspace(db);
    const baseObj = JSON.parse(exportWorkspaceJson(db, '1.0.0', FIXED_NOW));

    // Missing Inbox
    const noInbox = structuredClone(baseObj);
    noInbox.data.projects = noInbox.data.projects.filter(
      (p: { id: string }) => p.id !== DEFAULT_INBOX_PROJECT_ID
    );
    const resNoInbox = validateBackupPayload(JSON.stringify(noInbox));
    expect(resNoInbox.valid).toBe(false);

    // Broken task.projectId
    const badTaskProj = structuredClone(baseObj);
    badTaskProj.data.tasks[0].projectId = 'missing-proj-id';
    const resBadTaskProj = validateBackupPayload(JSON.stringify(badTaskProj));
    expect(resBadTaskProj.valid).toBe(false);

    // Broken habitLogs.habitId
    const badHabitLog = structuredClone(baseObj);
    badHabitLog.data.habitLogs[0].habitId = 'missing-habit-id';
    const resBadHabitLog = validateBackupPayload(JSON.stringify(badHabitLog));
    expect(resBadHabitLog.valid).toBe(false);
  });

  // 11. Negative guardrail: rejects illegal 3rd-level subtask nesting inside backups
  it('rejects backups containing illegal 3rd-level subtask nesting', () => {
    const sample = populateSampleWorkspace(db);
    const parsed = JSON.parse(exportWorkspaceJson(db, '1.0.0', FIXED_NOW));

    // Add level-3 child pointing to level-2 subtask
    parsed.data.tasks.push({
      id: 'sub-level-3',
      title: 'Illegal grandchild',
      notes: null,
      projectId: sample.studyProj.id,
      dueAt: null,
      hasTime: false,
      priority: 0,
      status: 'todo',
      completedAt: null,
      isPinned: false,
      parentId: sample.subtask.id,
      sortOrder: 0,
      repeatRule: null,
      repeatEndAt: null,
      reminderOffsetMin: null,
      locationId: null,
      createdAt: FIXED_NOW,
      updatedAt: FIXED_NOW,
      deletedAt: null,
      syncState: 'dirty',
    });

    const result = validateBackupPayload(JSON.stringify(parsed));
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.errors.join(' ')).toContain('2-level');
    }
  });

  // 12. Atomicity guardrail: corrupt restore throws AND leaves existing SQLite rows 100% intact
  it('throws on corrupt backup in restoreWorkspaceJson and leaves existing DB rows 100% intact', () => {
    const taskRepo = createTaskRepo(db);
    const existing = taskRepo.create({ title: 'Preserve me safely' }, FIXED_NOW);
    const validRaw = exportWorkspaceJson(db, '1.0.0', FIXED_NOW);
    const corrupted = JSON.parse(validRaw);
    corrupted.data.tasks[0].projectId = 'non-existent-project';

    expect(() =>
      restoreWorkspaceJson(db, JSON.stringify(corrupted), FIXED_NOW + 1000)
    ).toThrow('Invalid backup payload');

    // Original task & projects remain untouched
    expect(taskRepo.getById(existing.id)?.title).toBe('Preserve me safely');
    expect(createProjectRepo(db).getById(DEFAULT_INBOX_PROJECT_ID)).toBeDefined();
  });
});
