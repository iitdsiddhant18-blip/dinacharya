/**
 * @jest-environment node
 */
import fs from 'node:fs';
import path from 'node:path';
import { FOCUS_TIMER_PRESETS } from '@/services/focus-service';
import { useFocusStore } from '@/stores/focus-store';
import {
  buildBackupFilename,
  computeBarChartMetrics,
  computeFocusRingGeometry,
  formatBackupSummaryCounts,
} from '@/utils/focus-analytics-ui';

function walkFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else if (full.endsWith('.ts') || full.endsWith('.tsx')) out.push(full);
  }
  return out;
}

describe('Part 4b-ii: Focus/Analytics/Backup UI helpers, FocusStore & Phase 4b guardrails', () => {
  beforeEach(() => {
    useFocusStore.getState().setConfig(FOCUS_TIMER_PRESETS[0].config);
    useFocusStore.getState().setLinkedTaskId(null);
  });

  // 1. Happy path: SVG focus ring geometry at 0%, 50%, and 100% progress
  it('computes accurate SVG strokeDashoffset for 0%, 50%, and 100% focus progress', () => {
    const start = computeFocusRingGeometry({
      size: 220,
      strokeWidth: 12,
      remainingMs: 1500_000,
      totalMs: 1500_000,
    });
    expect(start.progress).toBe(0);
    expect(start.strokeDashoffset).toBeCloseTo(start.circumference, 4);

    const mid = computeFocusRingGeometry({
      size: 220,
      strokeWidth: 12,
      remainingMs: 750_000,
      totalMs: 1500_000,
    });
    expect(mid.progress).toBeCloseTo(0.5, 4);
    expect(mid.strokeDashoffset).toBeCloseTo(mid.circumference / 2, 4);

    const end = computeFocusRingGeometry({
      size: 220,
      strokeWidth: 12,
      remainingMs: 0,
      totalMs: 1500_000,
    });
    expect(end.progress).toBe(1);
    expect(end.strokeDashoffset).toBeCloseTo(0, 4);
  });

  // 2. Happy path: BarChart metrics normalize values proportionally without clipping
  it('scales SVG bar chart heights proportionally to maxBarHeight', () => {
    const { maxValue, bars } = computeBarChartMetrics([0, 2, 4, 8], 100);
    expect(maxValue).toBe(8);
    expect(bars.map((b) => b.height)).toEqual([0, 25, 50, 100]);
  });

  // 3. Happy path: backup filenames & restore confirmation summary formatting
  it('formats local-date backup filenames and restore count summaries cleanly', () => {
    const fixed = new Date(2026, 11, 13, 18, 0, 0, 0).getTime();
    expect(buildBackupFilename('json', fixed)).toBe(
      'dinacharya-backup-2026-12-13.json'
    );
    expect(buildBackupFilename('csv', fixed)).toBe(
      'dinacharya-tasks-2026-12-13.csv'
    );
    expect(
      formatBackupSummaryCounts({
        projects: 3,
        tasks: 12,
        habits: 4,
        focusSessions: 7,
      })
    ).toBe('3 projects · 12 tasks · 4 habits · 7 focus sessions');
  });

  // 4. Happy path: useFocusStore transitions start -> pause -> complete -> reset cleanly
  it('manages persistent FocusStore lifecycle transitions across navigation', () => {
    const T0 = 1_797_150_000_000;
    useFocusStore.getState().setLinkedTaskId('task-1');
    useFocusStore.getState().startOrResume(T0);
    expect(useFocusStore.getState().timer.status).toBe('running');
    expect(useFocusStore.getState().timer.linkedTaskId).toBe('task-1');

    useFocusStore.getState().pause(T0 + 60_000);
    expect(useFocusStore.getState().timer.status).toBe('paused');
    expect(useFocusStore.getState().timer.pausedRemainingMs).toBe(24 * 60_000);

    useFocusStore.getState().completePhase();
    expect(useFocusStore.getState().timer.phase).toBe('shortBreak');
    expect(useFocusStore.getState().timer.completedWorkSessions).toBe(1);
  });

  // 5. Happy path: /focus and /analytics routes exist and are registered in root _layout.tsx
  it('verifies src/app/focus.tsx and src/app/analytics.tsx exist and are registered in _layout.tsx', () => {
    const root = process.cwd();
    const layout = fs.readFileSync(
      path.join(root, 'src', 'app', '_layout.tsx'),
      'utf8'
    );
    expect(fs.existsSync(path.join(root, 'src', 'app', 'focus.tsx'))).toBe(true);
    expect(fs.existsSync(path.join(root, 'src', 'app', 'analytics.tsx'))).toBe(
      true
    );
    expect(layout).toContain('name="focus"');
    expect(layout).toContain('name="analytics"');
  });

  // 6. Negative guardrail: all-zero or empty bar chart series never produce NaN heights
  it('handles empty and all-zero bar chart arrays safely without NaN', () => {
    const empty = computeBarChartMetrics([], 100);
    expect(empty.maxValue).toBe(0);
    expect(empty.bars).toEqual([]);

    const zeros = computeBarChartMetrics([0, 0, -3, Number.NaN], 100);
    expect(zeros.maxValue).toBe(0);
    expect(
      zeros.bars.every((b) => b.height === 0 && !Number.isNaN(b.ratio))
    ).toBe(true);
  });

  // 7. Negative guardrail: focus ring clamps negative remainingMs and rejects invalid size/stroke
  it('clamps negative remainingMs and rejects invalid SVG ring dimensions', () => {
    const clamped = computeFocusRingGeometry({
      size: 200,
      strokeWidth: 10,
      remainingMs: -5000,
      totalMs: 60_000,
    });
    expect(clamped.progress).toBe(1);
    expect(clamped.strokeDashoffset).toBe(0);

    expect(() =>
      computeFocusRingGeometry({
        size: 0,
        strokeWidth: 10,
        remainingMs: 1000,
        totalMs: 1000,
      })
    ).toThrow();
    expect(() => computeBarChartMetrics([1, 2], 0)).toThrow();
  });

  // 8. Negative guardrail: settings.tsx wires BackupService ONLY through backup-file-service (never @/db/*)
  it('verifies settings.tsx delegates backup/restore to backup-file-service without importing DB client', () => {
    const root = process.cwd();
    const settingsSrc = fs.readFileSync(
      path.join(root, 'src', 'app', 'settings.tsx'),
      'utf8'
    );
    expect(settingsSrc).toContain('backup-file-service');
    expect(settingsSrc).not.toMatch(/@\/db\/(client|schema)/);
  });

  // 9. Architectural guardrail: zero direct @/db/(client|schema) or @react-navigation/* imports in UI
  it('enforces zero direct DB imports and zero @react-navigation/* imports across src/app and src/components', () => {
    const root = process.cwd();
    const uiFiles = [
      ...walkFiles(path.join(root, 'src', 'app')),
      ...walkFiles(path.join(root, 'src', 'components')),
    ];
    const violations: string[] = [];

    for (const file of uiFiles) {
      const content = fs.readFileSync(file, 'utf8');
      if (
        /@\/db\/(client|schema)/.test(content) ||
        content.includes('@react-navigation/')
      ) {
        violations.push(path.relative(root, file));
      }
    }

    expect(violations).toEqual([]);
  });

  // 10. Architectural guardrail: zero callback-form Pressable styles across all UI files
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
