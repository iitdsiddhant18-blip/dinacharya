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
import {
  computeMoveSortOrder,
  SORT_ORDER_STEP,
} from '@/utils/sort-order';

const FIXED_NOW = new Date(2026, 10, 28, 14, 0, 0, 0).getTime();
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
  return { db, close: () => sqlDb.close() };
}

describe('Part 2a-i: Projects, Tags, 2-Level Subtasks, Checklists & Fractional Reorder (real SQLite)', () => {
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

  // 1. Happy path: Project create, update, archive, unarchive
  it('creates, updates, archives, and unarchives custom projects', () => {
    const projectRepo = createProjectRepo(db);
    const study = projectRepo.create(
      { name: '  BMSIT Sem 3  ', color: '#74B49B', icon: 'book-open' },
      FIXED_NOW
    );
    expect(study.name).toBe('BMSIT Sem 3');

    const renamed = projectRepo.update(
      study.id,
      { name: 'DSA & OS Prep', color: '#FF5D22' },
      FIXED_NOW + 1000
    );
    expect(renamed.name).toBe('DSA & OS Prep');
    expect(renamed.color).toBe('#FF5D22');

    projectRepo.archive(study.id, FIXED_NOW + 2000);
    expect(projectRepo.listActive().map((p) => p.id)).toEqual([DEFAULT_INBOX_PROJECT_ID]);
    expect(projectRepo.listArchived().map((p) => p.id)).toEqual([study.id]);

    projectRepo.unarchive(study.id, FIXED_NOW + 3000);
    expect(projectRepo.listActive().map((p) => p.id)).toContain(study.id);
    expect(projectRepo.listArchived()).toHaveLength(0);
  });

  // 2. Happy path: soft-deleting a custom project safely reassigns tasks to Inbox
  it('reassigns active tasks to Inbox when soft-deleting a custom project', () => {
    const projectRepo = createProjectRepo(db);
    const taskRepo = createTaskRepo(db);

    const work = projectRepo.create(
      { name: 'Side Project', color: '#7D8871', icon: 'code' },
      FIXED_NOW
    );
    const task = taskRepo.create(
      { title: 'Write unit tests', projectId: work.id },
      FIXED_NOW
    );

    projectRepo.softDelete(work.id, FIXED_NOW + 1000);

    expect(projectRepo.getById(work.id)).toBeUndefined();
    const reloaded = taskRepo.getById(task.id);
    expect(reloaded?.projectId).toBe(DEFAULT_INBOX_PROJECT_ID);
  });

  // 3. Happy path: Tag CRUD + transactional M:N task_tags replacement
  it('creates tags, attaches multiple tags to a task, and replaces tag sets cleanly', () => {
    const tagRepo = createTagRepo(db);
    const taskRepo = createTaskRepo(db);

    const deepWork = tagRepo.create({ name: 'Deep Work', color: '#74B49B' }, FIXED_NOW);
    const college = tagRepo.create({ name: 'College', color: '#FF5D22' }, FIXED_NOW + 1);
    const task = taskRepo.create({ title: 'Study graphs' }, FIXED_NOW);

    const attached = tagRepo.setTaskTags(task.id, [deepWork.id, college.id], FIXED_NOW + 10);
    expect(attached.map((t) => t.name)).toEqual(['College', 'Deep Work']);

    const replaced = tagRepo.setTaskTags(task.id, [college.id], FIXED_NOW + 20);
    expect(replaced.map((t) => t.id)).toEqual([college.id]);

    tagRepo.softDelete(college.id, FIXED_NOW + 30);
    expect(tagRepo.getTagsForTask(task.id)).toHaveLength(0);
  });

  // 4. Happy path: Checklist CRUD, toggle, and progress calculation
  it('manages checklist items and computes accurate done/total progress', () => {
    const taskRepo = createTaskRepo(db);
    const checklistRepo = createChecklistRepo(db);

    const task = taskRepo.create({ title: 'Pack bag' }, FIXED_NOW);
    const item1 = checklistRepo.create({ taskId: task.id, text: 'Charger' }, FIXED_NOW);
    const item2 = checklistRepo.create({ taskId: task.id, text: 'ID Card' }, FIXED_NOW + 1);
    const item3 = checklistRepo.create({ taskId: task.id, text: 'Water bottle' }, FIXED_NOW + 2);

    checklistRepo.toggleDone(item1.id, FIXED_NOW + 10);
    checklistRepo.updateText(item2.id, 'College ID Card', FIXED_NOW + 11);
    checklistRepo.softDelete(item3.id, FIXED_NOW + 12);

    const remaining = checklistRepo.listByTask(task.id);
    expect(remaining.map((c) => c.text)).toEqual(['Charger', 'College ID Card']);
    expect(checklistRepo.getProgressForTask(task.id)).toEqual({ done: 1, total: 2 });
  });

  // 5. Happy path: 2-level subtasks inherit projectId & track allDone
  it('creates 2-level subtasks inheriting parent projectId and tracks subtask completion progress', () => {
    const projectRepo = createProjectRepo(db);
    const taskRepo = createTaskRepo(db);

    const project = projectRepo.create(
      { name: 'Exam Prep', color: '#74B49B', icon: 'book-open' },
      FIXED_NOW
    );
    const parent = taskRepo.create(
      { title: 'Revise OS', projectId: project.id },
      FIXED_NOW
    );
    const sub1 = taskRepo.create({ title: 'CPU Scheduling', parentId: parent.id }, FIXED_NOW + 1);
    const sub2 = taskRepo.create({ title: 'Deadlocks', parentId: parent.id }, FIXED_NOW + 2);

    expect(sub1.projectId).toBe(project.id);
    expect(taskRepo.listSubtasks(parent.id).map((s) => s.id)).toEqual([sub1.id, sub2.id]);
    expect(taskRepo.getSubtaskProgress(parent.id)).toEqual({ done: 0, total: 2, allDone: false });

    taskRepo.toggleDone(sub1.id, FIXED_NOW + 10);
    taskRepo.toggleDone(sub2.id, FIXED_NOW + 20);
    expect(taskRepo.getSubtaskProgress(parent.id)).toEqual({ done: 2, total: 2, allDone: true });
  });

  // 6. Happy path: togglePin flips isPinned & updates sync metadata
  it('toggles isPinned both ways on a task', () => {
    const taskRepo = createTaskRepo(db);
    const task = taskRepo.create({ title: 'Call mentor' }, FIXED_NOW);
    expect(task.isPinned).toBe(false);

    const pinned = taskRepo.togglePin(task.id, FIXED_NOW + 100);
    expect(pinned.isPinned).toBe(true);
    expect(pinned.updatedAt).toBe(FIXED_NOW + 100);

    const unpinned = taskRepo.togglePin(task.id, FIXED_NOW + 200);
    expect(unpinned.isPinned).toBe(false);
  });

  // 7. Happy path: fractional midpoint updates ONLY 1 row on reorder
  it('reorders a task using fractional midpoint while updating only 1 SQLite row', () => {
    const taskRepo = createTaskRepo(db);
    const t1 = taskRepo.create({ title: 'First', sortOrder: 1000 }, FIXED_NOW);
    const t2 = taskRepo.create({ title: 'Second', sortOrder: 2000 }, FIXED_NOW + 1);
    const t3 = taskRepo.create({ title: 'Third', sortOrder: 3000 }, FIXED_NOW + 2);

    // Move Third (index 2) between First and Second (index 1) -> midpoint 1500
    const res = taskRepo.reorderInList([t1.id, t2.id, t3.id], 2, 1, FIXED_NOW + 50);
    expect(res.rebalanced).toBe(false);
    expect(res.updatedRows).toBe(1);
    expect(res.sortOrder).toBe(1500);

    const ordered = taskRepo.listByProject(DEFAULT_INBOX_PROJECT_ID);
    expect(ordered.map((t) => t.id)).toEqual([t1.id, t3.id, t2.id]);
  });

  // 8. Happy path: listByProject isolates project top-level tasks and respects pinned -> sortOrder
  it('lists top-level project tasks ordered by pinned first then sortOrder ascending', () => {
    const projectRepo = createProjectRepo(db);
    const taskRepo = createTaskRepo(db);

    const proj = projectRepo.create({ name: 'Fitness', color: '#FF5D22', icon: 'dumbbell' }, FIXED_NOW);
    const later = taskRepo.create({ title: 'Pull day', projectId: proj.id, sortOrder: 2000 }, FIXED_NOW);
    const earlier = taskRepo.create({ title: 'Push day', projectId: proj.id, sortOrder: 1000 }, FIXED_NOW);
    const pinned = taskRepo.create(
      { title: 'Track protein', projectId: proj.id, sortOrder: 3000, isPinned: true },
      FIXED_NOW
    );
    // Add a subtask and an unrelated Inbox task to confirm neither leaks
    taskRepo.create({ title: 'Warmup sets', parentId: earlier.id }, FIXED_NOW);
    taskRepo.create({ title: 'Inbox item', projectId: DEFAULT_INBOX_PROJECT_ID }, FIXED_NOW);

    expect(taskRepo.listByProject(proj.id).map((t) => t.id)).toEqual([
      pinned.id,
      earlier.id,
      later.id,
    ]);
  });

  // 9. Negative guardrail: Inbox cannot be archived or deleted
  it('blocks archiving and deleting the default Inbox project', () => {
    const projectRepo = createProjectRepo(db);
    expect(() => projectRepo.archive(DEFAULT_INBOX_PROJECT_ID, FIXED_NOW)).toThrow(
      'Cannot archive the default Inbox project'
    );
    expect(() => projectRepo.softDelete(DEFAULT_INBOX_PROJECT_ID, FIXED_NOW)).toThrow(
      'Cannot delete the default Inbox project'
    );
  });

  // 10. Negative guardrail: TagRepo rejects empty names and case-insensitive duplicates
  it('rejects empty tag names and case-insensitive duplicate active tag names', () => {
    const tagRepo = createTagRepo(db);
    expect(() => tagRepo.create({ name: '   ', color: '#74B49B' }, FIXED_NOW)).toThrow(
      'Tag name is required'
    );

    tagRepo.create({ name: 'Work', color: '#74B49B' }, FIXED_NOW);
    expect(() => tagRepo.create({ name: 'work', color: '#FF5D22' }, FIXED_NOW + 1)).toThrow(
      'A tag with this name already exists'
    );
  });

  // 11. Negative guardrail: blocks 3rd-level subtask nesting
  it('strictly enforces 2-level subtask limit by rejecting 3rd-level nesting', () => {
    const taskRepo = createTaskRepo(db);
    const root = taskRepo.create({ title: 'Root task' }, FIXED_NOW);
    const child = taskRepo.create({ title: 'Level 2 subtask', parentId: root.id }, FIXED_NOW + 1);

    expect(() =>
      taskRepo.create({ title: 'Illegal level 3', parentId: child.id }, FIXED_NOW + 2)
    ).toThrow('Subtasks cannot be nested more than two levels deep');
  });

  // 12. Negative guardrail: blocks self-parenting and demoting a parent with active subtasks
  it('blocks self-parenting and prevents converting a task with subtasks into a subtask', () => {
    const taskRepo = createTaskRepo(db);
    const parent = taskRepo.create({ id: 'parent-1', title: 'Parent' }, FIXED_NOW);
    const otherRoot = taskRepo.create({ id: 'root-2', title: 'Other root' }, FIXED_NOW + 1);
    taskRepo.create({ title: 'Child', parentId: parent.id }, FIXED_NOW + 2);

    expect(() => taskRepo.update(parent.id, { parentId: parent.id }, FIXED_NOW + 3)).toThrow(
      'A task cannot be its own parent'
    );
    expect(() => taskRepo.update(parent.id, { parentId: otherRoot.id }, FIXED_NOW + 4)).toThrow(
      'Cannot convert a task with subtasks into a subtask'
    );
  });

  // 13. Negative guardrail: subtasks never leak into flat top-level feeds
  it('excludes subtasks from top-level today, overdue, upcoming, and completed feeds', () => {
    const taskRepo = createTaskRepo(db);
    const parent = taskRepo.create({ title: 'Main project milestone' }, FIXED_NOW);
    const subOverdue = taskRepo.create(
      { title: 'Sub overdue', parentId: parent.id, dueAt: FIXED_NOW - ONE_HOUR },
      FIXED_NOW + 1
    );
    const subUpcoming = taskRepo.create(
      { title: 'Sub upcoming', parentId: parent.id, dueAt: FIXED_NOW + 2 * ONE_DAY },
      FIXED_NOW + 2
    );
    taskRepo.toggleDone(subOverdue.id, FIXED_NOW + 3);

    expect(taskRepo.listToday(FIXED_NOW).map((t) => t.id)).toEqual([parent.id]);
    expect(taskRepo.listOverdue(FIXED_NOW)).toHaveLength(0);
    expect(taskRepo.listUpcoming(FIXED_NOW, 30)).toHaveLength(0);
    expect(taskRepo.listCompleted()).toHaveLength(0);
    expect(taskRepo.listSubtasks(parent.id).map((t) => t.id)).toEqual([
      subOverdue.id,
      subUpcoming.id,
    ]);
  });

  // 14. Negative guardrail: setTaskTags rejects missing or soft-deleted tasks
  it('rejects assigning tags to non-existent or soft-deleted tasks', () => {
    const tagRepo = createTagRepo(db);
    const taskRepo = createTaskRepo(db);

    const tag = tagRepo.create({ name: 'Urgent', color: '#FF5D22' }, FIXED_NOW);
    const task = taskRepo.create({ title: 'Soon deleted' }, FIXED_NOW);
    taskRepo.softDelete(task.id, FIXED_NOW + 10);

    expect(() => tagRepo.setTaskTags('missing-id', [tag.id], FIXED_NOW + 20)).toThrow(
      'Task not found'
    );
    expect(() => tagRepo.setTaskTags(task.id, [tag.id], FIXED_NOW + 20)).toThrow(
      'Task not found'
    );
  });

  // 15. Boundary guardrail: colliding/tiny fractional gaps auto-rebalance cleanly in one transaction
  it('auto-rebalances sortOrder across all rows when neighbor gap shrinks below threshold', () => {
    const taskRepo = createTaskRepo(db);
    // Identical sortOrder simulates timestamp collision / exhausted midpoint precision
    const a = taskRepo.create({ title: 'A', sortOrder: 1000 }, FIXED_NOW);
    const b = taskRepo.create({ title: 'B', sortOrder: 1000 }, FIXED_NOW);
    const c = taskRepo.create({ title: 'C', sortOrder: 1000 }, FIXED_NOW);

    const preview = computeMoveSortOrder([1000, 1000, 1000], 2, 1);
    expect(preview.needsRebalance).toBe(true);

    const res = taskRepo.reorderInList([a.id, b.id, c.id], 2, 1, FIXED_NOW + 50);
    expect(res.rebalanced).toBe(true);
    expect(res.updatedRows).toBe(3);

    const ordered = taskRepo.listByProject(DEFAULT_INBOX_PROJECT_ID);
    expect(ordered.map((t) => t.id)).toEqual([a.id, c.id, b.id]);
    expect(ordered.map((t) => t.sortOrder)).toEqual([
      SORT_ORDER_STEP,
      SORT_ORDER_STEP * 2,
      SORT_ORDER_STEP * 3,
    ]);
  });

  // 16. Negative guardrail: ChecklistRepo rejects empty text and missing task IDs
  it('rejects empty checklist text and attaching checklist items to missing tasks', () => {
    const taskRepo = createTaskRepo(db);
    const checklistRepo = createChecklistRepo(db);
    const task = taskRepo.create({ title: 'Valid parent' }, FIXED_NOW);

    expect(() => checklistRepo.create({ taskId: task.id, text: '   ' }, FIXED_NOW)).toThrow(
      'Checklist item text cannot be empty'
    );
    expect(() =>
      checklistRepo.create({ taskId: 'missing-task-id', text: 'Orphan item' }, FIXED_NOW)
    ).toThrow('Task not found');
  });
});
