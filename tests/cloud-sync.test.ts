/**
 * @jest-environment node
 */
jest.mock('@/db/client', () => ({ db: {} }));
jest.mock('@/services/notification-runtime', () => ({
  notificationRuntime: {
    reconcileOnLaunch: jest.fn(async () => undefined),
  },
}));
jest.mock('@/services/geofence-runtime', () => ({
  geofenceRuntime: {
    syncGeofences: jest.fn(async () => undefined),
  },
}));
jest.mock('@/services/widget-runtime', () => ({
  widgetRuntime: {
    refreshTodayWidget: jest.fn(async () => undefined),
  },
}));
jest.mock('@/services/supabase-client', () => ({
  getSupabaseClient: jest.fn(() => null),
}));
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { version: '1.0.0' } },
}));
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => undefined),
  deleteItemAsync: jest.fn(async () => undefined),
}));

import type { SupabaseClient } from '@supabase/supabase-js';
import fs from 'node:fs';
import path from 'node:path';
import { drizzle } from 'drizzle-orm/sql-js';
import initSqlJs from 'sql.js';
import * as ftsModule from '@/db/fts';
import * as schema from '@/db/schema';
import { seedDefaults } from '@/db/seed';
import type { DinacharyaDb } from '@/db/types';
import { createFocusRepo } from '@/repositories/focus-repo';
import { createHabitRepo } from '@/repositories/habit-repo';
import { createProjectRepo } from '@/repositories/project-repo';
import { createSettingsRepo } from '@/repositories/settings-repo';
import { createTagRepo } from '@/repositories/tag-repo';
import { createTaskRepo } from '@/repositories/task-repo';
import { exportWorkspaceJson } from '@/services/backup-service';
import {
  classifySyncError,
  type CloudWorkspaceRow,
  computeWorkspaceFingerprint,
  decideSyncDirection,
  formatLastSyncedLabel,
  isWorkspaceEffectivelyEmpty,
} from '@/services/cloud-sync-logic';
import { createCloudSyncRuntime } from '@/services/cloud-sync-runtime';
import { useSyncStore } from '@/stores/sync-store';
import type { AuthStatus, StorageBackend } from '@/utils/auth-helpers';

const FIXED_NOW = new Date(2026, 11, 16, 10, 0, 0, 0).getTime();

function walkFiles(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else if (full.endsWith('.ts') || full.endsWith('.tsx')) out.push(full);
  }
  return out;
}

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
  ftsModule.ensureTasksFts(db);
  return { db, close: () => sqlDb.close() };
}

function createMemoryCursorStorage(): StorageBackend {
  const map = new Map<string, string>();
  return {
    async getItem(key: string) {
      return map.get(key) ?? null;
    },
    async setItem(key: string, value: string) {
      map.set(key, value);
    },
    async removeItem(key: string) {
      map.delete(key);
    },
  };
}

/**
 * Simulates PostgreSQL jsonb object-key reordering so tests prove
 * fingerprint stability across database serialization.
 */
function shuffleJsonObjectKeys(val: unknown): unknown {
  if (Array.isArray(val)) return val.map(shuffleJsonObjectKeys);
  if (val !== null && typeof val === 'object') {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(val as Record<string, unknown>).reverse()) {
      out[key] = shuffleJsonObjectKeys((val as Record<string, unknown>)[key]);
    }
    return out;
  }
  return val;
}

function createMockSupabaseServer(opts?: { failNextWith?: Error | null }) {
  const rows = new Map<string, CloudWorkspaceRow>();
  let selectCalls = 0;
  let upsertCalls = 0;

  const client = {
    from(table: string) {
      if (table !== 'user_workspaces') {
        throw new Error(`Unexpected table: ${table}`);
      }
      return {
        select() {
          return {
            eq(_col: string, userId: string) {
              return {
                async maybeSingle() {
                  selectCalls++;
                  if (opts?.failNextWith) {
                    const err = opts.failNextWith;
                    opts.failNextWith = null;
                    return { data: null, error: err };
                  }
                  const row = rows.get(userId) ?? null;
                  return { data: row, error: null };
                },
              };
            },
          };
        },
        async upsert(row: CloudWorkspaceRow) {
          upsertCalls++;
          if (opts?.failNextWith) {
            const err = opts.failNextWith;
            opts.failNextWith = null;
            return { error: err };
          }
          rows.set(row.user_id, {
            ...row,
            payload: shuffleJsonObjectKeys(row.payload),
          });
          return { error: null };
        },
      };
    },
  } as unknown as SupabaseClient;

  return {
    client,
    rows,
    getSelectCalls: () => selectCalls,
    getUpsertCalls: () => upsertCalls,
  };
}

describe('Phase 7: Automatic Supabase Cloud Sync & Reinstall Recovery', () => {
  beforeEach(() => {
    useSyncStore.getState().reset();
  });

  // 1. Happy path: fingerprint ignores exportedAt and key order, changes on real content edits
  it('computes deterministic content fingerprints invariant to exportedAt and JSON key ordering', () => {
    const basePayload = {
      schemaVersion: 1,
      appVersion: '1.0.0',
      exportedAt: 1000,
      data: {
        projects: [{ id: 'inbox', name: 'Inbox' }],
        tasks: [{ id: 't1', title: 'Write thesis' }],
      },
    };
    const sameContentDifferentExport = shuffleJsonObjectKeys({
      ...basePayload,
      exportedAt: 999999,
    }) as Record<string, unknown>;
    const modifiedContent = {
      ...basePayload,
      data: {
        projects: [{ id: 'inbox', name: 'Inbox' }],
        tasks: [{ id: 't1', title: 'Write thesis chapter 2' }],
      },
    };

    const h1 = computeWorkspaceFingerprint(basePayload);
    const h2 = computeWorkspaceFingerprint(sameContentDifferentExport);
    const h3 = computeWorkspaceFingerprint(modifiedContent);

    expect(h1).toBeTruthy();
    expect(h1).toBe(h2);
    expect(h3).not.toBe(h1);
  });

  // 2. Happy path: detects freshly seeded empty workspace vs non-empty workspace
  it('identifies freshly seeded empty DBs vs workspaces containing user data', async () => {
    const fresh = await createMigratedTestDb();
    try {
      const emptyPayload = JSON.parse(exportWorkspaceJson(fresh.db, '1.0.0', FIXED_NOW));
      expect(isWorkspaceEffectivelyEmpty(emptyPayload)).toBe(true);

      createTaskRepo(fresh.db).create({ title: 'First task' }, FIXED_NOW);
      const withTask = JSON.parse(exportWorkspaceJson(fresh.db, '1.0.0', FIXED_NOW));
      expect(isWorkspaceEffectivelyEmpty(withTask)).toBe(false);
    } finally {
      fresh.close();
    }

    expect(
      isWorkspaceEffectivelyEmpty({
        data: { projects: [{ id: 'inbox' }], tasks: [], habits: [], habitLogs: [], focusSessions: [], tags: ['x'] },
      })
    ).toBe(false);
    expect(isWorkspaceEffectivelyEmpty(null)).toBe(false);
  });

  // 3. Happy path: pushes when no cloud row exists yet
  it('decides push when no cloud workspace row exists yet', () => {
    expect(
      decideSyncDirection({
        hasCloudRow: false,
        cloudUpdatedAtMs: null,
        cloudFingerprint: null,
        localFingerprint: 'abc123',
        localIsEmpty: true,
        lastSyncedAtMs: null,
        lastUploadedFingerprint: null,
      })
    ).toBe('push');
  });

  // 4. Happy path (anti-wipe): pulls when fresh local DB is empty and cloud backup exists
  it('always decides pull on fresh empty local DB when cloud row exists (anti-wipe guarantee)', () => {
    expect(
      decideSyncDirection({
        hasCloudRow: true,
        cloudUpdatedAtMs: 500,
        cloudFingerprint: 'cloud-hash',
        localFingerprint: 'empty-local-hash',
        localIsEmpty: true,
        lastSyncedAtMs: 99999,
        lastUploadedFingerprint: null,
      })
    ).toBe('pull');
  });

  // 5. Happy path: returns noop when cloud and local fingerprints match
  it('decides noop when cloud and local fingerprints already match', () => {
    expect(
      decideSyncDirection({
        hasCloudRow: true,
        cloudUpdatedAtMs: 2000,
        cloudFingerprint: 'same-hash',
        localFingerprint: 'same-hash',
        localIsEmpty: false,
        lastSyncedAtMs: 1000,
        lastUploadedFingerprint: 'same-hash',
      })
    ).toBe('noop');
  });

  // 6. Happy path: decides pull when cloud is newer & local untouched, push when local edited
  it('resolves pull vs push based on cloud timestamp and local dirty fingerprint', () => {
    expect(
      decideSyncDirection({
        hasCloudRow: true,
        cloudUpdatedAtMs: 5000,
        cloudFingerprint: 'cloud-v2',
        localFingerprint: 'local-v1',
        localIsEmpty: false,
        lastSyncedAtMs: 2000,
        lastUploadedFingerprint: 'local-v1',
      })
    ).toBe('pull');

    expect(
      decideSyncDirection({
        hasCloudRow: true,
        cloudUpdatedAtMs: 2000,
        cloudFingerprint: 'cloud-v1',
        localFingerprint: 'local-v2',
        localIsEmpty: false,
        lastSyncedAtMs: 2000,
        lastUploadedFingerprint: 'cloud-v1',
      })
    ).toBe('push');
  });

  // 7. Happy path: formats last-synced labels and classifies offline errors cleanly
  it('formats last-synced labels and classifies offline vs server errors', () => {
    const base = 1_000_000_000;
    expect(formatLastSyncedLabel(null, base)).toBe('Not synced yet');
    expect(formatLastSyncedLabel(base - 15_000, base)).toBe('Synced just now');
    expect(formatLastSyncedLabel(base - 12 * 60_000, base)).toBe('Synced 12m ago');
    expect(formatLastSyncedLabel(base - 3 * 3_600_000, base)).toBe('Synced 3h ago');
    expect(formatLastSyncedLabel(base - 2 * 86_400_000, base)).toBe('Synced 2d ago');

    const offline = classifySyncError(new TypeError('Network request failed'));
    expect(offline.isOffline).toBe(true);

    const serverErr = classifySyncError({ message: 'Row-level security violation\nstack details' });
    expect(serverErr.isOffline).toBe(false);
    expect(serverErr.message).toBe('Row-level security violation');
  });

  // 8. Real-SQLite end-to-end reinstall recovery test: push from DB1 -> wipe -> boot DB2 -> pull restore
  it('pushes real SQLite workspace to cloud and restores all entities on fresh reinstall DB', async () => {
    const db1 = await createMigratedTestDb();
    const db2 = await createMigratedTestDb();
    const server = createMockSupabaseServer();

    try {
      const projRepo1 = createProjectRepo(db1.db);
      const tagRepo1 = createTagRepo(db1.db);
      const taskRepo1 = createTaskRepo(db1.db);
      const habitRepo1 = createHabitRepo(db1.db);
      const focusRepo1 = createFocusRepo(db1.db);
      const settingsRepo1 = createSettingsRepo(db1.db);

      const proj = projRepo1.create({ name: 'GATE Prep', color: '#74B49B', icon: 'book' }, FIXED_NOW);
      const tag = tagRepo1.create({ name: 'deepwork', color: '#FF5D22' }, FIXED_NOW);
      const task = taskRepo1.create(
        { title: 'Solve 20 PYQs', projectId: proj.id, priority: 3, dueAt: FIXED_NOW + 3_600_000 },
        FIXED_NOW
      );
      tagRepo1.setTaskTags(task.id, [tag.id]);
      const habit = habitRepo1.create(
        {
          name: 'Meditation',
          color: '#7D8871',
          icon: 'sparkles',
          schedule: { kind: 'daily' },
        },
        FIXED_NOW
      );
      habitRepo1.toggleCheckIn(habit.id, '2026-12-16', FIXED_NOW);
      focusRepo1.logSession(
        {
          taskId: task.id,
          startedAt: FIXED_NOW - 25 * 60_000,
          endedAt: FIXED_NOW,
          durationSeconds: 1500,
          completed: true,
        },
        FIXED_NOW
      );
      settingsRepo1.markOnboardingCompleted(true, FIXED_NOW);

      let clock1 = FIXED_NOW;
      const runtime1 = createCloudSyncRuntime({
        db: db1.db,
        getSupabase: () => server.client,
        getAuthState: () => ({ status: 'signed_in', userId: 'user-reinstall' }),
        cursorStorage: createMemoryCursorStorage(),
        onAfterRestore: async () => undefined,
        appVersion: '1.0.0',
        now: () => ++clock1,
      });

      const pushRes = await runtime1.syncOnSignIn();
      expect(pushRes).toEqual({ ok: true, direction: 'push' });
      expect(server.rows.has('user-reinstall')).toBe(true);

      // Confirm DB2 (simulating fresh reinstall) is empty before pull
      expect(createTaskRepo(db2.db).listAllActive()).toHaveLength(0);
      expect(createHabitRepo(db2.db).listActive()).toHaveLength(0);
      expect(createSettingsRepo(db2.db).getPreferences().onboardingCompleted).toBe(false);

      let afterRestoreCount = 0;
      let clock2 = FIXED_NOW + 50_000;
      const runtime2 = createCloudSyncRuntime({
        db: db2.db,
        getSupabase: () => server.client,
        getAuthState: () => ({ status: 'signed_in', userId: 'user-reinstall' }),
        cursorStorage: createMemoryCursorStorage(),
        onAfterRestore: async () => {
          afterRestoreCount++;
        },
        appVersion: '1.0.0',
        now: () => ++clock2,
      });

      const pullRes = await runtime2.syncOnSignIn();
      expect(pullRes).toEqual({ ok: true, direction: 'pull' });
      expect(afterRestoreCount).toBe(1);

      // Verify complete workspace recovery on DB2
      expect(createProjectRepo(db2.db).listActive().some((p) => p.name === 'GATE Prep')).toBe(true);
      expect(createTagRepo(db2.db).listActive().some((t) => t.name === 'deepwork')).toBe(true);
      const restoredTasks = createTaskRepo(db2.db).listAllActive();
      expect(restoredTasks).toHaveLength(1);
      expect(restoredTasks[0].title).toBe('Solve 20 PYQs');
      expect(createHabitRepo(db2.db).listActive().map((h) => h.name)).toContain('Meditation');
      expect(createHabitRepo(db2.db).listLogsForHabit(habit.id)).toHaveLength(1);
      expect(createFocusRepo(db2.db).listByTask(task.id)).toHaveLength(1);
      expect(createSettingsRepo(db2.db).getPreferences().onboardingCompleted).toBe(true);

      // Following pull, immediate pushIfChanged skips network upload cleanly
      const upsertsBefore = server.getUpsertCalls();
      const postPullPush = await runtime2.pushIfChanged();
      expect(postPullPush).toEqual({ ok: true, pushed: false });
      expect(server.getUpsertCalls()).toBe(upsertsBefore);
    } finally {
      db1.close();
      db2.close();
    }
  });

  // 9. Negative guardrail: pushIfChanged skips network upsert when fingerprint matches lastUploadedFingerprint
  it('skips redundant cloud upserts when workspace fingerprint is unchanged', async () => {
    const dbWrap = await createMigratedTestDb();
    const server = createMockSupabaseServer();
    try {
      createTaskRepo(dbWrap.db).create({ title: 'Keep synced' }, FIXED_NOW);
      let clock = FIXED_NOW;
      const runtime = createCloudSyncRuntime({
        db: dbWrap.db,
        getSupabase: () => server.client,
        getAuthState: () => ({ status: 'signed_in', userId: 'user-dedup' }),
        cursorStorage: createMemoryCursorStorage(),
        onAfterRestore: async () => undefined,
        appVersion: '1.0.0',
        now: () => ++clock,
      });

      const first = await runtime.syncNow();
      expect(first).toEqual({ ok: true, direction: 'push' });
      expect(server.getUpsertCalls()).toBe(1);

      const second = await runtime.pushIfChanged();
      expect(second).toEqual({ ok: true, pushed: false });
      expect(server.getUpsertCalls()).toBe(1);

      createTaskRepo(dbWrap.db).create({ title: 'Second task triggers push' }, FIXED_NOW + 10);
      const third = await runtime.pushIfChanged();
      expect(third).toEqual({ ok: true, pushed: true });
      expect(server.getUpsertCalls()).toBe(2);
    } finally {
      dbWrap.close();
    }
  });

  // 10. Negative guardrail: no-ops cleanly in guest/signed_out modes or when Supabase is null
  it('no-ops safely without network calls in guest/signed_out modes or missing Supabase client', async () => {
    const dbWrap = await createMigratedTestDb();
    const server = createMockSupabaseServer();
    try {
      let authState: { status: AuthStatus; userId: string | null } = {
        status: 'guest',
        userId: null,
      };
      const runtime = createCloudSyncRuntime({
        db: dbWrap.db,
        getSupabase: () => server.client,
        getAuthState: () => authState,
        cursorStorage: createMemoryCursorStorage(),
        onAfterRestore: async () => undefined,
        appVersion: '1.0.0',
        now: () => FIXED_NOW,
      });

      expect(await runtime.syncOnSignIn()).toEqual({ ok: true, direction: 'noop' });
      expect(await runtime.pushIfChanged()).toEqual({ ok: true, pushed: false });

      authState = { status: 'signed_out', userId: null };
      expect(await runtime.syncOnLaunch()).toEqual({ ok: true, direction: 'noop' });
      expect(server.getSelectCalls()).toBe(0);
      expect(server.getUpsertCalls()).toBe(0);

      const noClientRuntime = createCloudSyncRuntime({
        db: dbWrap.db,
        getSupabase: () => null,
        getAuthState: () => ({ status: 'signed_in', userId: 'u-1' }),
        cursorStorage: createMemoryCursorStorage(),
        onAfterRestore: async () => undefined,
        appVersion: '1.0.0',
        now: () => FIXED_NOW,
      });
      expect(await noClientRuntime.syncOnSignIn()).toEqual({ ok: true, direction: 'noop' });
    } finally {
      dbWrap.close();
    }
  });

  // 11. Negative guardrail: corrupt cloud payload aborts restore and preserves existing local SQLite rows
  it('rejects corrupt cloud payloads before touching SQLite and preserves local tasks', async () => {
    const dbWrap = await createMigratedTestDb();
    const server = createMockSupabaseServer();
    try {
      createTaskRepo(dbWrap.db).create({ title: 'Precious local task' }, FIXED_NOW);

      server.rows.set('user-corrupt', {
        user_id: 'user-corrupt',
        schema_version: 99,
        updated_at_ms: FIXED_NOW + 1000,
        payload: {
          schemaVersion: 99,
          appVersion: '1.0.0',
          exportedAt: FIXED_NOW,
          data: {
            projects: [],
            tasks: [{ id: 'bad', projectId: 'missing-project' }],
          },
        },
      });

      const runtime = createCloudSyncRuntime({
        db: dbWrap.db,
        getSupabase: () => server.client,
        getAuthState: () => ({ status: 'signed_in', userId: 'user-corrupt' }),
        cursorStorage: createMemoryCursorStorage(),
        onAfterRestore: async () => undefined,
        appVersion: '1.0.0',
        now: () => FIXED_NOW,
      });

      const res = await runtime.forceRestoreFromCloud();
      expect(res.ok).toBe(false);
      expect(res.restored).toBe(false);
      expect(useSyncStore.getState().status).toBe('error');

      const tasksAfter = createTaskRepo(dbWrap.db).listAllActive();
      expect(tasksAfter).toHaveLength(1);
      expect(tasksAfter[0].title).toBe('Precious local task');
    } finally {
      dbWrap.close();
    }
  });

  // 12. Negative guardrail: offline Supabase error never throws and sets useSyncStore.status = offline
  it('handles offline network failures gracefully and updates useSyncStore to offline', async () => {
    const dbWrap = await createMigratedTestDb();
    const server = createMockSupabaseServer({
      failNextWith: new TypeError('Network request failed'),
    });
    try {
      const runtime = createCloudSyncRuntime({
        db: dbWrap.db,
        getSupabase: () => server.client,
        getAuthState: () => ({ status: 'signed_in', userId: 'user-offline' }),
        cursorStorage: createMemoryCursorStorage(),
        onAfterRestore: async () => undefined,
        appVersion: '1.0.0',
        now: () => FIXED_NOW,
      });

      const res = await runtime.syncOnSignIn();
      expect(res.ok).toBe(false);
      expect(useSyncStore.getState().status).toBe('offline');
      expect(useSyncStore.getState().lastError).toContain('Offline');
    } finally {
      dbWrap.close();
    }
  });

  // 13. Negative guardrail: wiring present in login/settings/_layout/auth-service with zero hardcoded Supabase creds
  it('verifies Cloud Sync wiring in screens/services with zero hardcoded credentials', () => {
    const root = process.cwd();
    const loginSrc = fs.readFileSync(path.join(root, 'src', 'app', 'login.tsx'), 'utf8');
    const settingsSrc = fs.readFileSync(path.join(root, 'src', 'app', 'settings.tsx'), 'utf8');
    const layoutSrc = fs.readFileSync(path.join(root, 'src', 'app', '_layout.tsx'), 'utf8');
    const authSrc = fs.readFileSync(path.join(root, 'src', 'services', 'auth-service.ts'), 'utf8');
    const syncSrc = fs.readFileSync(path.join(root, 'src', 'services', 'cloud-sync-runtime.ts'), 'utf8');

    expect(loginSrc).toContain('cloudSyncRuntime.syncOnSignIn');
    expect(settingsSrc).toContain('cloudSyncRuntime.syncNow');
    expect(settingsSrc).toContain('cloudSyncRuntime.forceRestoreFromCloud');
    expect(layoutSrc).toContain('useCloudSyncAutoSync');
    expect(authSrc).toContain('cloudSyncRuntime.clearLocalSyncState');

    for (const src of [loginSrc, settingsSrc, layoutSrc, authSrc, syncSrc]) {
      expect(src).not.toMatch(/supabase\.co/i);
    }
  });

  // 14. Architectural guardrail: zero direct @/db/(client|schema), @react-navigation/*, or callback Pressable styles in UI
  it('enforces zero direct DB imports, @react-navigation/* imports, or callback Pressable styles across src/app and src/components', () => {
    const root = process.cwd();
    const uiFiles = [
      ...walkFiles(path.join(root, 'src', 'app')),
      ...walkFiles(path.join(root, 'src', 'components')),
    ];
    const violations: string[] = [];
    const callbackPressable: string[] = [];

    for (const file of uiFiles) {
      const content = fs.readFileSync(file, 'utf8');
      if (
        /@\/db\/(client|schema)/.test(content) ||
        content.includes('@react-navigation/')
      ) {
        violations.push(path.relative(root, file));
      }
      if (/style=\{\(\s*\{\s*pressed/.test(content)) {
        callbackPressable.push(path.relative(root, file));
      }
    }

    expect(violations).toEqual([]);
    expect(callbackPressable).toEqual([]);
  });
});
