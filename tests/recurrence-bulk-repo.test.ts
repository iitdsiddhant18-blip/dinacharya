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
import { createChecklistRepo } from '@/repositories/checklist-repo';
import { createProjectRepo } from '@/repositories/project-repo';
import { createTagRepo } from '@/repositories/tag-repo';
import { createTaskRepo } from '@/repositories/task-repo';
import { formatStoredRepeatRule } from '@/services/recurrence-service';

const FIXED_NOW = new Date(2026, 10, 29, 10, 0, 0, 0).getTime();
const ONE_DAY = 24 * 60 * 60 * 1000;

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

describe('Part 3a-i: Complete-to-spawn-next recurrence & transactional bulk ops (real SQLite)', () => {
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

  // 1. Happy path: completing recurring task spawns next occurrence with cloned tags & reset checklist
  it('spawns next occurrence atomically when completing a recurring task, cloning tags and resetting checklist', () => {
    const taskRepo = createTaskRepo(db);
    const tagRepo = createTagRepo(db);
    const checklistRepo = createChecklistRepo(db);

    const tag = tagRepo.create({ name: 'Routine', color: '#74B49B' }, FIXED_NOW);
    const due = new Date(2026, 10, 29, 8, 0, 0, 0).getTime();
    const task = taskRepo.create(
      {
        title: 'Morning review',
        dueAt: due,
        hasTime: true,
        priority: 2,
        repeatRule: 'FREQ=DAILY;INTERVAL=1',
      },
      FIXED_NOW
    );
    tagRepo.setTaskTags(task.id, [tag.id], FIXED_NOW);
    const item = checklistRepo.create({ taskId: task.id, text: 'Check calendar' }, FIXED_NOW);
    checklistRepo.toggleDone(item.id, FIXED_NOW + 10);

    const { task: completed, spawnedNext } = taskRepo.completeTask(task.id, FIXED_NOW + 100);
    expect(completed.status).toBe('done');
    expect(spawnedNext).not.toBeNull();
    expect(spawnedNext!.id).not.toBe(task.id);
    expect(spawnedNext!.status).toBe('todo');
    expect(spawnedNext!.dueAt).toBe(new Date(2026, 10, 30, 8, 0, 0, 0).getTime());

    // Verify tags cloned & checklist reset to unchecked
    expect(tagRepo.getTagsForTask(spawnedNext!.id).map((t) => t.id)).toEqual([tag.id]);
    const clonedChecklist = checklistRepo.listByTask(spawnedNext!.id);
    expect(clonedChecklist).toHaveLength(1);
    expect(clonedChecklist[0].text).toBe('Check calendar');
    expect(clonedChecklist[0].isDone).toBe(false);
  });

  // 2. Happy path: completion-date recurrence spawns relative to completion date
  it('spawns completion-mode recurring task relative to completion date', () => {
    const taskRepo = createTaskRepo(db);
    const dueNov20 = new Date(2026, 10, 20, 23, 59, 59, 999).getTime();
    const completedNov29 = FIXED_NOW;
    const rule = formatStoredRepeatRule('FREQ=DAILY;INTERVAL=3', 'completion');

    const task = taskRepo.create(
      { title: 'Water plants', dueAt: dueNov20, hasTime: false, repeatRule: rule },
      FIXED_NOW
    );

    const { spawnedNext } = taskRepo.completeTask(task.id, completedNov29);
    expect(spawnedNext).not.toBeNull();
    expect(spawnedNext!.dueAt).toBe(new Date(2026, 11, 2, 23, 59, 59, 999).getTime());
  });

  // 3. Happy path: stops spawning once repeatEndAt is reached
  it('does not spawn a new occurrence when next dueAt exceeds repeatEndAt', () => {
    const taskRepo = createTaskRepo(db);
    const due = new Date(2026, 10, 29, 23, 59, 59, 999).getTime();
    const task = taskRepo.create(
      {
        title: 'Final sprint day',
        dueAt: due,
        hasTime: false,
        repeatRule: 'FREQ=DAILY;INTERVAL=1',
        repeatEndAt: due,
      },
      FIXED_NOW
    );

    const { task: completed, spawnedNext } = taskRepo.completeTask(task.id, FIXED_NOW + 100);
    expect(completed.status).toBe('done');
    expect(spawnedNext).toBeNull();
    expect(taskRepo.listAllActive()).toHaveLength(1);
  });

  // 4. Happy path: bulkComplete marks multiple tasks done and spawns recurring ones in one transaction
  it('completes multiple tasks and spawns recurring successors in a single bulkComplete transaction', () => {
    const taskRepo = createTaskRepo(db);
    const t1 = taskRepo.create({ title: 'One-off A' }, FIXED_NOW);
    const t2 = taskRepo.create(
      {
        title: 'Recurring B',
        dueAt: new Date(2026, 10, 29, 23, 59, 59, 999).getTime(),
        repeatRule: 'FREQ=DAILY;INTERVAL=1',
      },
      FIXED_NOW + 1
    );

    const res = taskRepo.bulkComplete([t1.id, t2.id], FIXED_NOW + 50);
    expect(res).toEqual({ completedCount: 2, spawnedCount: 1 });
    expect(taskRepo.listCompleted()).toHaveLength(2);
    expect(taskRepo.listUpcoming(FIXED_NOW, 7)).toHaveLength(1);
  });

  // 5. Happy path: bulkMoveProject, bulkSetPriority, and bulkAddTag update all selected rows
  it('moves projects, updates priority, and attaches tags in bulk transactions', () => {
    const projectRepo = createProjectRepo(db);
    const tagRepo = createTagRepo(db);
    const taskRepo = createTaskRepo(db);

    const work = projectRepo.create({ name: 'Work', color: '#7D8871', icon: 'briefcase' }, FIXED_NOW);
    const tag = tagRepo.create({ name: 'Sprint', color: '#FF5D22' }, FIXED_NOW);
    const a = taskRepo.create({ title: 'Task A' }, FIXED_NOW);
    const b = taskRepo.create({ title: 'Task B' }, FIXED_NOW + 1);

    expect(taskRepo.bulkMoveProject([a.id, b.id], work.id, FIXED_NOW + 10)).toBe(2);
    expect(taskRepo.bulkSetPriority([a.id, b.id], 3, FIXED_NOW + 20)).toBe(2);
    expect(taskRepo.bulkAddTag([a.id, b.id], tag.id, FIXED_NOW + 30)).toBe(2);

    expect(taskRepo.listByProject(work.id)).toHaveLength(2);
    expect(taskRepo.getById(a.id)?.priority).toBe(3);
    expect(taskRepo.getById(b.id)?.priority).toBe(3);
    expect(tagRepo.getTagsForTask(a.id).map((t) => t.id)).toEqual([tag.id]);
    expect(tagRepo.getTagsForTask(b.id).map((t) => t.id)).toEqual([tag.id]);
  });

  // 6. Happy path: bulkSoftDelete moves all selected tasks to Trash cleanly
  it('soft-deletes multiple selected tasks to Trash in one transaction', () => {
    const taskRepo = createTaskRepo(db);
    const keep = taskRepo.create({ title: 'Keep' }, FIXED_NOW);
    const d1 = taskRepo.create({ title: 'Delete 1' }, FIXED_NOW + 1);
    const d2 = taskRepo.create({ title: 'Delete 2' }, FIXED_NOW + 2);

    const count = taskRepo.bulkSoftDelete([d1.id, d2.id], FIXED_NOW + 10);
    expect(count).toBe(2);
    expect(taskRepo.listToday(FIXED_NOW).map((t) => t.id)).toEqual([keep.id]);
    expect(taskRepo.listTrash()).toHaveLength(2);
  });

  // 7. Negative guardrail: reopening a completed recurring task does NOT spawn a duplicate
  it('never spawns duplicate tasks when reopening a completed recurring task', () => {
    const taskRepo = createTaskRepo(db);
    const due = new Date(2026, 10, 29, 23, 59, 59, 999).getTime();
    const task = taskRepo.create(
      { title: 'Daily stretch', dueAt: due, repeatRule: 'FREQ=DAILY;INTERVAL=1' },
      FIXED_NOW
    );

    taskRepo.toggleDone(task.id, FIXED_NOW + 10); // done + spawns 1 next -> total 2 rows
    expect(taskRepo.listAllActive()).toHaveLength(2);

    const reopened = taskRepo.toggleDone(task.id, FIXED_NOW + 20); // done -> todo (no spawn)
    expect(reopened.status).toBe('todo');
    expect(taskRepo.listAllActive()).toHaveLength(2);
  });

  // 8. Negative guardrail: TaskRepo rejects malformed repeatRule strings on create and update
  it('rejects malformed repeatRule strings in TaskRepo.create and TaskRepo.update', () => {
    const taskRepo = createTaskRepo(db);
    expect(() =>
      taskRepo.create({ title: 'Bad rule', repeatRule: 'INVALID_RRULE' }, FIXED_NOW)
    ).toThrow();

    const valid = taskRepo.create({ title: 'Valid' }, FIXED_NOW);
    expect(() =>
      taskRepo.update(valid.id, { repeatRule: 'FREQ=NEVER' }, FIXED_NOW + 10)
    ).toThrow();
  });

  // 9. Negative guardrail: bulkMoveProject rejects missing or deleted project without modifying tasks
  it('rejects bulkMoveProject when target project does not exist or is soft-deleted', () => {
    const projectRepo = createProjectRepo(db);
    const taskRepo = createTaskRepo(db);

    const doomed = projectRepo.create({ name: 'Temp', color: '#74B49B', icon: 'folder' }, FIXED_NOW);
    projectRepo.softDelete(doomed.id, FIXED_NOW + 1);
    const t = taskRepo.create({ title: 'Inbox task' }, FIXED_NOW + 2);

    expect(() => taskRepo.bulkMoveProject([t.id], 'missing-project', FIXED_NOW + 10)).toThrow(
      'Project not found'
    );
    expect(() => taskRepo.bulkMoveProject([t.id], doomed.id, FIXED_NOW + 10)).toThrow(
      'Project not found'
    );
    expect(taskRepo.getById(t.id)?.projectId).toBe(DEFAULT_INBOX_PROJECT_ID);
  });

  // 10. Negative guardrail: bulkSetPriority rejects out-of-range priority without partial writes
  it('rejects out-of-range priority in bulkSetPriority leaving all tasks unchanged', () => {
    const taskRepo = createTaskRepo(db);
    const t1 = taskRepo.create({ title: 'One', priority: 1 }, FIXED_NOW);
    const t2 = taskRepo.create({ title: 'Two', priority: 2 }, FIXED_NOW + 1);

    expect(() => taskRepo.bulkSetPriority([t1.id, t2.id], 5, FIXED_NOW + 10)).toThrow(
      'Priority must be an integer between 0 and 3'
    );
    expect(taskRepo.getById(t1.id)?.priority).toBe(1);
    expect(taskRepo.getById(t2.id)?.priority).toBe(2);
  });

  // 11. Negative guardrail: bulkAddTag rejects missing/deleted tags and is idempotent on existing links
  it('rejects missing tags in bulkAddTag and succeeds idempotently when a task already has the tag', () => {
    const tagRepo = createTagRepo(db);
    const taskRepo = createTaskRepo(db);

    const tag = tagRepo.create({ name: 'Focus', color: '#74B49B' }, FIXED_NOW);
    const t1 = taskRepo.create({ title: 'Already tagged' }, FIXED_NOW);
    const t2 = taskRepo.create({ title: 'Untagged' }, FIXED_NOW + 1);
    tagRepo.setTaskTags(t1.id, [tag.id], FIXED_NOW + 2);

    expect(() => taskRepo.bulkAddTag([t1.id, t2.id], 'missing-tag', FIXED_NOW + 10)).toThrow(
      'Tag not found'
    );

    // Calling bulkAddTag when t1 already has the tag must succeed cleanly without PK error
    expect(taskRepo.bulkAddTag([t1.id, t2.id], tag.id, FIXED_NOW + 20)).toBe(2);
    expect(tagRepo.getTagsForTask(t1.id)).toHaveLength(1);
    expect(tagRepo.getTagsForTask(t2.id)).toHaveLength(1);
  });

  // 12. Negative guardrail: bulkComplete skips already-completed and soft-deleted tasks
  it('skips already-completed and soft-deleted tasks in bulkComplete without double-spawning', () => {
    const taskRepo = createTaskRepo(db);
    const done = taskRepo.create({ title: 'Already done' }, FIXED_NOW);
    taskRepo.toggleDone(done.id, FIXED_NOW + 1);
    const trashed = taskRepo.create({ title: 'In trash' }, FIXED_NOW + 2);
    taskRepo.softDelete(trashed.id, FIXED_NOW + 3);
    const open = taskRepo.create({ title: 'Open one' }, FIXED_NOW + 4);

    const res = taskRepo.bulkComplete([done.id, trashed.id, open.id], FIXED_NOW + 10);
    expect(res).toEqual({ completedCount: 1, spawnedCount: 0 });
    expect(taskRepo.listTrash()).toHaveLength(1);
  });
});

// Keep ONE_DAY reference clean if lint checks unused
void ONE_DAY;