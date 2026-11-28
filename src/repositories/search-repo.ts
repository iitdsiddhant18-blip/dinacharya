import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { buildFts5MatchQuery, isTasksFtsAvailable } from '@/db/fts';
import { reminders, tasks, taskTags } from '@/db/schema';
import type { DinacharyaDb, TaskRecord } from '@/db/types';
import {
  normalizeSearchFilter,
  type TaskSearchFilter,
} from '@/utils/search-filter';
import { sortTodayTasks } from './task-repo';

export interface SearchResult {
  tasks: TaskRecord[];
  usedFts5: boolean;
}

function getLocalEndOfDayMs(nowMs: number): number {
  const end = new Date(nowMs);
  end.setHours(23, 59, 59, 999);
  return end.getTime();
}

export function createSearchRepo(db: DinacharyaDb) {
  return {
    searchTasks(
      rawFilter: Partial<TaskSearchFilter>,
      nowMs: number = Date.now()
    ): SearchResult {
      const filter = normalizeSearchFilter(rawFilter);
      const trimmedQuery = filter.query.trim();
      const ftsMatch = buildFts5MatchQuery(trimmedQuery);

      let candidates: TaskRecord[] = [];
      let usedFts5 = false;

      if (trimmedQuery.length > 0 && ftsMatch !== null && isTasksFtsAvailable(db)) {
        usedFts5 = true;
        const matchedIds = db
          .all<{ id: string }>(
            sql`SELECT t.id AS id
                FROM tasks t
                INNER JOIN tasks_fts f ON t.rowid = f.rowid
                WHERE tasks_fts MATCH ${ftsMatch}
                  AND t.deleted_at IS NULL
                  AND t.parent_id IS NULL
                ORDER BY bm25(tasks_fts)`
          )
          .map((row) => row.id);

        if (matchedIds.length === 0) {
          return { tasks: [], usedFts5: true };
        }

        const fetched = db
          .select()
          .from(tasks)
          .where(and(inArray(tasks.id, matchedIds), isNull(tasks.deletedAt), isNull(tasks.parentId)))
          .all();

        const byId = new Map(fetched.map((t) => [t.id, t]));
        candidates = matchedIds
          .map((id) => byId.get(id))
          .filter((t): t is TaskRecord => t !== undefined);
      } else {
        const allTopLevel = db
          .select()
          .from(tasks)
          .where(and(isNull(tasks.deletedAt), isNull(tasks.parentId)))
          .all();

        if (trimmedQuery.length > 0) {
          const lowerTerms = trimmedQuery
            .toLowerCase()
            .split(/\s+/)
            .filter(Boolean);
          candidates = allTopLevel.filter((t) => {
            const haystack = `${t.title} ${t.notes ?? ''}`.toLowerCase();
            return lowerTerms.every((term) => haystack.includes(term));
          });
        } else {
          candidates = allTopLevel;
        }
      }

      // Status filter
      if (filter.status !== 'all') {
        candidates = candidates.filter((t) => t.status === filter.status);
      }

      // Project filter
      if (filter.projectId !== null) {
        candidates = candidates.filter((t) => t.projectId === filter.projectId);
      }

      // Priority filter
      if (filter.priorities.length > 0) {
        const allowedPriorities = new Set(filter.priorities);
        candidates = candidates.filter((t) => allowedPriorities.has(t.priority));
      }

      // Tag filter (task must carry ALL selected tags)
      if (filter.tagIds.length > 0 && candidates.length > 0) {
        const links = db.select().from(taskTags).all();
        const tagsByTask = new Map<string, Set<string>>();
        for (const link of links) {
          const set = tagsByTask.get(link.taskId) ?? new Set<string>();
          set.add(link.tagId);
          tagsByTask.set(link.taskId, set);
        }
        candidates = candidates.filter((t) => {
          const taskSet = tagsByTask.get(t.id);
          if (!taskSet) return false;
          return filter.tagIds.every((tagId) => taskSet.has(tagId));
        });
      }

      // Has-reminder filter
      if (filter.hasReminder !== null && candidates.length > 0) {
        const activeReminderRows = db
          .select({ taskId: reminders.taskId })
          .from(reminders)
          .where(isNull(reminders.deletedAt))
          .all();
        const reminderTaskIds = new Set(activeReminderRows.map((r) => r.taskId));

        candidates = candidates.filter((t) => {
          const hasRem = t.reminderOffsetMin !== null || reminderTaskIds.has(t.id);
          return filter.hasReminder ? hasRem : !hasRem;
        });
      }

      // Date-range filter
      if (filter.dateRange !== 'any') {
        const endOfTodayMs = getLocalEndOfDayMs(nowMs);
        const dayMs = 24 * 60 * 60 * 1000;

        candidates = candidates.filter((t) => {
          switch (filter.dateRange) {
            case 'today':
              return t.dueAt !== null && t.dueAt <= endOfTodayMs;
            case 'overdue':
              return t.dueAt !== null && t.dueAt < nowMs && t.status === 'todo';
            case 'upcoming7':
              return (
                t.dueAt !== null &&
                t.dueAt > endOfTodayMs &&
                t.dueAt <= endOfTodayMs + 7 * dayMs
              );
            case 'upcoming30':
              return (
                t.dueAt !== null &&
                t.dueAt > endOfTodayMs &&
                t.dueAt <= endOfTodayMs + 30 * dayMs
              );
            case 'nodate':
              return t.dueAt === null;
            default:
              return true;
          }
        });
      }

      // Preserve BM25 relevance order for FTS5 text searches; otherwise apply Today sorting
      const ordered =
        usedFts5 && trimmedQuery.length > 0
          ? candidates
          : sortTodayTasks(candidates, nowMs);

      return { tasks: ordered, usedFts5 };
    },
  };
}

// Keep eq import guard clean if unused
void eq;
