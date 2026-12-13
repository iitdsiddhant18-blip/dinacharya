import { and, desc, eq, isNull } from 'drizzle-orm';
import { focusSessions, settings, tasks } from '@/db/schema';
import type { DinacharyaDb, FocusSessionRecord } from '@/db/types';
import { isValidDateKey, toLocalDateKey } from '@/services/habit-service';
import { generateId } from '@/utils/id';

export const FOCUS_META_KEY_PREFIX = 'focus.meta.';
const MAX_SESSION_DURATION_SECONDS = 86_400;

export interface NormalizedFocusSession {
  id: string;
  taskId: string | null;
  startedAt: number;
  endedAt: number | null;
  durationSeconds: number;
  completed: boolean;
}

export interface LogFocusSessionInput {
  id?: string;
  taskId?: string | null;
  startedAt: number;
  endedAt: number;
  durationSeconds: number;
  completed: boolean;
}

export interface FocusSessionMeta {
  durationSeconds: number;
  completed: boolean;
}

function getFocusMetaKey(sessionId: string): string {
  return `${FOCUS_META_KEY_PREFIX}${sessionId}`;
}

export function parseFocusMetaValue(
  raw: string | null | undefined
): FocusSessionMeta | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<FocusSessionMeta>;
    if (
      typeof parsed.durationSeconds === 'number' &&
      Number.isFinite(parsed.durationSeconds) &&
      typeof parsed.completed === 'boolean'
    ) {
      return {
        durationSeconds: Math.max(1, Math.round(parsed.durationSeconds)),
        completed: parsed.completed,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function buildFocusMetaMap(
  rows: readonly { key: string; value: string }[]
): Map<string, FocusSessionMeta> {
  const map = new Map<string, FocusSessionMeta>();
  for (const row of rows) {
    if (!row.key.startsWith(FOCUS_META_KEY_PREFIX)) continue;
    const sessionId = row.key.slice(FOCUS_META_KEY_PREFIX.length);
    const meta = parseFocusMetaValue(row.value);
    if (sessionId && meta) {
      map.set(sessionId, meta);
    }
  }
  return map;
}

export function mapFocusSessionRecord(
  row: FocusSessionRecord,
  meta?: FocusSessionMeta | null
): NormalizedFocusSession {
  if (meta) {
    return {
      id: row.id,
      taskId: row.taskId,
      startedAt: row.startedAt,
      endedAt: row.endedAt,
      durationSeconds: meta.durationSeconds,
      completed: meta.completed,
    };
  }

  const fallbackSeconds =
    row.endedAt !== null && row.endedAt >= row.startedAt
      ? Math.max(1, Math.round((row.endedAt - row.startedAt) / 1000))
      : Math.max(1, row.plannedMin * 60);

  return {
    id: row.id,
    taskId: row.taskId,
    startedAt: row.startedAt,
    endedAt: row.endedAt,
    durationSeconds: fallbackSeconds,
    completed: row.type === 'focus' && row.endedAt !== null,
  };
}

export function createFocusRepo(db: DinacharyaDb) {
  function readAllMeta(): Map<string, FocusSessionMeta> {
    const rows = db.select().from(settings).all();
    return buildFocusMetaMap(rows);
  }

  return {
    logSession(
      input: LogFocusSessionInput,
      nowMs: number = Date.now()
    ): NormalizedFocusSession {
      if (
        !Number.isInteger(input.durationSeconds) ||
        input.durationSeconds < 1 ||
        input.durationSeconds > MAX_SESSION_DURATION_SECONDS
      ) {
        throw new Error(
          `durationSeconds must be an integer between 1 and ${MAX_SESSION_DURATION_SECONDS}`
        );
      }

      if (
        !Number.isFinite(input.startedAt) ||
        !Number.isFinite(input.endedAt) ||
        input.endedAt < input.startedAt
      ) {
        throw new Error('endedAt must be greater than or equal to startedAt');
      }

      const taskId = input.taskId ?? null;
      if (taskId !== null) {
        const activeTask = db
          .select({ id: tasks.id })
          .from(tasks)
          .where(and(eq(tasks.id, taskId), isNull(tasks.deletedAt)))
          .get();

        if (!activeTask) {
          throw new Error(`Task not found: ${taskId}`);
        }
      }

      const id = input.id ?? generateId();
      const startedAt = Math.floor(input.startedAt);
      const endedAt = Math.floor(input.endedAt);
      const plannedMin = Math.max(1, Math.round(input.durationSeconds / 60));

      const record: FocusSessionRecord = {
        id,
        taskId,
        startedAt,
        endedAt,
        plannedMin,
        type: input.completed ? 'focus' : 'break',
        createdAt: nowMs,
        updatedAt: nowMs,
        deletedAt: null,
        syncState: 'dirty',
      };

      const meta: FocusSessionMeta = {
        durationSeconds: input.durationSeconds,
        completed: input.completed,
      };

      db.transaction((tx) => {
        tx.insert(focusSessions).values(record).run();
        tx.insert(settings)
          .values({
            key: getFocusMetaKey(id),
            value: JSON.stringify(meta),
            updatedAt: nowMs,
          })
          .onConflictDoUpdate({
            target: settings.key,
            set: { value: JSON.stringify(meta), updatedAt: nowMs },
          })
          .run();
      });

      return {
        id,
        taskId,
        startedAt,
        endedAt,
        durationSeconds: input.durationSeconds,
        completed: input.completed,
      };
    },

    listAll(): NormalizedFocusSession[] {
      const rows = db
        .select()
        .from(focusSessions)
        .where(isNull(focusSessions.deletedAt))
        .orderBy(desc(focusSessions.startedAt), desc(focusSessions.createdAt))
        .all();

      const metaMap = readAllMeta();
      return rows.map((row) => mapFocusSessionRecord(row, metaMap.get(row.id)));
    },

    listByTask(taskId: string): NormalizedFocusSession[] {
      const rows = db
        .select()
        .from(focusSessions)
        .where(
          and(eq(focusSessions.taskId, taskId), isNull(focusSessions.deletedAt))
        )
        .orderBy(desc(focusSessions.startedAt), desc(focusSessions.createdAt))
        .all();

      const metaMap = readAllMeta();
      return rows.map((row) => mapFocusSessionRecord(row, metaMap.get(row.id)));
    },

    listInDateRange(
      startDateKey: string,
      endDateKey: string
    ): NormalizedFocusSession[] {
      if (!isValidDateKey(startDateKey) || !isValidDateKey(endDateKey)) {
        throw new Error('startDateKey and endDateKey must be valid YYYY-MM-DD keys');
      }
      return this.listAll().filter((session) => {
        const key = toLocalDateKey(session.startedAt);
        return key >= startDateKey && key <= endDateKey;
      });
    },

    getTotalMinutesForDate(dateKey: string): number {
      if (!isValidDateKey(dateKey)) {
        throw new Error(`Invalid dateKey: "${dateKey}"`);
      }
      let totalSeconds = 0;
      for (const session of this.listAll()) {
        if (!session.completed) continue;
        if (toLocalDateKey(session.startedAt) === dateKey) {
          totalSeconds += session.durationSeconds;
        }
      }
      return Math.round(totalSeconds / 60);
    },

    softDelete(id: string, nowMs: number = Date.now()): void {
      const existing = db
        .select({ id: focusSessions.id })
        .from(focusSessions)
        .where(and(eq(focusSessions.id, id), isNull(focusSessions.deletedAt)))
        .get();

      if (!existing) {
        throw new Error(`Focus session not found: ${id}`);
      }

      db.transaction((tx) => {
        tx.update(focusSessions)
          .set({
            deletedAt: nowMs,
            updatedAt: nowMs,
            syncState: 'dirty',
          })
          .where(eq(focusSessions.id, id))
          .run();

        tx.delete(settings).where(eq(settings.key, getFocusMetaKey(id))).run();
      });
    },
  };
}
