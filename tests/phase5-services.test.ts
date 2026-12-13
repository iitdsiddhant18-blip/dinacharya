/**
 * @jest-environment node
 */
import type { LocationRecord, TaskRecord } from '@/db/types';
import {
  DEFAULT_APP_LOCK_PREFERENCES,
  formatLockGraceLabel,
  parseAppLockPreferences,
  shouldLockOnForegroundResume,
} from '@/services/biometric-lock-service';
import {
  buildActiveGeofenceRegions,
  computeHaversineMeters,
  dispatchGeofenceTransition,
  GEOFENCE_COOLDOWN_MS,
  isPointInsideGeofence,
  MAX_GEOFENCE_RADIUS_METERS,
  MIN_GEOFENCE_RADIUS_METERS,
  validateCoordinates,
  validateGeofenceRadius,
} from '@/services/geofence-service';
import {
  NOTIFICATION_CHANNELS,
  type NotificationDriver,
  type ScheduleNotificationRequest,
} from '@/services/notification-driver';
import {
  normalizeVoiceTranscript,
  parseSharedContent,
  parseVoiceTaskTranscript,
} from '@/services/voice-share-service';
import { buildTodayWidgetSnapshot } from '@/services/widget-snapshot-service';

const FIXED_NOW = new Date(2026, 11, 13, 14, 0, 0, 0).getTime(); // Sun Dec 13 2026 14:00 local
const MIN_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MIN_MS;

function makeLocation(
  overrides: Partial<LocationRecord> = {}
): LocationRecord {
  return {
    id: overrides.id ?? 'loc-1',
    name: overrides.name ?? 'Home',
    lat: overrides.lat ?? 12.9716,
    lng: overrides.lng ?? 77.5946,
    radiusM: overrides.radiusM ?? 150,
    createdAt: overrides.createdAt ?? FIXED_NOW - DAY_MS,
    updatedAt: overrides.updatedAt ?? FIXED_NOW - DAY_MS,
    deletedAt: overrides.deletedAt ?? null,
    syncState: overrides.syncState ?? 'dirty',
  };
}

function makeTask(overrides: Partial<TaskRecord> = {}): TaskRecord {
  return {
    id: overrides.id ?? 'task-1',
    title: overrides.title ?? 'Sample task',
    notes: overrides.notes ?? null,
    projectId: overrides.projectId ?? 'inbox',
    dueAt: overrides.dueAt ?? null,
    hasTime: overrides.hasTime ?? false,
    priority: overrides.priority ?? 0,
    status: overrides.status ?? 'todo',
    completedAt: overrides.completedAt ?? null,
    isPinned: overrides.isPinned ?? false,
    parentId: overrides.parentId ?? null,
    sortOrder: overrides.sortOrder ?? FIXED_NOW,
    repeatRule: overrides.repeatRule ?? null,
    repeatEndAt: overrides.repeatEndAt ?? null,
    reminderOffsetMin: overrides.reminderOffsetMin ?? null,
    locationId: overrides.locationId ?? null,
    createdAt: overrides.createdAt ?? FIXED_NOW - DAY_MS,
    updatedAt: overrides.updatedAt ?? FIXED_NOW - DAY_MS,
    deletedAt: overrides.deletedAt ?? null,
    syncState: overrides.syncState ?? 'dirty',
  };
}

function createMockDriver(): {
  driver: NotificationDriver;
  scheduled: ScheduleNotificationRequest[];
} {
  const scheduled: ScheduleNotificationRequest[] = [];
  const driver: NotificationDriver = {
    ensureSetup: jest.fn(async () => {}),
    getPermissionStatus: jest.fn(async () => 'granted' as const),
    requestPermission: jest.fn(async () => 'granted' as const),
    schedule: jest.fn(async (req: ScheduleNotificationRequest) => {
      scheduled.push(req);
      return `notif-${scheduled.length}`;
    }),
    cancel: jest.fn(async () => {}),
    getAllScheduled: jest.fn(async () => []),
  };
  return { driver, scheduled };
}

describe('Part 5a: Geofence, Voice/Share Intake, Widget Snapshot & Biometric Lock Services', () => {
  // 1. Happy path: Haversine distance & geofence containment
  it('computes accurate Haversine distances and point containment inside geofence radius', () => {
    expect(computeHaversineMeters(12.9716, 77.5946, 12.9716, 77.5946)).toBe(0);

    const oneDegLatMeters = computeHaversineMeters(0, 0, 1, 0);
    expect(oneDegLatMeters).toBeGreaterThan(111_000);
    expect(oneDegLatMeters).toBeLessThan(111_400);

    expect(isPointInsideGeofence(12.972, 77.595, 12.9716, 77.5946, 150)).toBe(
      true
    );
    expect(isPointInsideGeofence(12.98, 77.61, 12.9716, 77.5946, 150)).toBe(
      false
    );
  });

  // 2. Happy path: buildActiveGeofenceRegions includes only referenced active todo top-level locations
  it('builds geofence regions only for non-deleted locations linked to active top-level todo tasks', () => {
    const locHome = makeLocation({ id: 'loc-home', name: 'Home', radiusM: 150 });
    const locGym = makeLocation({ id: 'loc-gym', name: 'Gym', radiusM: 200 });
    const locUnused = makeLocation({ id: 'loc-unused', name: 'Office' });
    const locDeleted = makeLocation({
      id: 'loc-del',
      name: 'Old Place',
      deletedAt: FIXED_NOW,
    });

    const tasks: TaskRecord[] = [
      makeTask({ id: 't1', locationId: 'loc-home', status: 'todo' }),
      makeTask({ id: 't2', locationId: 'loc-gym', status: 'done' }),
      makeTask({ id: 't3', locationId: 'loc-gym', parentId: 't1', status: 'todo' }),
      makeTask({ id: 't4', locationId: 'loc-del', status: 'todo' }),
    ];

    const triggerModes = new Map<'loc-home' | string, 'enter' | 'exit' | 'both'>([
      ['loc-home', 'both'],
    ]);

    const regions = buildActiveGeofenceRegions(
      [locHome, locGym, locUnused, locDeleted],
      tasks,
      triggerModes
    );

    expect(regions).toEqual([
      {
        identifier: 'loc-home',
        latitude: locHome.lat,
        longitude: locHome.lng,
        radius: 150,
        notifyOnEnter: true,
        notifyOnExit: true,
      },
    ]);
  });

  // 3. Happy path: dispatchGeofenceTransition schedules reminder on enter/exit
  it('schedules immediate local notification when entering or exiting a matching location', async () => {
    const { driver, scheduled } = createMockDriver();
    const loc = makeLocation({ id: 'loc-1', name: 'Campus' });
    const tasks = [
      makeTask({
        id: 'task-notes',
        title: 'Submit assignment',
        locationId: 'loc-1',
        status: 'todo',
      }),
    ];

    const outcome = await dispatchGeofenceTransition({
      location: loc,
      transition: 'enter',
      triggerMode: 'enter',
      tasks,
      driver,
      nowMs: FIXED_NOW,
    });

    expect(outcome.triggeredTaskIds).toEqual(['task-notes']);
    expect(outcome.suppressedByCooldownCount).toBe(0);
    expect(scheduled).toHaveLength(1);
    expect(scheduled[0]).toMatchObject({
      title: 'Arrived at Campus',
      body: 'Submit assignment',
      triggerAt: FIXED_NOW + 1000,
      channelId: NOTIFICATION_CHANNELS.reminders,
      data: {
        kind: 'task-reminder',
        taskId: 'task-notes',
        triggerAt: FIXED_NOW + 1000,
      },
    });
  });

  // 4. Happy path: cooldown suppresses duplicate GPS jitter triggers within 15m and re-allows after expiry
  it('suppresses duplicate geofence triggers within GEOFENCE_COOLDOWN_MS and fires again after expiry', async () => {
    const { driver, scheduled } = createMockDriver();
    const cooldownTracker = new Map<string, number>();
    const loc = makeLocation({ id: 'loc-1', name: 'Grocery Store' });
    const tasks = [
      makeTask({ id: 't1', title: 'Buy oats', locationId: 'loc-1', status: 'todo' }),
    ];

    const first = await dispatchGeofenceTransition({
      location: loc,
      transition: 'enter',
      triggerMode: 'enter',
      tasks,
      driver,
      nowMs: FIXED_NOW,
      cooldownTracker,
    });
    expect(first.triggeredTaskIds).toEqual(['t1']);

    const jitterRetry = await dispatchGeofenceTransition({
      location: loc,
      transition: 'enter',
      triggerMode: 'enter',
      tasks,
      driver,
      nowMs: FIXED_NOW + 30_000,
      cooldownTracker,
    });
    expect(jitterRetry.triggeredTaskIds).toEqual([]);
    expect(jitterRetry.suppressedByCooldownCount).toBe(1);
    expect(scheduled).toHaveLength(1);

    const afterCooldown = await dispatchGeofenceTransition({
      location: loc,
      transition: 'enter',
      triggerMode: 'enter',
      tasks,
      driver,
      nowMs: FIXED_NOW + GEOFENCE_COOLDOWN_MS,
      cooldownTracker,
    });
    expect(afterCooldown.triggeredTaskIds).toEqual(['t1']);
    expect(afterCooldown.suppressedByCooldownCount).toBe(0);
    expect(scheduled).toHaveLength(2);
  });

  // 5. Happy path: voice transcript normalization and ParserService extraction
  it('strips spoken voice prefixes and extracts due date, time, priority, project, tag, and recurrence', () => {
    expect(normalizeVoiceTranscript('  Add a task to   water plants  ')).toBe(
      'water plants'
    );
    expect(
      normalizeVoiceTranscript('Hey Dinacharya, remind me to call Mom tomorrow!')
    ).toBe('call Mom tomorrow!');

    const parsed = parseVoiceTaskTranscript(
      'Hey Dinacharya, remind me to pay electricity bill tomorrow at 6pm !high #Home @bills every month',
      {
        referenceMs: FIXED_NOW,
        projects: [{ id: 'proj-home', name: 'Home' }],
        tags: [{ id: 'tag-bills', name: 'bills' }],
      }
    );

    expect(parsed.isValid).toBe(true);
    expect(parsed.title).toBe('pay electricity bill');
    expect(parsed.hasTime).toBe(true);
    expect(parsed.dueAt).not.toBeNull();
    const dueDate = new Date(parsed.dueAt!);
    expect(dueDate.getDate()).toBe(14);
    expect(dueDate.getHours()).toBe(18);
    expect(parsed.priority).toBe(3);
    expect(parsed.matchedProjectId).toBe('proj-home');
    expect(parsed.matchedTagIds).toEqual(['tag-bills']);
    expect(parsed.repeatRule).toBe('FREQ=MONTHLY;INTERVAL=1');
  });

  // 6. Happy path: ShareIntakeService handles shared article+URL and bare URL
  it('parses shared subject + URL into title/notes and summarizes bare URLs cleanly', () => {
    const articleShare = parseSharedContent(
      {
        subject: 'Read SQLite WAL tuning !p2 #Backend',
        text: 'Great engineering notes\nhttps://sqlite.org/wal.html',
      },
      {
        referenceMs: FIXED_NOW,
        projects: [{ id: 'proj-be', name: 'Backend' }],
      }
    );

    expect(articleShare.isValid).toBe(true);
    expect(articleShare.title).toBe('Read SQLite WAL tuning');
    expect(articleShare.priority).toBe(2);
    expect(articleShare.matchedProjectId).toBe('proj-be');
    expect(articleShare.extractedUrl).toBe('https://sqlite.org/wal.html');
    expect(articleShare.notes).toContain('Great engineering notes');
    expect(articleShare.notes).toContain('https://sqlite.org/wal.html');

    const bareUrl = parseSharedContent({
      text: 'https://developer.android.com/guide',
    });
    expect(bareUrl.isValid).toBe(true);
    expect(bareUrl.title).toBe('Check developer.android.com/guide');
    expect(bareUrl.notes).toBe('https://developer.android.com/guide');
    expect(bareUrl.extractedUrl).toBe('https://developer.android.com/guide');
  });

  // 7. Happy path: WidgetSnapshotService sorts top tasks by Pinned -> Overdue -> Priority -> Due
  it('builds TodayWidgetSnapshot sorted by Pinned, Overdue, Priority, and Due with accurate counts', () => {
    const dueTodayMorning = new Date(2026, 11, 13, 9, 0, 0, 0).getTime(); // overdue vs 14:00
    const dueTodayEvening = new Date(2026, 11, 13, 20, 0, 0, 0).getTime();

    const tasks: TaskRecord[] = [
      makeTask({ id: 't-none', title: 'Normal untimed', priority: 0, dueAt: null }),
      makeTask({
        id: 't-high',
        title: 'High priority evening',
        priority: 3,
        dueAt: dueTodayEvening,
        hasTime: true,
      }),
      makeTask({
        id: 't-overdue',
        title: 'Overdue morning',
        priority: 1,
        dueAt: dueTodayMorning,
        hasTime: true,
      }),
      makeTask({
        id: 't-pinned',
        title: 'Pinned task',
        isPinned: true,
        priority: 0,
        dueAt: null,
      }),
      makeTask({
        id: 't-done-today',
        title: 'Completed today',
        status: 'done',
        completedAt: FIXED_NOW - 60_000,
      }),
    ];

    const snapshot = buildTodayWidgetSnapshot(tasks, FIXED_NOW, 3);
    expect(snapshot.dateKey).toBe('2026-12-13');
    expect(snapshot.dateLabel).toBe('Sun, 13 Dec');
    expect(snapshot.openCount).toBe(4);
    expect(snapshot.overdueCount).toBe(1);
    expect(snapshot.completedTodayCount).toBe(1);
    expect(snapshot.topTasks.map((t) => t.id)).toEqual([
      't-pinned',
      't-overdue',
      't-high',
    ]);
    expect(snapshot.topTasks[1].isOverdue).toBe(true);
  });

  // 8. Happy path: shouldLockOnForegroundResume grace timeout behavior
  it('evaluates biometric lock on foreground resume across immediate and grace-window thresholds', () => {
    expect(
      shouldLockOnForegroundResume({
        enabled: true,
        lastBackgroundAtMs: FIXED_NOW - 10,
        nowMs: FIXED_NOW,
        graceSeconds: 0,
      })
    ).toBe(true);

    expect(
      shouldLockOnForegroundResume({
        enabled: true,
        lastBackgroundAtMs: FIXED_NOW - 15_000,
        nowMs: FIXED_NOW,
        graceSeconds: 30,
      })
    ).toBe(false);

    expect(
      shouldLockOnForegroundResume({
        enabled: true,
        lastBackgroundAtMs: FIXED_NOW - 30_000,
        nowMs: FIXED_NOW,
        graceSeconds: 30,
      })
    ).toBe(true);

    expect(
      shouldLockOnForegroundResume({
        enabled: true,
        lastBackgroundAtMs: null,
        nowMs: FIXED_NOW,
        graceSeconds: 300,
      })
    ).toBe(true);
  });

  // 9. Happy path: Biometric lock preferences parsing & grace label formatting
  it('round-trips valid AppLockPreferences JSON and formats grace labels cleanly', () => {
    const serialized = JSON.stringify({ enabled: true, graceSeconds: 300 });
    expect(parseAppLockPreferences(serialized)).toEqual({
      enabled: true,
      graceSeconds: 300,
    });
    expect(formatLockGraceLabel(0)).toBe('Immediately');
    expect(formatLockGraceLabel(30)).toBe('After 30s');
    expect(formatLockGraceLabel(60)).toBe('After 1m');
    expect(formatLockGraceLabel(300)).toBe('After 5m');
  });

  // 10. Happy path: coordinate and radius boundary values accepted cleanly
  it('accepts exact valid boundary coordinates and geofence radii', () => {
    expect(() => validateCoordinates(-90, -180)).not.toThrow();
    expect(() => validateCoordinates(90, 180)).not.toThrow();
    expect(validateGeofenceRadius(MIN_GEOFENCE_RADIUS_METERS)).toBe(50);
    expect(validateGeofenceRadius(MAX_GEOFENCE_RADIUS_METERS)).toBe(5000);
  });

  // 11. Negative guardrail: out-of-bounds coordinates & radii rejected
  it('rejects out-of-bounds coordinates and invalid geofence radii', () => {
    expect(() => validateCoordinates(95, 77)).toThrow();
    expect(() => validateCoordinates(12, -185)).toThrow();
    expect(() => validateCoordinates(Number.NaN, 0)).toThrow();
    expect(() => validateGeofenceRadius(10)).toThrow();
    expect(() => validateGeofenceRadius(10_000)).toThrow();
  });

  // 12. Negative guardrail: dispatchGeofenceTransition ignores deleted locations, mismatched modes & completed/deleted tasks
  it('ignores soft-deleted locations, mismatched exit/enter modes, and completed or deleted tasks', async () => {
    const { driver, scheduled } = createMockDriver();
    const deletedLoc = makeLocation({ id: 'loc-del', deletedAt: FIXED_NOW });
    const activeLoc = makeLocation({ id: 'loc-act', deletedAt: null });

    const deletedOutcome = await dispatchGeofenceTransition({
      location: deletedLoc,
      transition: 'enter',
      triggerMode: 'both',
      tasks: [makeTask({ id: 't1', locationId: 'loc-del', status: 'todo' })],
      driver,
      nowMs: FIXED_NOW,
    });
    expect(deletedOutcome.triggeredTaskIds).toEqual([]);

    const mismatchOutcome = await dispatchGeofenceTransition({
      location: activeLoc,
      transition: 'exit',
      triggerMode: 'enter',
      tasks: [makeTask({ id: 't2', locationId: 'loc-act', status: 'todo' })],
      driver,
      nowMs: FIXED_NOW,
    });
    expect(mismatchOutcome.triggeredTaskIds).toEqual([]);

    const inactiveTaskOutcome = await dispatchGeofenceTransition({
      location: activeLoc,
      transition: 'enter',
      triggerMode: 'enter',
      tasks: [
        makeTask({ id: 't3', locationId: 'loc-act', status: 'done' }),
        makeTask({ id: 't4', locationId: 'loc-act', deletedAt: FIXED_NOW }),
        makeTask({ id: 't5', locationId: 'loc-act', parentId: 't3' }),
      ],
      driver,
      nowMs: FIXED_NOW,
    });
    expect(inactiveTaskOutcome.triggeredTaskIds).toEqual([]);
    expect(scheduled).toHaveLength(0);
  });

  // 13. Negative guardrail: empty shared content returns isValid=false cleanly
  it('returns isValid=false for empty or whitespace-only shared payloads without throwing', () => {
    const empty = parseSharedContent({ text: '   \n  ', subject: '', url: null });
    expect(empty.isValid).toBe(false);
    expect(empty.title).toBe('');
    expect(empty.extractedUrl).toBeNull();
  });

  // 14. Negative guardrail: widget snapshot excludes deleted tasks, subtasks & tomorrow future tasks
  it('excludes soft-deleted tasks, level-2 subtasks, and tomorrow tasks from TodayWidgetSnapshot', () => {
    const tomorrowDue = FIXED_NOW + DAY_MS;
    const tasks: TaskRecord[] = [
      makeTask({ id: 't-deleted', title: 'Deleted', deletedAt: FIXED_NOW }),
      makeTask({ id: 't-subtask', title: 'Subtask', parentId: 't-parent' }),
      makeTask({ id: 't-tomorrow', title: 'Tomorrow task', dueAt: tomorrowDue }),
    ];

    const snapshot = buildTodayWidgetSnapshot(tasks, FIXED_NOW, 5);
    expect(snapshot.openCount).toBe(0);
    expect(snapshot.overdueCount).toBe(0);
    expect(snapshot.topTasks).toEqual([]);
  });

  // 15. Negative guardrail: disabled biometric lock never triggers even after hours
  it('never locks on foreground resume when biometric lock is disabled', () => {
    expect(
      shouldLockOnForegroundResume({
        enabled: false,
        lastBackgroundAtMs: FIXED_NOW - 10 * 60 * 60 * 1000,
        nowMs: FIXED_NOW,
        graceSeconds: 0,
      })
    ).toBe(false);
  });

  // 16. Negative guardrail: malformed JSON or invalid graceSeconds falls back to defaults
  it('falls back to DEFAULT_APP_LOCK_PREFERENCES for malformed JSON or invalid graceSeconds', () => {
    expect(parseAppLockPreferences('{bad-json')).toEqual(
      DEFAULT_APP_LOCK_PREFERENCES
    );
    expect(
      parseAppLockPreferences(JSON.stringify({ enabled: true, graceSeconds: -5 }))
    ).toEqual(DEFAULT_APP_LOCK_PREFERENCES);
  });
});
