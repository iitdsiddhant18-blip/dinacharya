import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { useMemo, useState } from 'react';
import {
  buildFocusMetaMap,
  mapFocusSessionRecord,
  taskQueries,
  type NormalizedFocusSession,
} from '@/repositories';
import { isValidDateKey, toLocalDateKey } from '@/services/habit-service';

export interface FocusHistoryEntry extends NormalizedFocusSession {
  taskTitle: string | null;
}

export function useFocusHistory(referenceDateKey: string) {
  const [fallbackDateKey] = useState(() => toLocalDateKey(Date.now()));
  const safeDateKey = isValidDateKey(referenceDateKey)
    ? referenceDateKey
    : fallbackDateKey;

  const { data: rawSessions = [] } = useLiveQuery(taskQueries.allFocusSessions());
  const { data: rawMeta = [] } = useLiveQuery(taskQueries.focusMetadata());
  const { data: activeTasks = [] } = useLiveQuery(taskQueries.allActiveTasks());

  return useMemo(() => {
    const metaMap = buildFocusMetaMap(rawMeta);
    const taskTitleById = new Map<string, string>();
    for (const task of activeTasks) {
      taskTitleById.set(task.id, task.title);
    }

    const sessions: FocusHistoryEntry[] = [];
    let todaySeconds = 0;
    let totalSeconds = 0;
    let completedCount = 0;

    for (const row of rawSessions) {
      const normalized = mapFocusSessionRecord(row, metaMap.get(row.id));
      sessions.push({
        ...normalized,
        taskTitle:
          normalized.taskId !== null
            ? (taskTitleById.get(normalized.taskId) ?? null)
            : null,
      });

      if (normalized.completed) {
        completedCount++;
        totalSeconds += normalized.durationSeconds;
        if (toLocalDateKey(normalized.startedAt) === safeDateKey) {
          todaySeconds += normalized.durationSeconds;
        }
      }
    }

    return {
      sessions,
      todayMinutes: Math.round(todaySeconds / 60),
      totalMinutes: Math.round(totalSeconds / 60),
      completedCount,
    };
  }, [rawSessions, rawMeta, activeTasks, safeDateKey]);
}
