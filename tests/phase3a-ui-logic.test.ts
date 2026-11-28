/**
 * @jest-environment node
 */
import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_INBOX_PROJECT_ID } from '@/db/seed';
import { ParserService } from '@/services/parser-service';
import { buildRepeatRuleFromSpec, formatRecurrenceSummary } from '@/services/recurrence-service';
import { useUiStore } from '@/stores/ui-store';
import {
  buildQuickAddPreviewChips,
  resolveQuickAddCreatePayload,
} from '@/utils/quick-add-helpers';

const FIXED_REF = new Date(2026, 10, 29, 10, 0, 0, 0).getTime();

const PROJECTS = [
  { id: 'inbox', name: 'Inbox' },
  { id: 'p-bills', name: 'Bills' },
];
const TAGS = [
  { id: 't-home', name: 'home' },
  { id: 't-urgent', name: 'urgent' },
];

function walkFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else if (full.endsWith('.ts') || full.endsWith('.tsx')) out.push(full);
  }
  return out;
}

describe('Part 3a-ii: Quick-Add helpers, multi-select store & Phase 3a architectural guardrails', () => {
  beforeEach(() => {
    useUiStore.getState().clearSelection();
  });

  // 1. Happy path: builds live preview chips for date, priority, repeat, project & tag
  it('builds live Quick-Add preview chips for parsed natural-language metadata', () => {
    const draft = ParserService.parse(
      'Pay rent every month 6pm !high #bills @home',
      { referenceMs: FIXED_REF, projects: PROJECTS, tags: TAGS }
    );
    const chips = buildQuickAddPreviewChips(draft, FIXED_REF);
    const kinds = chips.map((c) => c.kind);

    expect(kinds).toEqual(['date', 'priority', 'repeat', 'project', 'tag']);
    expect(chips.find((c) => c.kind === 'project')?.label).toBe('#bills');
    expect(chips.find((c) => c.kind === 'project')?.matched).toBe(true);
  });

  // 2. Happy path: resolves matched project, tags, priority & recurrence into TaskRepo create payload
  it('resolves a valid parsed draft into a clean TaskRepo create payload', () => {
    const draft = ParserService.parse(
      'Pay electricity tomorrow 8am !high #bills @urgent',
      { referenceMs: FIXED_REF, projects: PROJECTS, tags: TAGS }
    );
    const payload = resolveQuickAddCreatePayload(draft);

    expect(payload.taskInput.title).toBe('Pay electricity');
    expect(payload.taskInput.projectId).toBe('p-bills');
    expect(payload.taskInput.priority).toBe(3);
    expect(payload.taskInput.hasTime).toBe(true);
    expect(payload.tagIds).toEqual(['t-urgent']);
  });

  // 3. Happy path: custom builder rule formats cleanly for UI summaries
  it('round-trips custom recurrence builder rules into human-readable TaskCard labels', () => {
    const rule = buildRepeatRuleFromSpec({
      freq: 'monthly',
      interval: 1,
      mode: 'completion',
      monthlyKind: 'nthWeekday',
      nthWeekday: { nth: 2, weekday: 'TU' },
    });
    expect(formatRecurrenceSummary(rule)).toBe(
      'Monthly on the 2nd Tuesday (after completion)'
    );
  });

  // 4. Happy path: useUiStore multi-select flow (enter, toggle, selectAll, clear)
  it('manages multi-select state transitions cleanly in useUiStore', () => {
    const store = useUiStore.getState();
    store.enterSelectionMode('t1');
    expect(useUiStore.getState().selectionMode).toBe(true);
    expect(useUiStore.getState().selectedTaskIds).toEqual(['t1']);

    useUiStore.getState().toggleTaskSelection('t2');
    expect(useUiStore.getState().selectedTaskIds).toEqual(['t1', 't2']);

    useUiStore.getState().selectAllTasks(['t1', 't2', 't3', 't3']);
    expect(useUiStore.getState().selectedTaskIds).toEqual(['t1', 't2', 't3']);

    useUiStore.getState().clearSelection();
    expect(useUiStore.getState().selectionMode).toBe(false);
    expect(useUiStore.getState().selectedTaskIds).toEqual([]);
  });

  // 5. Negative guardrail: Quick-Add rejects empty or metadata-only drafts
  it('throws when attempting to create a task from an empty or metadata-only Quick-Add draft', () => {
    const badDraft = ParserService.parse('tomorrow 6pm !high #bills', {
      referenceMs: FIXED_REF,
      projects: PROJECTS,
      tags: TAGS,
    });
    expect(() => resolveQuickAddCreatePayload(badDraft)).toThrow(
      'Enter a task title before adding'
    );
  });

  // 6. Negative guardrail: unknown #project safely falls back to fallbackProjectId (Inbox)
  it('falls back to Inbox when Quick-Add #project does not match an existing project', () => {
    const draft = ParserService.parse('Buy notebooks #nonexistent', {
      referenceMs: FIXED_REF,
      projects: PROJECTS,
      tags: TAGS,
    });
    const chips = buildQuickAddPreviewChips(draft, FIXED_REF);
    expect(chips.find((c) => c.kind === 'project')?.label).toBe('#nonexistent (Inbox)');
    expect(chips.find((c) => c.kind === 'project')?.matched).toBe(false);

    const payload = resolveQuickAddCreatePayload(draft, DEFAULT_INBOX_PROJECT_ID);
    expect(payload.taskInput.projectId).toBe(DEFAULT_INBOX_PROJECT_ID);
  });

  // 7. Negative guardrail: deselecting the final selected task exits selectionMode automatically
  it('exits selectionMode automatically when the last selected task is deselected', () => {
    useUiStore.getState().enterSelectionMode('only-task');
    expect(useUiStore.getState().selectionMode).toBe(true);

    useUiStore.getState().toggleTaskSelection('only-task');
    expect(useUiStore.getState().selectedTaskIds).toEqual([]);
    expect(useUiStore.getState().selectionMode).toBe(false);
  });

  // 8. Architectural guardrail: zero direct DB imports, zero @react-navigation/* & zero callback Pressable styles in UI
  it('enforces all UI architectural guardrails across src/app and src/components', () => {
    const root = process.cwd();
    const uiFiles = [
      ...walkFiles(path.join(root, 'src', 'app')),
      ...walkFiles(path.join(root, 'src', 'components')),
    ];
    const violations: string[] = [];

    for (const file of uiFiles) {
      const content = fs.readFileSync(file, 'utf8');
      if (
        /@\/db\/(client|schema)/.test(content) ||
        content.includes('@react-navigation/') ||
        /style=\{\(\s*\{\s*pressed/.test(content)
      ) {
        violations.push(path.relative(root, file));
      }
    }

    expect(violations).toEqual([]);
  });
});
