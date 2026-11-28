/**
 * @jest-environment node
 */
import fs from 'node:fs';
import path from 'node:path';
import { NOTIFICATION_ACTIONS } from '@/services/notification-driver';
import {
  DEFAULT_TAP_ACTION_ID,
  extractNotificationResponsePayload,
  formatReminderOffsetLabel,
  REMINDER_OFFSET_OPTIONS,
} from '@/utils/reminder-helpers';

function walkFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else if (full.endsWith('.ts') || full.endsWith('.tsx')) out.push(full);
  }
  return out;
}

describe('Part 3b-ii: Reminder helpers, notification payload extraction & Phase 3b guardrails', () => {
  // 1. Happy path: formats full and compact reminder offset labels accurately
  it('formats full and compact reminder offset labels cleanly', () => {
    expect(formatReminderOffsetLabel(null, false)).toBe('No reminder');
    expect(formatReminderOffsetLabel(null, true)).toBe('Off');
    expect(formatReminderOffsetLabel(0, false)).toBe('At time');
    expect(formatReminderOffsetLabel(15, false)).toBe('15m before');
    expect(formatReminderOffsetLabel(15, true)).toBe('15m');
    expect(formatReminderOffsetLabel(60, false)).toBe('1h before');
    expect(formatReminderOffsetLabel(60, true)).toBe('1h');
    expect(REMINDER_OFFSET_OPTIONS).toHaveLength(6);
  });

  // 2. Happy path: extracts foreground custom action response (ACTION_DONE)
  it('extracts custom Done action from a foreground NotificationResponse payload', () => {
    const extracted = extractNotificationResponsePayload({
      actionIdentifier: NOTIFICATION_ACTIONS.done,
      notification: {
        request: {
          identifier: 'notif-123',
          content: {
            data: {
              kind: 'task-reminder',
              taskId: 'task-abc',
              triggerAt: 1795860000000,
            },
          },
        },
      },
    });

    expect(extracted).toEqual({
      actionIdentifier: NOTIFICATION_ACTIONS.done,
      notificationId: 'notif-123',
      kind: 'task-reminder',
      taskId: 'task-abc',
      isDefaultTap: false,
      isCustomAction: true,
    });
  });

  // 3. Happy path: extracts background expo-task-manager wrapped response (ACTION_SNOOZE_10M)
  it('extracts Snooze action from a wrapped expo-task-manager background payload', () => {
    const extracted = extractNotificationResponsePayload({
      response: {
        actionIdentifier: NOTIFICATION_ACTIONS.snooze10m,
        notification: {
          request: {
            identifier: 'bg-notif-456',
            content: {
              data: {
                kind: 'task-reminder',
                taskId: 'task-xyz',
              },
            },
          },
        },
      },
    });

    expect(extracted?.isCustomAction).toBe(true);
    expect(extracted?.isDefaultTap).toBe(false);
    expect(extracted?.taskId).toBe('task-xyz');
    expect(extracted?.notificationId).toBe('bg-notif-456');
  });

  // 4. Happy path: default notification body tap flags isDefaultTap=true for task navigation
  it('identifies default notification tap for navigating to /task/[id]', () => {
    const extracted = extractNotificationResponsePayload({
      actionIdentifier: DEFAULT_TAP_ACTION_ID,
      notification: {
        request: {
          identifier: 'tap-789',
          content: {
            data: {
              kind: 'task-reminder',
              taskId: 'task-open-me',
            },
          },
        },
      },
    });

    expect(extracted?.isDefaultTap).toBe(true);
    expect(extracted?.isCustomAction).toBe(false);
    expect(extracted?.taskId).toBe('task-open-me');
  });

  // 5. Happy path: root layout and DatabaseProvider wire init, listeners, and launch reconciler
  it('verifies _layout.tsx and provider.tsx wire notification runtime and launch reconciliation', () => {
    const root = process.cwd();
    const layout = fs.readFileSync(path.join(root, 'src', 'app', '_layout.tsx'), 'utf8');
    const provider = fs.readFileSync(path.join(root, 'src', 'db', 'provider.tsx'), 'utf8');

    expect(layout).toContain('initNotificationRuntime');
    expect(layout).toContain('useNotificationListeners');
    expect(provider).toContain('reconcileOnLaunch');
  });

  // 6. Negative guardrail: malformed / null payloads return null cleanly without throwing
  it('returns null safely for null, primitive, or empty payloads', () => {
    expect(extractNotificationResponsePayload(null)).toBeNull();
    expect(extractNotificationResponsePayload(undefined)).toBeNull();
    expect(extractNotificationResponsePayload('bad-payload')).toBeNull();
    expect(extractNotificationResponsePayload(42)).toBeNull();
  });

  // 7. Negative guardrail: unknown action identifiers & invalid kinds are never treated as custom actions
  it('rejects unknown action identifiers and unknown notification kinds safely', () => {
    const extracted = extractNotificationResponsePayload({
      actionIdentifier: 'UNKNOWN_RANDOM_ACTION',
      notification: {
        request: {
          identifier: 'weird-1',
          content: {
            data: {
              kind: 'malicious-kind',
              taskId: '   ',
            },
          },
        },
      },
    });

    expect(extracted?.isCustomAction).toBe(false);
    expect(extracted?.isDefaultTap).toBe(false);
    expect(extracted?.kind).toBeNull();
    expect(extracted?.taskId).toBeNull();
  });

  // 8. Negative guardrail: reconcileOnLaunch never calls requestPermission (no blind first-launch prompts)
  it('ensures reconcileOnLaunch checks permission status without blindly prompting on launch', () => {
    const root = process.cwd();
    const runtimeSrc = fs.readFileSync(
      path.join(root, 'src', 'services', 'notification-runtime.ts'),
      'utf8'
    );
    const reconcileBlock = runtimeSrc.slice(
      runtimeSrc.indexOf('async reconcileOnLaunch'),
      runtimeSrc.indexOf('async ensurePermissionAndSyncTask')
    );
    expect(reconcileBlock).toContain('getPermissionStatus');
    expect(reconcileBlock).not.toContain('requestPermission');
  });

  // 9. Negative guardrail: zero direct DB imports or @react-navigation/* imports across UI files
  it('enforces zero direct @/db/(client|schema) and zero @react-navigation/* imports in UI files', () => {
    const root = process.cwd();
    const uiFiles = [
      ...walkFiles(path.join(root, 'src', 'app')),
      ...walkFiles(path.join(root, 'src', 'components')),
    ];
    const violations: string[] = [];

    for (const file of uiFiles) {
      const content = fs.readFileSync(file, 'utf8');
      if (/@\/db\/(client|schema)/.test(content) || content.includes('@react-navigation/')) {
        violations.push(path.relative(root, file));
      }
    }

    expect(violations).toEqual([]);
  });

  // 10. Negative guardrail: zero callback-form Pressable styles across all UI files
  it('enforces zero callback-form Pressable style props across src/app and src/components', () => {
    const root = process.cwd();
    const uiFiles = [
      ...walkFiles(path.join(root, 'src', 'app')),
      ...walkFiles(path.join(root, 'src', 'components')),
    ];
    const offenders: string[] = [];

    for (const file of uiFiles) {
      const content = fs.readFileSync(file, 'utf8');
      if (/style=\{\(\s*\{\s*pressed/.test(content)) {
        offenders.push(path.relative(root, file));
      }
    }

    expect(offenders).toEqual([]);
  });
});
