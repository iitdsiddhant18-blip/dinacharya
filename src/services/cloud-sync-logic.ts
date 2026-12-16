export const CLOUD_WORKSPACES_TABLE = 'user_workspaces';
export const SYNC_DEBOUNCE_MS = 4000;
export const SYNC_RESUME_MIN_INTERVAL_MS = 30_000;

export type SyncDirection = 'push' | 'pull' | 'noop';

export interface CloudWorkspaceRow {
  user_id: string;
  schema_version: number;
  payload: unknown;
  updated_at_ms: number;
  updated_at?: string;
}

function canonicalizeValue(value: unknown, stripTopLevelExportedAt: boolean): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => canonicalizeValue(item, false));
  }
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    const keys = Object.keys(record).sort();
    for (const key of keys) {
      if (stripTopLevelExportedAt && key === 'exportedAt') {
        continue;
      }
      const field = record[key];
      if (field !== undefined) {
        sorted[key] = canonicalizeValue(field, false);
      }
    }
    return sorted;
  }
  return value;
}

function fnv1a32Hex(input: string, seed: number): string {
  let hash = seed >>> 0;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

export function computeWorkspaceFingerprint(payload: Record<string, unknown>): string {
  const canonical = JSON.stringify(canonicalizeValue(payload, true));
  const h1 = fnv1a32Hex(canonical, 0x811c9dc5);
  const h2 = fnv1a32Hex(canonical, 0x9e3779b9);
  return `${h1}${h2}`;
}

export function isWorkspaceEffectivelyEmpty(payload: unknown): boolean {
  if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) {
    return false;
  }

  const data = (payload as { data?: unknown }).data;
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    return false;
  }

  const d = data as Record<string, unknown>;
  if (
    !Array.isArray(d.projects) ||
    !Array.isArray(d.tasks) ||
    !Array.isArray(d.habits) ||
    !Array.isArray(d.habitLogs) ||
    !Array.isArray(d.focusSessions)
  ) {
    return false;
  }

  const locations = Array.isArray(d.locations) ? d.locations : [];
  const tags = Array.isArray(d.tags) ? d.tags : [];
  const alarms = Array.isArray(d.alarms) ? d.alarms : [];
  const alarmLogs = Array.isArray(d.alarmLogs) ? d.alarmLogs : [];

  if (
    d.tasks.length > 0 ||
    d.habits.length > 0 ||
    d.habitLogs.length > 0 ||
    d.focusSessions.length > 0 ||
    locations.length > 0 ||
    tags.length > 0 ||
    alarms.length > 0 ||
    alarmLogs.length > 0
  ) {
    return false;
  }

  const nonInboxProjects = d.projects.filter(
    (proj) =>
      proj !== null &&
      typeof proj === 'object' &&
      (proj as { id?: unknown }).id !== 'inbox'
  );

  return nonInboxProjects.length === 0;
}

export function decideSyncDirection(params: {
  hasCloudRow: boolean;
  cloudUpdatedAtMs: number | null;
  cloudFingerprint: string | null;
  localFingerprint: string;
  localIsEmpty: boolean;
  lastSyncedAtMs: number | null;
  lastUploadedFingerprint: string | null;
}): SyncDirection {
  if (!params.hasCloudRow) {
    return 'push';
  }

  if (
    params.cloudFingerprint !== null &&
    params.cloudFingerprint === params.localFingerprint
  ) {
    return 'noop';
  }

  if (params.localIsEmpty) {
    return 'pull';
  }

  const localChangedSinceSync =
    params.lastUploadedFingerprint !== null &&
    params.localFingerprint !== params.lastUploadedFingerprint;

  const cloudNewerThanLastSync =
    params.cloudUpdatedAtMs !== null &&
    (params.lastSyncedAtMs === null ||
      params.cloudUpdatedAtMs > params.lastSyncedAtMs);

  if (cloudNewerThanLastSync && !localChangedSinceSync) {
    return 'pull';
  }

  if (localChangedSinceSync) {
    return 'push';
  }

  if (params.cloudUpdatedAtMs !== null && params.lastSyncedAtMs === null) {
    return 'push';
  }

  return 'noop';
}

export function formatLastSyncedLabel(
  lastSyncedAtMs: number | null,
  nowMs: number = Date.now()
): string {
  if (lastSyncedAtMs === null) {
    return 'Not synced yet';
  }

  const elapsedMs = Math.max(0, nowMs - lastSyncedAtMs);
  if (elapsedMs < 60_000) {
    return 'Synced just now';
  }
  if (elapsedMs < 3_600_000) {
    const mins = Math.floor(elapsedMs / 60_000);
    return `Synced ${mins}m ago`;
  }
  if (elapsedMs < 86_400_000) {
    const hours = Math.floor(elapsedMs / 3_600_000);
    return `Synced ${hours}h ago`;
  }
  const days = Math.floor(elapsedMs / 86_400_000);
  return `Synced ${days}d ago`;
}

const OFFLINE_ERROR_PATTERN =
  /network\s+request\s+failed|failed\s+to\s+fetch|networkerror|offline|econnrefused|enotfound|econnreset|etimedout|timed?\s*out/i;

export function classifySyncError(err: unknown): {
  isOffline: boolean;
  message: string;
} {
  let rawMessage = 'Unable to reach cloud sync right now.';
  if (err instanceof Error && err.message.trim()) {
    rawMessage = err.message.trim();
  } else if (
    err !== null &&
    typeof err === 'object' &&
    typeof (err as { message?: unknown }).message === 'string' &&
    (err as { message: string }).message.trim()
  ) {
    rawMessage = (err as { message: string }).message.trim();
  } else if (typeof err === 'string' && err.trim()) {
    rawMessage = err.trim();
  }

  const singleLine = rawMessage.split(/\r?\n/)[0].trim().slice(0, 160);
  if (OFFLINE_ERROR_PATTERN.test(singleLine)) {
    return {
      isOffline: true,
      message: 'Offline — changes saved locally and will sync when back online.',
    };
  }

  return {
    isOffline: false,
    message: singleLine || 'Cloud sync error occurred.',
  };
}
