import { DEFAULT_INBOX_PROJECT_ID } from '@/db/seed';
import type { CreateTaskInput } from '@/repositories';
import type { ParsedTaskDraft } from '@/services/parser-service';
import { formatTaskDueLabel, getPriorityMeta } from '@/utils/task-form';

export type QuickAddChipKind =
  | 'date'
  | 'priority'
  | 'project'
  | 'tag'
  | 'repeat';

export interface QuickAddPreviewChip {
  key: string;
  kind: QuickAddChipKind;
  label: string;
  matched: boolean;
}

export interface QuickAddResolvedPayload {
  taskInput: CreateTaskInput;
  tagIds: string[];
}

export function buildQuickAddPreviewChips(
  draft: ParsedTaskDraft,
  referenceMs: number = Date.now()
): QuickAddPreviewChip[] {
  const chips: QuickAddPreviewChip[] = [];

  if (draft.dueAt !== null) {
    const dueInfo = formatTaskDueLabel(draft.dueAt, draft.hasTime, referenceMs);
    if (dueInfo) {
      chips.push({
        key: 'due',
        kind: 'date',
        label: dueInfo.label,
        matched: true,
      });
    }
  }

  if (draft.prioritySpecified && draft.priority > 0) {
    const meta = getPriorityMeta(draft.priority);
    chips.push({
      key: `prio-${draft.priority}`,
      kind: 'priority',
      label: `!${meta.label}`,
      matched: true,
    });
  }

  if (draft.repeatRule && draft.repeatLabel) {
    chips.push({
      key: 'repeat',
      kind: 'repeat',
      label: draft.repeatLabel,
      matched: true,
    });
  }

  if (draft.projectName !== null) {
    chips.push({
      key: `proj-${draft.projectName}`,
      kind: 'project',
      label: draft.matchedProjectId
        ? `#${draft.projectName}`
        : `#${draft.projectName} (Inbox)`,
      matched: draft.matchedProjectId !== null,
    });
  }

  for (const tagName of draft.tagNames) {
    const matched =
      draft.matchedTagIds.length > 0 &&
      draft.tagNames.indexOf(tagName) < draft.tagNames.length;
    chips.push({
      key: `tag-${tagName}`,
      kind: 'tag',
      label: `@${tagName}`,
      matched,
    });
  }

  return chips;
}

export function resolveQuickAddCreatePayload(
  draft: ParsedTaskDraft,
  fallbackProjectId: string = DEFAULT_INBOX_PROJECT_ID
): QuickAddResolvedPayload {
  if (!draft.isValid || !draft.title.trim()) {
    throw new Error('Enter a task title before adding');
  }

  return {
    taskInput: {
      title: draft.title,
      projectId: draft.matchedProjectId ?? fallbackProjectId,
      dueAt: draft.dueAt,
      hasTime: draft.hasTime,
      priority: draft.priority,
      repeatRule: draft.repeatRule,
    },
    tagIds: draft.matchedTagIds,
  };
}
