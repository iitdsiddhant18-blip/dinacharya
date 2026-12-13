/**
 * @jest-environment node
 */
import fs from 'node:fs';
import path from 'node:path';
import { resolveAppTheme } from '@/theme/palettes';
import {
  buildRecentDaysStrip,
  computeTimelineHourBounds,
  DEFAULT_TIMELINE_END_HOUR,
  DEFAULT_TIMELINE_START_HOUR,
  formatHourLabel,
  formatMonthTitle,
  getHeatmapCellFill,
} from '@/utils/habit-calendar-ui';

function walkFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else if (full.endsWith('.ts') || full.endsWith('.tsx')) out.push(full);
  }
  return out;
}

describe('Part 4a-ii: Habits & Calendar UI helpers and Phase 4a architectural guardrails', () => {
  // 1. Happy path: 7-day check-in strip ends on referenceDateKey
  it('builds a chronological 7-day strip ending on referenceDateKey with today flagged', () => {
    const strip = buildRecentDaysStrip('2026-12-13', 7);
    expect(strip).toHaveLength(7);
    expect(strip[0].dateKey).toBe('2026-12-07');
    expect(strip[6].dateKey).toBe('2026-12-13');
    expect(strip[6].isToday).toBe(true);
    expect(strip.filter((d) => d.isToday)).toHaveLength(1);
  });

  // 2. Happy path: timeline bounds default to 06..23 and expand for early-morning tasks
  it('computes default 06..23 timeline bounds and expands earlier when a 03:00 task exists', () => {
    const defaults = computeTimelineHourBounds([]);
    expect(defaults.startHour).toBe(DEFAULT_TIMELINE_START_HOUR);
    expect(defaults.endHour).toBe(DEFAULT_TIMELINE_END_HOUR);
    expect(defaults.hours).toHaveLength(18);

    const expanded = computeTimelineHourBounds([{ hour: 3 }, { hour: 14 }]);
    expect(expanded.startHour).toBe(3);
    expect(expanded.endHour).toBe(23);
    expect(expanded.hours[0]).toBe(3);
  });

  // 3. Happy path: month title and 12-hour labels format accurately
  it('formats month titles and 12-hour timeline labels cleanly', () => {
    expect(formatMonthTitle(2026, 12)).toBe('December 2026');
    expect(formatMonthTitle(2026, 1)).toBe('January 2026');
    expect(formatHourLabel(0)).toBe('12 AM');
    expect(formatHourLabel(9)).toBe('9 AM');
    expect(formatHourLabel(12)).toBe('12 PM');
    expect(formatHourLabel(18)).toBe('6 PM');
  });

  // 4. Happy path: heatmap fills return valid opaque 6-digit hex across Light, Dark & AMOLED
  it('returns valid opaque 6-digit hex colors for every heatmap cell status in Light, Dark, and AMOLED', () => {
    const statuses = ['done', 'freeze', 'pending', 'missed', 'unscheduled', 'future'] as const;
    for (const mode of ['light', 'dark', 'amoled'] as const) {
      const palette = resolveAppTheme(mode, 'dark', 'tangerine').colors;
      for (const status of statuses) {
        const fill = getHeatmapCellFill(status, '#74B49B', palette);
        expect(fill).toMatch(/^#[0-9A-Fa-f]{6}$/);
      }
    }
  });

  // 5. Happy path: habit/[id] route exists and is registered in root _layout.tsx
  it('verifies src/app/habit/[id].tsx exists and is registered in src/app/_layout.tsx', () => {
    const root = process.cwd();
    const layout = fs.readFileSync(path.join(root, 'src', 'app', '_layout.tsx'), 'utf8');
    expect(fs.existsSync(path.join(root, 'src', 'app', 'habit', '[id].tsx'))).toBe(true);
    expect(layout).toContain('name="habit/[id]"');
  });

  // 6. Negative guardrail: invalid habit color falls back safely to theme accent hex
  it('falls back safely to theme accent hex when habitColor is malformed', () => {
    const palette = resolveAppTheme('light', 'light', 'tangerine').colors;
    expect(getHeatmapCellFill('done', 'not-a-hex', palette)).toBe(palette.accent);
  });

  // 7. Negative guardrail: buildRecentDaysStrip rejects invalid dates and out-of-range counts
  it('rejects malformed referenceDateKey and invalid daysCount in buildRecentDaysStrip', () => {
    expect(() => buildRecentDaysStrip('2026-02-31', 7)).toThrow();
    expect(() => buildRecentDaysStrip('2026-12-13', 0)).toThrow();
    expect(() => buildRecentDaysStrip('2026-12-13', 40)).toThrow();
  });

  // 8. Negative guardrail: formatMonthTitle rejects invalid months (0, 13)
  it('rejects out-of-range month values in formatMonthTitle', () => {
    expect(() => formatMonthTitle(2026, 0)).toThrow();
    expect(() => formatMonthTitle(2026, 13)).toThrow();
  });

  // 9. Negative guardrail: zero direct @/db/(client|schema) or @react-navigation/* imports in UI
  it('enforces zero direct DB imports and zero @react-navigation/* imports across src/app and src/components', () => {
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
