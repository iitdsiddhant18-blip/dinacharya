/**
 * @jest-environment node
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  applyRepeatPreset,
  evaluatePermissionHealth,
  findNextEnabledAlarm,
  formatDayShortLabel,
  formatWakeUpLogBadge,
  stepAlarmTime,
  toggleRepeatDay,
} from '@/utils/alarm-ui-helpers';

const HOUR_MS = 60 * 60_000;
const DAY_MS = 24 * HOUR_MS;

// Wednesday 2026-12-16 07:30 local
const FIXED_NOW = new Date(2026, 11, 16, 7, 30, 0, 0).getTime();

function walkTsFiles(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkTsFiles(full, out);
    else if (full.endsWith('.ts') || full.endsWith('.tsx')) out.push(full);
  }
  return out;
}

describe('Phase 9b: Standalone Daily Alarms Screen, Editor Modal & Wake-Up Insights', () => {
  // 1. toggleRepeatDay toggles on/off, sorts, and deduplicates
  it('toggleRepeatDay toggles days on/off and always returns a sorted, deduplicated array', () => {
    expect(toggleRepeatDay([5, 1, 1], 3)).toEqual([1, 3, 5]);
    expect(toggleRepeatDay([1, 3, 5], 3)).toEqual([1, 5]);
    expect(toggleRepeatDay([], 0)).toEqual([0]);
    expect(toggleRepeatDay([6], 6)).toEqual([]);
  });

  // 2. applyRepeatPreset maps presets cleanly
  it('applyRepeatPreset maps once, weekdays, weekends, and everyday to exact day arrays', () => {
    expect(applyRepeatPreset('once')).toEqual([]);
    expect(applyRepeatPreset('weekdays')).toEqual([1, 2, 3, 4, 5]);
    expect(applyRepeatPreset('weekends')).toEqual([0, 6]);
    expect(applyRepeatPreset('everyday')).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  // 3. stepAlarmTime wraps forward and backward across midnight
  it('stepAlarmTime wraps cleanly across midnight forward and backward', () => {
    expect(stepAlarmTime(23, 55, 15)).toEqual({ hour: 0, minute: 10 });
    expect(stepAlarmTime(0, 5, -15)).toEqual({ hour: 23, minute: 50 });
    expect(stepAlarmTime(6, 30, 5)).toEqual({ hour: 6, minute: 35 });
  });

  // 4. findNextEnabledAlarm ignores disabled alarms & finds earliest trigger
  it('findNextEnabledAlarm ignores disabled alarms and picks the earliest upcoming alarm', () => {
    const alarms = [
      {
        id: 'off',
        label: 'Disabled Earlier',
        hour: 7,
        minute: 40,
        repeatDaysJson: '[]',
        enabled: false,
        nextTriggerAt: FIXED_NOW + 10 * 60_000,
      },
      {
        id: 'later-today',
        label: 'Study',
        hour: 9,
        minute: 0,
        repeatDaysJson: '[1,2,3,4,5]',
        enabled: true,
        nextTriggerAt: FIXED_NOW + 90 * 60_000,
      },
      {
        id: 'soonest',
        label: 'College',
        hour: 8,
        minute: 15,
        repeatDaysJson: '[]',
        enabled: true,
        nextTriggerAt: null,
      },
    ];

    const picked = findNextEnabledAlarm(alarms, FIXED_NOW);
    expect(picked).not.toBeNull();
    expect(picked?.alarm.id).toBe('soonest');
    expect(picked?.timeLabel).toBe('8:15 AM');
    expect(picked?.countdownLabel).toBe('Rings in 45m');

    expect(
      findNextEnabledAlarm(
        alarms.map((a) => ({ ...a, enabled: false })),
        FIXED_NOW
      )
    ).toBeNull();
  });

  // 5. evaluatePermissionHealth checks native support & 3 Android permissions
  it('evaluatePermissionHealth flags missing permissions, native rebuild state, and allReady state accurately', () => {
    const missingTwo = evaluatePermissionHealth(
      { exactAlarm: true, fullScreenIntent: false, notifications: false },
      true
    );
    expect(missingTwo.allReady).toBe(false);
    expect(missingTwo.missingCount).toBe(2);
    expect(missingTwo.needsNativeRebuild).toBe(false);

    const allReady = evaluatePermissionHealth(
      { exactAlarm: true, fullScreenIntent: true, notifications: true },
      true
    );
    expect(allReady.allReady).toBe(true);
    expect(allReady.missingCount).toBe(0);
    expect(allReady.needsNativeRebuild).toBe(false);

    const needsRebuild = evaluatePermissionHealth(
      { exactAlarm: false, fullScreenIntent: false, notifications: false },
      false
    );
    expect(needsRebuild.allReady).toBe(false);
    expect(needsRebuild.needsNativeRebuild).toBe(true);
    expect(needsRebuild.missingCount).toBe(3);
  });

  // 6. formatWakeUpLogBadge classifies on-time, snoozed, delayed, and missed logs
  it('formatWakeUpLogBadge classifies on-time, snoozed, delayed, and missed logs accurately', () => {
    expect(
      formatWakeUpLogBadge({ status: 'awake', snoozeCount: 0, wakeDelayMinutes: 2 })
    ).toEqual({ text: 'On time · 0 snoozes', tone: 'success' });

    expect(
      formatWakeUpLogBadge({ status: 'awake', snoozeCount: 1, wakeDelayMinutes: 5 })
    ).toEqual({ text: '1 snooze · +5m', tone: 'warning' });

    expect(
      formatWakeUpLogBadge({ status: 'awake', snoozeCount: 3, wakeDelayMinutes: 18 })
    ).toEqual({ text: '3 snoozes · +18m', tone: 'warning' });

    expect(
      formatWakeUpLogBadge({ status: 'awake', snoozeCount: 0, wakeDelayMinutes: 12 })
    ).toEqual({ text: 'Awake · +12m', tone: 'warning' });

    expect(
      formatWakeUpLogBadge({ status: 'missed', snoozeCount: 0, wakeDelayMinutes: null })
    ).toEqual({ text: 'Missed', tone: 'danger' });
  });

  // 7. formatDayShortLabel avoids UTC timezone off-by-one drift
  it('formatDayShortLabel formats YYYY-MM-DD local dates cleanly without off-by-one drift', () => {
    const wed = new Date(2026, 11, 16, 12, 0, 0, 0);
    expect(wed.getDay()).toBe(3);
    expect(formatDayShortLabel('2026-12-16')).toBe('Wed 16');
    expect(formatDayShortLabel('2026-12-14')).toBe('Mon 14');
    expect(formatDayShortLabel('invalid-key')).toBe('invalid-key');
  });

  // 8. Route registration & 1-tap entry points exist in _layout, more.tsx, and today.tsx
  it('registers /alarms in _layout.tsx and adds 1-tap entry points in more.tsx and today.tsx', () => {
    const root = process.cwd();
    expect(fs.existsSync(path.join(root, 'src', 'app', 'alarms.tsx'))).toBe(true);

    const layoutSrc = fs.readFileSync(path.join(root, 'src', 'app', '_layout.tsx'), 'utf8');
    const moreSrc = fs.readFileSync(path.join(root, 'src', 'app', '(tabs)', 'more.tsx'), 'utf8');
    const todaySrc = fs.readFileSync(path.join(root, 'src', 'app', '(tabs)', 'today.tsx'), 'utf8');

    expect(layoutSrc).toContain('name="alarms"');
    expect(moreSrc).toContain("'/alarms'");
    expect(moreSrc).toContain('Alarms & Wake-Up');
    expect(todaySrc).toContain("'/alarms'");
    expect(todaySrc).toContain('AlarmClock');
  });

  // 9. Components & hook wire Phase 9a runtime, analytics, Android shortcuts, and preview safely
  it('wires AlarmEditorModal, WakeUpInsightsPanel, use-alarms hook, and alarms.tsx to Phase 9a runtime APIs', () => {
    const root = process.cwd();
    const editorSrc = fs.readFileSync(
      path.join(root, 'src', 'components', 'alarms', 'AlarmEditorModal.tsx'),
      'utf8'
    );
    const insightsSrc = fs.readFileSync(
      path.join(root, 'src', 'components', 'alarms', 'WakeUpInsightsPanel.tsx'),
      'utf8'
    );
    const hookSrc = fs.readFileSync(
      path.join(root, 'src', 'hooks', 'use-alarms.ts'),
      'utf8'
    );
    const screenSrc = fs.readFileSync(
      path.join(root, 'src', 'app', 'alarms.tsx'),
      'utf8'
    );

    expect(hookSrc).toContain('alarmRuntime');
    expect(hookSrc).toContain('computeWakeUpStats');
    expect(hookSrc).toContain('openFullScreenIntentSettings');
    expect(hookSrc).toContain('openBatteryOptimizationSettings');
    expect(hookSrc).toContain('previewAlarmScreen');
    expect(editorSrc).toContain('@react-native-community/datetimepicker');
    expect(editorSrc).toContain('computeNextAlarmTriggerAt');
    expect(insightsSrc).toContain('WakeUpStats');
    expect(insightsSrc).toContain('onLogManualWakeUp');
    expect(screenSrc).toContain('openFullScreenIntentSettings');
    expect(screenSrc).toContain('openBatteryOptimizationSettings');
    expect(screenSrc).toContain('previewAlarm(');
  });

  // 10. Negative guardrail: malformed repeatDaysJson never throws in findNextEnabledAlarm
  it('handles malformed repeatDaysJson safely inside findNextEnabledAlarm without throwing', () => {
    const result = findNextEnabledAlarm(
      [
        {
          id: 'bad-json',
          label: 'Corrupt Repeat',
          hour: 6,
          minute: 45,
          repeatDaysJson: '{not-valid-json',
          enabled: true,
          nextTriggerAt: null,
        },
      ],
      FIXED_NOW
    );
    expect(result).not.toBeNull();
    expect(result?.triggerAtMs).toBeGreaterThan(FIXED_NOW);
    expect(result?.triggerAtMs).toBeLessThanOrEqual(FIXED_NOW + DAY_MS);
  });

  // 11. Negative guardrail: zero direct DB or native module imports in Phase 9b UI files
  it('keeps Phase 9b screens and components free of direct @/db/(client|schema) and dinacharya-alarm imports', () => {
    const root = process.cwd();
    const uiTargets = [
      path.join(root, 'src', 'app', 'alarms.tsx'),
      path.join(root, 'src', 'components', 'alarms', 'AlarmEditorModal.tsx'),
      path.join(root, 'src', 'components', 'alarms', 'WakeUpInsightsPanel.tsx'),
    ];

    for (const file of uiTargets) {
      const content = fs.readFileSync(file, 'utf8');
      expect(content).not.toMatch(/@\/db\/(client|schema)/);
      expect(content).not.toMatch(/from\s+['"]dinacharya-alarm['"]/);
    }
  });

  // 12. Negative guardrail: zero @react-navigation/* or callback Pressable styles across all UI files
  it('ensures zero @react-navigation/* imports and zero callback-form Pressable style props across src/app and src/components', () => {
    const root = process.cwd();
    const uiFiles = [
      ...walkTsFiles(path.join(root, 'src', 'app')),
      ...walkTsFiles(path.join(root, 'src', 'components')),
    ];

    for (const file of uiFiles) {
      const content = fs.readFileSync(file, 'utf8');
      expect(content).not.toMatch(/@react-navigation\/(native|core)/);
      expect(content).not.toMatch(/style=\{\(\s*\{\s*pressed/);
    }
  });

  // 13. Negative guardrail: Phase 9a native/DB/backup core files remain unmodified by Phase 9b
  it('ensures modules/dinacharya-alarm, app.json, package.json, src/db/schema.ts, and backup-service.ts have no Phase 9b modifications', () => {
    const root = process.cwd();
    const protectedDiff = execFileSync(
      'git',
      [
        'diff',
        '--name-only',
        'HEAD',
        '--',
        'modules/dinacharya-alarm',
        'app.json',
        'package.json',
        'src/db/schema.ts',
        'src/services/backup-service.ts',
      ],
      { cwd: root, encoding: 'utf8' }
    ).trim();
    expect(protectedDiff).toBe('');
  });

  // 14. Architectural guardrail: no root android/ or app/ directories
  it('enforces clean CNG architecture with src/app/ as sole router root and no root android/', () => {
    const root = process.cwd();
    expect(fs.existsSync(path.join(root, 'android'))).toBe(false);
    expect(fs.existsSync(path.join(root, 'ios'))).toBe(false);
    expect(fs.existsSync(path.join(root, 'app'))).toBe(false);
    expect(fs.existsSync(path.join(root, 'src', 'app', '_layout.tsx'))).toBe(true);
  });
});
