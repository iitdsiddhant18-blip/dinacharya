import { z } from 'zod';

export const LOCK_TIMEOUT_SECONDS_OPTIONS = [0, 30, 60, 300] as const;
export type LockTimeoutSeconds = (typeof LOCK_TIMEOUT_SECONDS_OPTIONS)[number];

export const appLockPreferencesSchema = z.object({
  enabled: z.boolean(),
  graceSeconds: z.number().int().min(0).max(3600),
});

export type AppLockPreferences = z.infer<typeof appLockPreferencesSchema>;

export const DEFAULT_APP_LOCK_PREFERENCES: AppLockPreferences = {
  enabled: false,
  graceSeconds: 30,
};

export function parseAppLockPreferences(
  raw: string | null | undefined
): AppLockPreferences {
  if (!raw) {
    return { ...DEFAULT_APP_LOCK_PREFERENCES };
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    const res = appLockPreferencesSchema.safeParse(parsed);
    return res.success ? res.data : { ...DEFAULT_APP_LOCK_PREFERENCES };
  } catch {
    return { ...DEFAULT_APP_LOCK_PREFERENCES };
  }
}

/**
 * Determines whether the app should show the biometric/device lock gate
 * when returning from background to foreground.
 */
export function shouldLockOnForegroundResume(params: {
  enabled: boolean;
  lastBackgroundAtMs: number | null;
  nowMs: number;
  graceSeconds: number;
}): boolean {
  if (!params.enabled) {
    return false;
  }
  if (params.lastBackgroundAtMs === null) {
    return true;
  }
  const elapsedMs = Math.max(0, params.nowMs - params.lastBackgroundAtMs);
  return elapsedMs >= params.graceSeconds * 1000;
}

export function formatLockGraceLabel(graceSeconds: number): string {
  if (graceSeconds === 0) return 'Immediately';
  if (graceSeconds < 60) return `After ${graceSeconds}s`;
  const mins = Math.round(graceSeconds / 60);
  return `After ${mins}m`;
}
