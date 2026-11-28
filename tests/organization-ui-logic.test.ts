/**
 * @jest-environment node
 */
import fs from 'node:fs';
import path from 'node:path';
import type { TaskRecord } from '@/db/types';
import {
  checklistItemSchema,
  projectFormSchema,
  tagFormSchema,
} from '@/utils/organization';
import {
  filterTopLevelTasks,
  shouldPromptParentCompletion,
  splitPinnedTasks,
} from '@/utils/task-sections';

const FIXED_NOW = new Date(2026, 10, 29, 9, 0, 0, 0).getTime();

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

function walkFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else if (full.endsWith('.ts') || full.endsWith('.tsx')) out.push(full);
  }
  return out;
}

describe('Part 2a-ii: Organization UI helpers, form schemas & architectural guardrails', () => {
  // 1. Happy path: filters subtasks out of top-level feeds cleanly
  it('excludes subtasks from top-level task lists via filterTopLevelTasks', () => {
    const parent = makeTask({ id: 'p1', title: 'Parent task' });
    const sub = makeTask({ id: 's1', title: 'Child subtask', parentId: 'p1' });
    const solo = makeTask({ id: 'p2', title: 'Solo task' });

    const top = filterTopLevelTasks([parent, sub, solo]);
    expect(top.map((t) => t.id)).toEqual(['p1', 'p2']);
  });

  // 2. Happy path: splits pinned and unpinned tasks while preserving relative order
  it('splits pinned and unpinned tasks preserving order inside each group', () => {
    const a = makeTask({ id: 'a', title: 'A', isPinned: false });
    const b = makeTask({ id: 'b', title: 'B', isPinned: true });
    const c = makeTask({ id: 'c', title: 'C', isPinned: false });
    const d = makeTask({ id: 'd', title: 'D', isPinned: true });

    const { pinned, unpinned } = splitPinnedTasks([a, b, c, d]);
    expect(pinned.map((t) => t.id)).toEqual(['b', 'd']);
    expect(unpinned.map((t) => t.id)).toEqual(['a', 'c']);
  });

  // 3. Happy path: parent completion prompt fires ONLY when all subtasks done & parent still open
  it('prompts parent completion when parent is todo and all subtasks are done', () => {
    expect(shouldPromptParentCompletion('todo', 3, 3)).toBe(true);
    expect(shouldPromptParentCompletion('todo', 1, 1)).toBe(true);
  });

  // 4. Happy path: organization Zod schemas trim valid project, tag, and checklist inputs
  it('validates and trims valid project, tag, and checklist payloads', () => {
    const proj = projectFormSchema.parse({
      name: '  College  ',
      color: '#74B49B',
      icon: 'book-open',
    });
    const tag = tagFormSchema.parse({ name: '  Focus  ', color: '#FF5D22' });
    const item = checklistItemSchema.parse({ text: '  Bring notebook  ' });

    expect(proj.name).toBe('College');
    expect(tag.name).toBe('Focus');
    expect(item.text).toBe('Bring notebook');
  });

  // 5. Negative guardrail: parent completion prompt does NOT fire for 0 subtasks, partial progress, or already-done parent
  it('does not prompt parent completion when 0 subtasks, incomplete subtasks, or parent already done', () => {
    expect(shouldPromptParentCompletion('todo', 0, 0)).toBe(false);
    expect(shouldPromptParentCompletion('todo', 2, 3)).toBe(false);
    expect(shouldPromptParentCompletion('done', 3, 3)).toBe(false);
  });

  // 6. Negative guardrail: projectFormSchema rejects invalid hex colors and >60-char names
  it('rejects malformed hex colors and oversized project names in projectFormSchema', () => {
    expect(
      projectFormSchema.safeParse({ name: 'Valid', color: 'green', icon: 'folder' }).success
    ).toBe(false);
    expect(
      projectFormSchema.safeParse({ name: 'a'.repeat(61), color: '#74B49B', icon: 'folder' }).success
    ).toBe(false);
  });

  // 7. Negative guardrail: tagFormSchema & checklistItemSchema reject empty or oversized strings
  it('rejects empty or oversized tag names and checklist texts', () => {
    expect(tagFormSchema.safeParse({ name: '   ', color: '#FF5D22' }).success).toBe(false);
    expect(tagFormSchema.safeParse({ name: 'x'.repeat(41), color: '#FF5D22' }).success).toBe(false);
    expect(checklistItemSchema.safeParse({ text: '   ' }).success).toBe(false);
    expect(checklistItemSchema.safeParse({ text: 'x'.repeat(161) }).success).toBe(false);
  });

  // 8. Negative guardrail: UI architectural boundaries stay enforced across all new Part 2a-ii screens & components
  it('enforces zero direct @/db/(client|schema) imports and zero callback Pressable styles in UI files', () => {
    const root = process.cwd();
    const uiFiles = [
      ...walkFiles(path.join(root, 'src', 'app')),
      ...walkFiles(path.join(root, 'src', 'components')),
    ];
    const dbViolations: string[] = [];
    const callbackStyleViolations: string[] = [];

    for (const file of uiFiles) {
      const content = fs.readFileSync(file, 'utf8');
      if (/@\/db\/(client|schema)/.test(content)) {
        dbViolations.push(path.relative(root, file));
      }
      if (/style=\{\(\s*\{\s*pressed/.test(content)) {
        callbackStyleViolations.push(path.relative(root, file));
      }
    }

    expect(dbViolations).toEqual([]);
    expect(callbackStyleViolations).toEqual([]);
  });
});
