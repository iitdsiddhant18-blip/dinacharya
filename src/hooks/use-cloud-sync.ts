import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { useEffect, useMemo, useRef } from 'react';
import { AppState } from 'react-native';
import { taskQueries } from '@/repositories';
import { alarmQueries } from '@/repositories/alarm-repo';
import {
  SYNC_DEBOUNCE_MS,
  SYNC_RESUME_MIN_INTERVAL_MS,
} from '@/services/cloud-sync-logic';
import { cloudSyncRuntime } from '@/services/cloud-sync-runtime';
import { useAuthStore } from '@/stores/auth-store';
import { useSyncStore } from '@/stores/sync-store';
import { useThemeStore } from '@/stores/theme-store';

function summarizeRows(
  rows: readonly { updatedAt: number; id?: string; key?: string; deletedAt?: number | null }[]
): string {
  if (rows.length === 0) return '0';
  let maxUpdated = 0;
  for (const row of rows) {
    if (row.updatedAt > maxUpdated) maxUpdated = row.updatedAt;
  }
  return `${rows.length}:${maxUpdated}`;
}

export function useCloudSyncAutoSync(): void {
  const authStatus = useAuthStore((s) => s.status);
  const userId = useAuthStore((s) => s.user?.id ?? null);
  const preferences = useThemeStore((s) => s.preferences);
  const smartLists = useThemeStore((s) => s.smartLists);

  const { data: activeTasks = [] } = useLiveQuery(taskQueries.allActiveTasks());
  const { data: trashedTasks = [] } = useLiveQuery(taskQueries.trashedTaskRecords());
  const { data: activeProjects = [] } = useLiveQuery(taskQueries.activeProjects());
  const { data: archivedProjects = [] } = useLiveQuery(taskQueries.archivedProjects());
  const { data: activeTags = [] } = useLiveQuery(taskQueries.activeTags());
  const { data: allTaskTags = [] } = useLiveQuery(taskQueries.allTaskTags());
  const { data: checklistItems = [] } = useLiveQuery(taskQueries.activeChecklistItems());
  const { data: activeHabits = [] } = useLiveQuery(taskQueries.activeHabits());
  const { data: habitLogs = [] } = useLiveQuery(taskQueries.allHabitLogs());
  const { data: focusSessions = [] } = useLiveQuery(taskQueries.allFocusSessions());
  const { data: locations = [] } = useLiveQuery(taskQueries.activeLocations());
  const { data: attachments = [] } = useLiveQuery(taskQueries.allActiveAttachments());
  const { data: habitMeta = [] } = useLiveQuery(taskQueries.habitMetadata());
  const { data: focusMeta = [] } = useLiveQuery(taskQueries.focusMetadata());
  const { data: locationMeta = [] } = useLiveQuery(taskQueries.locationMetadata());
  const { data: alarms = [] } = useLiveQuery(alarmQueries.allAlarms());
  const { data: alarmLogs = [] } = useLiveQuery(alarmQueries.recentLogs(200));

  const workspaceSignature = useMemo(() => {
    const parts = [
      summarizeRows(activeTasks),
      summarizeRows(trashedTasks),
      summarizeRows(activeProjects),
      summarizeRows(archivedProjects),
      summarizeRows(activeTags),
      String(allTaskTags.length),
      summarizeRows(checklistItems),
      summarizeRows(activeHabits),
      summarizeRows(habitLogs),
      summarizeRows(focusSessions),
      summarizeRows(locations),
      summarizeRows(attachments),
      summarizeRows(habitMeta),
      summarizeRows(focusMeta),
      summarizeRows(locationMeta),
      summarizeRows(alarms),
      summarizeRows(alarmLogs),
      JSON.stringify(preferences),
      JSON.stringify(smartLists),
    ];
    return parts.join('|');
  }, [
    activeTasks,
    trashedTasks,
    activeProjects,
    archivedProjects,
    activeTags,
    allTaskTags,
    checklistItems,
    activeHabits,
    habitLogs,
    focusSessions,
    locations,
    attachments,
    habitMeta,
    focusMeta,
    locationMeta,
    alarms,
    alarmLogs,
    preferences,
    smartLists,
  ]);

  const launchedForUserRef = useRef<string | null>(null);
  const lastSignatureRef = useRef<string | null>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastResumeCheckRef = useRef<number>(0);

  const clearDebounce = () => {
    if (debounceTimerRef.current !== null) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
  };

  useEffect(() => {
    if (authStatus !== 'signed_in' || !userId) {
      launchedForUserRef.current = null;
      lastSignatureRef.current = null;
      clearDebounce();
      return;
    }

    if (launchedForUserRef.current !== userId) {
      launchedForUserRef.current = userId;
      lastSignatureRef.current = workspaceSignature;
      lastResumeCheckRef.current = Date.now();
      void cloudSyncRuntime.syncOnLaunch();
      return;
    }

    if (lastSignatureRef.current !== workspaceSignature) {
      lastSignatureRef.current = workspaceSignature;
      useSyncStore.getState().setPendingChanges(true);
      clearDebounce();
      debounceTimerRef.current = setTimeout(() => {
        debounceTimerRef.current = null;
        void cloudSyncRuntime.pushIfChanged();
      }, SYNC_DEBOUNCE_MS);
    }
  }, [authStatus, userId, workspaceSignature]);

  useEffect(() => {
    if (authStatus !== 'signed_in' || !userId) {
      return;
    }

    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'background' || nextState === 'inactive') {
        if (debounceTimerRef.current !== null) {
          clearTimeout(debounceTimerRef.current);
          debounceTimerRef.current = null;
        }
        void cloudSyncRuntime.pushIfChanged();
        return;
      }

      if (nextState === 'active') {
        const now = Date.now();
        if (now - lastResumeCheckRef.current >= SYNC_RESUME_MIN_INTERVAL_MS) {
          lastResumeCheckRef.current = now;
          void cloudSyncRuntime.syncNow();
        }
      }
    });

    return () => {
      subscription.remove();
      if (debounceTimerRef.current !== null) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, [authStatus, userId]);
}
