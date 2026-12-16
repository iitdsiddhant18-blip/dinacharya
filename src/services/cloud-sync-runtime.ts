import type { SupabaseClient } from '@supabase/supabase-js';
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { db as defaultDb } from '@/db/client';
import type { DinacharyaDb } from '@/db/types';
import { createSettingsRepo } from '@/repositories/settings-repo';
import {
  exportWorkspaceJson,
  restoreWorkspaceJson,
  validateBackupPayload,
} from '@/services/backup-service';
import {
  classifySyncError,
  CLOUD_WORKSPACES_TABLE,
  type CloudWorkspaceRow,
  computeWorkspaceFingerprint,
  decideSyncDirection,
  isWorkspaceEffectivelyEmpty,
  type SyncDirection,
} from '@/services/cloud-sync-logic';
import { alarmRuntime } from '@/services/alarm-runtime';
import { geofenceRuntime } from '@/services/geofence-runtime';
import { notificationRuntime } from '@/services/notification-runtime';
import { getSupabaseClient } from '@/services/supabase-client';
import { widgetRuntime } from '@/services/widget-runtime';
import { useAuthStore } from '@/stores/auth-store';
import { useSyncStore } from '@/stores/sync-store';
import { useThemeStore } from '@/stores/theme-store';
import type { AuthStatus, StorageBackend } from '@/utils/auth-helpers';

export const CLOUD_SYNC_CURSOR_KEY = 'dinacharya.cloud_sync_cursor';

export interface CloudSyncCursor {
  userId: string;
  lastSyncedAtMs: number;
  lastUploadedFingerprint: string;
}

export interface SyncActionResult {
  ok: boolean;
  direction: SyncDirection;
  error?: string;
}

export interface PushSyncResult {
  ok: boolean;
  pushed: boolean;
  error?: string;
}

export interface RestoreCloudResult {
  ok: boolean;
  restored: boolean;
  error?: string;
}

export interface CloudSyncAuthSnapshot {
  status: AuthStatus;
  userId: string | null;
}

export interface CloudSyncRuntimeDeps {
  db: DinacharyaDb;
  getSupabase: () => SupabaseClient | null;
  getAuthState: () => CloudSyncAuthSnapshot;
  cursorStorage: StorageBackend;
  onAfterRestore: () => Promise<void> | void;
  appVersion: string;
  now: () => number;
}

const defaultCursorStorage: StorageBackend = {
  async getItem(key: string): Promise<string | null> {
    if (Platform.OS === 'web') {
      return null;
    }
    try {
      return await SecureStore.getItemAsync(key);
    } catch {
      return null;
    }
  },
  async setItem(key: string, value: string): Promise<void> {
    if (Platform.OS === 'web') {
      return;
    }
    try {
      await SecureStore.setItemAsync(key, value);
    } catch {
      // Keep sync non-fatal if SecureStore fails
    }
  },
  async removeItem(key: string): Promise<void> {
    if (Platform.OS === 'web') {
      return;
    }
    try {
      await SecureStore.deleteItemAsync(key);
    } catch {
      // Ignore missing keys
    }
  },
};

function parseCursor(raw: string | null, expectedUserId: string): CloudSyncCursor | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<CloudSyncCursor>;
    if (
      parsed &&
      parsed.userId === expectedUserId &&
      typeof parsed.lastSyncedAtMs === 'number' &&
      Number.isFinite(parsed.lastSyncedAtMs) &&
      typeof parsed.lastUploadedFingerprint === 'string' &&
      parsed.lastUploadedFingerprint.length > 0
    ) {
      return {
        userId: parsed.userId,
        lastSyncedAtMs: parsed.lastSyncedAtMs,
        lastUploadedFingerprint: parsed.lastUploadedFingerprint,
      };
    }
  } catch {
    // Corrupted cursor falls back cleanly to null
  }
  return null;
}

function serializeCloudPayload(payload: unknown): string {
  return typeof payload === 'string' ? payload : JSON.stringify(payload);
}

export function createCloudSyncRuntime(deps: CloudSyncRuntimeDeps) {
  let inFlight: Promise<unknown> = Promise.resolve();
  let sessionEpoch = 0;

  function runExclusive<T>(fn: () => Promise<T>): Promise<T> {
    const next = inFlight.then(fn, fn);
    inFlight = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }

  async function readCursor(userId: string): Promise<CloudSyncCursor | null> {
    const raw = await deps.cursorStorage.getItem(CLOUD_SYNC_CURSOR_KEY);
    return parseCursor(raw, userId);
  }

  async function writeCursor(cursor: CloudSyncCursor): Promise<void> {
    await deps.cursorStorage.setItem(CLOUD_SYNC_CURSOR_KEY, JSON.stringify(cursor));
  }

  function snapshotLocalWorkspace(): {
    rawJson: string;
    parsed: Record<string, unknown>;
    schemaVersion: number;
    fingerprint: string;
    isEmpty: boolean;
  } {
    const nowMs = deps.now();
    const rawJson = exportWorkspaceJson(deps.db, deps.appVersion, nowMs);
    const parsed = JSON.parse(rawJson) as Record<string, unknown>;
    return {
      rawJson,
      parsed,
      schemaVersion:
        typeof parsed.schemaVersion === 'number' ? parsed.schemaVersion : 1,
      fingerprint: computeWorkspaceFingerprint(parsed),
      isEmpty: isWorkspaceEffectivelyEmpty(parsed),
    };
  }

  async function fetchCloudRow(
    supabase: SupabaseClient,
    userId: string
  ): Promise<CloudWorkspaceRow | null> {
    const { data, error } = await supabase
      .from(CLOUD_WORKSPACES_TABLE)
      .select('user_id, schema_version, payload, updated_at_ms, updated_at')
      .eq('user_id', userId)
      .maybeSingle();

    if (error) {
      throw error;
    }

    return (data as CloudWorkspaceRow | null) ?? null;
  }

  async function pushWorkspace(
    supabase: SupabaseClient,
    userId: string,
    local: ReturnType<typeof snapshotLocalWorkspace>,
    epoch: number
  ): Promise<number> {
    const nowMs = deps.now();
    const { error } = await supabase.from(CLOUD_WORKSPACES_TABLE).upsert(
      {
        user_id: userId,
        schema_version: local.schemaVersion,
        payload: local.parsed,
        updated_at_ms: nowMs,
        updated_at: new Date(nowMs).toISOString(),
      },
      { onConflict: 'user_id' }
    );

    if (error) {
      throw error;
    }

    if (epoch === sessionEpoch) {
      await writeCursor({
        userId,
        lastSyncedAtMs: nowMs,
        lastUploadedFingerprint: local.fingerprint,
      });
    }
    return nowMs;
  }

  async function pullAndRestoreRow(
    cloudRow: CloudWorkspaceRow,
    userId: string,
    epoch: number
  ): Promise<{ ok: true; syncedAtMs: number } | { ok: false; error: string }> {
    const rawCloudJson = serializeCloudPayload(cloudRow.payload);
    const validation = validateBackupPayload(rawCloudJson);
    if (!validation.valid) {
      return {
        ok: false,
        error: `Cloud backup validation failed: ${validation.errors[0] ?? 'Invalid payload'}`,
      };
    }

    const nowMs = deps.now();
    restoreWorkspaceJson(deps.db, rawCloudJson, nowMs);

    const postRestore = snapshotLocalWorkspace();
    const syncedAtMs =
      typeof cloudRow.updated_at_ms === 'number' &&
      Number.isFinite(cloudRow.updated_at_ms)
        ? Math.max(nowMs, cloudRow.updated_at_ms)
        : nowMs;

    if (epoch === sessionEpoch) {
      await writeCursor({
        userId,
        lastSyncedAtMs: syncedAtMs,
        lastUploadedFingerprint: postRestore.fingerprint,
      });
    }

    await deps.onAfterRestore();
    return { ok: true, syncedAtMs };
  }

  async function runTwoWaySync(
    updateTimestampOnNoop: boolean
  ): Promise<SyncActionResult> {
    const auth = deps.getAuthState();
    const supabase = deps.getSupabase();
    if (auth.status !== 'signed_in' || !auth.userId || !supabase) {
      return { ok: true, direction: 'noop' };
    }

    const userId = auth.userId;
    const epoch = sessionEpoch;
    const syncStore = useSyncStore.getState();

    const existingCursor = await readCursor(userId);
    if (existingCursor && syncStore.lastSyncedAtMs === null) {
      syncStore.hydrateCursor(existingCursor.lastSyncedAtMs);
    }

    syncStore.setSyncing();

    try {
      const local = snapshotLocalWorkspace();
      const cloudRow = await fetchCloudRow(supabase, userId);

      let cloudFingerprint: string | null = null;
      if (cloudRow && cloudRow.payload && typeof cloudRow.payload === 'object') {
        cloudFingerprint = computeWorkspaceFingerprint(
          cloudRow.payload as Record<string, unknown>
        );
      } else if (cloudRow && typeof cloudRow.payload === 'string') {
        try {
          cloudFingerprint = computeWorkspaceFingerprint(
            JSON.parse(cloudRow.payload) as Record<string, unknown>
          );
        } catch {
          cloudFingerprint = null;
        }
      }

      const direction = decideSyncDirection({
        hasCloudRow: cloudRow !== null,
        cloudUpdatedAtMs: cloudRow?.updated_at_ms ?? null,
        cloudFingerprint,
        localFingerprint: local.fingerprint,
        localIsEmpty: local.isEmpty,
        lastSyncedAtMs: existingCursor?.lastSyncedAtMs ?? null,
        lastUploadedFingerprint: existingCursor?.lastUploadedFingerprint ?? null,
      });

      if (epoch !== sessionEpoch) {
        return { ok: true, direction: 'noop' };
      }

      if (direction === 'pull' && cloudRow) {
        const pullOutcome = await pullAndRestoreRow(cloudRow, userId, epoch);
        if (!pullOutcome.ok) {
          if (epoch === sessionEpoch) {
            syncStore.setError(pullOutcome.error);
          }
          return { ok: false, direction: 'pull', error: pullOutcome.error };
        }
        if (epoch === sessionEpoch) {
          syncStore.setSynced(pullOutcome.syncedAtMs, 'pull');
        }
        return { ok: true, direction: 'pull' };
      }

      if (direction === 'push') {
        const syncedAtMs = await pushWorkspace(supabase, userId, local, epoch);
        if (epoch === sessionEpoch) {
          syncStore.setSynced(syncedAtMs, 'push');
        }
        return { ok: true, direction: 'push' };
      }

      // noop
      const effectiveTimestamp = updateTimestampOnNoop
        ? deps.now()
        : (existingCursor?.lastSyncedAtMs ?? deps.now());

      if (updateTimestampOnNoop && epoch === sessionEpoch) {
        await writeCursor({
          userId,
          lastSyncedAtMs: effectiveTimestamp,
          lastUploadedFingerprint: local.fingerprint,
        });
      }

      if (epoch === sessionEpoch) {
        syncStore.setSynced(effectiveTimestamp, 'noop');
      }
      return { ok: true, direction: 'noop' };
    } catch (err) {
      const classified = classifySyncError(err);
      if (epoch === sessionEpoch) {
        if (classified.isOffline) {
          syncStore.setOffline(classified.message);
        } else {
          syncStore.setError(classified.message);
        }
      }
      return { ok: false, direction: 'noop', error: classified.message };
    }
  }

  return {
    syncOnSignIn(): Promise<SyncActionResult> {
      return runExclusive(() => runTwoWaySync(false));
    },

    syncOnLaunch(): Promise<SyncActionResult> {
      return runExclusive(() => runTwoWaySync(false));
    },

    syncNow(): Promise<SyncActionResult> {
      return runExclusive(() => runTwoWaySync(true));
    },

    pushIfChanged(): Promise<PushSyncResult> {
      return runExclusive(async () => {
        const auth = deps.getAuthState();
        const supabase = deps.getSupabase();
        if (auth.status !== 'signed_in' || !auth.userId || !supabase) {
          return { ok: true, pushed: false };
        }

        const userId = auth.userId;
        const epoch = sessionEpoch;
        const syncStore = useSyncStore.getState();

        try {
          const cursor = await readCursor(userId);
          const local = snapshotLocalWorkspace();

          if (cursor && cursor.lastUploadedFingerprint === local.fingerprint) {
            syncStore.setPendingChanges(false);
            if (syncStore.status === 'idle' || syncStore.status === 'syncing') {
              syncStore.setSynced(cursor.lastSyncedAtMs, 'noop');
            }
            return { ok: true, pushed: false };
          }

          // Anti-wipe guard before any blind push if device never synced yet
          if (!cursor && local.isEmpty) {
            const res = await runTwoWaySync(false);
            return {
              ok: res.ok,
              pushed: res.direction === 'push',
              error: res.error,
            };
          }

          syncStore.setSyncing();
          const syncedAtMs = await pushWorkspace(supabase, userId, local, epoch);
          if (epoch === sessionEpoch) {
            syncStore.setSynced(syncedAtMs, 'push');
          }
          return { ok: true, pushed: true };
        } catch (err) {
          const classified = classifySyncError(err);
          if (epoch === sessionEpoch) {
            if (classified.isOffline) {
              syncStore.setOffline(classified.message);
            } else {
              syncStore.setError(classified.message);
            }
          }
          return { ok: false, pushed: false, error: classified.message };
        }
      });
    },

    forceRestoreFromCloud(): Promise<RestoreCloudResult> {
      return runExclusive(async () => {
        const auth = deps.getAuthState();
        const supabase = deps.getSupabase();
        if (auth.status !== 'signed_in' || !auth.userId || !supabase) {
          return {
            ok: false,
            restored: false,
            error: 'Sign in with Google to restore from Cloud Sync.',
          };
        }

        const userId = auth.userId;
        const epoch = sessionEpoch;
        const syncStore = useSyncStore.getState();
        syncStore.setSyncing();

        try {
          const cloudRow = await fetchCloudRow(supabase, userId);
          if (!cloudRow) {
            const msg = 'No cloud backup found for this account yet.';
            if (epoch === sessionEpoch) {
              syncStore.setError(msg);
            }
            return { ok: false, restored: false, error: msg };
          }

          const pullOutcome = await pullAndRestoreRow(cloudRow, userId, epoch);
          if (!pullOutcome.ok) {
            if (epoch === sessionEpoch) {
              syncStore.setError(pullOutcome.error);
            }
            return { ok: false, restored: false, error: pullOutcome.error };
          }

          if (epoch === sessionEpoch) {
            syncStore.setSynced(pullOutcome.syncedAtMs, 'pull');
          }
          return { ok: true, restored: true };
        } catch (err) {
          const classified = classifySyncError(err);
          if (epoch === sessionEpoch) {
            if (classified.isOffline) {
              syncStore.setOffline(classified.message);
            } else {
              syncStore.setError(classified.message);
            }
          }
          return { ok: false, restored: false, error: classified.message };
        }
      });
    },

    async clearLocalSyncState(): Promise<void> {
      sessionEpoch++;
      await deps.cursorStorage.removeItem(CLOUD_SYNC_CURSOR_KEY);
      useSyncStore.getState().reset();
    },
  };
}

export const cloudSyncRuntime = createCloudSyncRuntime({
  db: defaultDb,
  getSupabase: getSupabaseClient,
  getAuthState: () => {
    const state = useAuthStore.getState();
    return {
      status: state.status,
      userId: state.user?.id ?? null,
    };
  },
  cursorStorage: defaultCursorStorage,
  onAfterRestore: async () => {
    const bootSettingsRepo = createSettingsRepo(defaultDb);
    useThemeStore
      .getState()
      .hydrate(bootSettingsRepo.getPreferences(), bootSettingsRepo.listSmartLists());
    void notificationRuntime.reconcileOnLaunch(true);
    void geofenceRuntime.syncGeofences();
    void widgetRuntime.refreshTodayWidget();
    void alarmRuntime.syncAllAlarmsToNative();
  },
  appVersion: Constants.expoConfig?.version ?? '1.0.0',
  now: () => Date.now(),
});
