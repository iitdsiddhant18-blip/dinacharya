/**
 * @jest-environment node
 */
import fs from 'node:fs';
import path from 'node:path';
import { resolveAppTheme } from '@/theme/palettes';
import { themeTokens } from '@/theme/tokens';
import { resolveTaskCardTheme } from '@/utils/task-theme';
import { getTrashDaysRemaining } from '@/utils/trash-helpers';

const FIXED_NOW = new Date(2026, 10, 29, 12, 0, 0, 0).getTime();
const DAY_MS = 24 * 60 * 60 * 1000;

function walkFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else if (full.endsWith('.ts') || full.endsWith('.tsx')) out.push(full);
  }
  return out;
}

describe('Part 2b-ii: Trash helpers, Dark/AMOLED card opacity & Phase 2b architectural guardrails', () => {
  // 1. Happy path: Trash retention countdown math
  it('computes accurate whole days remaining before 30-day Trash auto-purge', () => {
    expect(getTrashDaysRemaining(FIXED_NOW, FIXED_NOW, 30)).toBe(30);
    expect(getTrashDaysRemaining(FIXED_NOW - 10 * DAY_MS, FIXED_NOW, 30)).toBe(20);
    expect(getTrashDaysRemaining(FIXED_NOW - 29 * DAY_MS, FIXED_NOW, 30)).toBe(1);
  });

  // 2. Boundary guardrail: expired or null deletedAt clamps safely to 0 (never negative)
  it('clamps expired or null deletedAt values safely to 0 days remaining', () => {
    expect(getTrashDaysRemaining(FIXED_NOW - 30 * DAY_MS, FIXED_NOW, 30)).toBe(0);
    expect(getTrashDaysRemaining(FIXED_NOW - 45 * DAY_MS, FIXED_NOW, 30)).toBe(0);
    expect(getTrashDaysRemaining(null, FIXED_NOW, 30)).toBe(0);
  });

  // 3. Happy path: resolveTaskCardTheme honors dynamic Dark and AMOLED palettes with custom accent
  it('applies Dark and AMOLED theme palettes and custom accent colors to task cards', () => {
    const darkMint = resolveAppTheme('dark', 'dark', 'mint');
    const amoledTeal = resolveAppTheme('amoled', 'dark', 'teal');

    const overdueDark = resolveTaskCardTheme(
      { status: 'todo', dueAt: FIXED_NOW - 1000, hasTime: true, priority: 1, isPinned: false },
      FIXED_NOW,
      darkMint.colors
    );
    expect(overdueDark.cardBg).toBe(darkMint.colors.cardTaupe);
    expect(overdueDark.badgeBg).toBe(darkMint.colors.accent);

    const highAmoled = resolveTaskCardTheme(
      { status: 'todo', dueAt: null, hasTime: false, priority: 3, isPinned: false },
      FIXED_NOW,
      amoledTeal.colors
    );
    expect(highAmoled.cardBg).toBe(amoledTeal.colors.cardCream);
    expect(highAmoled.badgeBg).toBe(amoledTeal.colors.accent);
  });

  // 4. Backward compatibility: omitting palette still resolves default Light Botanical tokens
  it('preserves default Light Botanical tokens when resolveTaskCardTheme is called without a palette', () => {
    const res = resolveTaskCardTheme(
      { status: 'todo', dueAt: null, hasTime: false, priority: 0, isPinned: false },
      FIXED_NOW
    );
    expect(res.cardBg).toBe(themeTokens.colors.cardOlive);
  });

  // 5. Opacity guardrail: Dark and AMOLED task cards are 100% opaque 6-digit hex (no swipe bleed-through)
  it('guarantees every Dark and AMOLED task card surface is an opaque 6-digit hex color', () => {
    for (const mode of ['dark', 'amoled'] as const) {
      const palette = resolveAppTheme(mode, 'dark', 'tangerine').colors;
      const samples = [
        resolveTaskCardTheme({ status: 'todo', dueAt: FIXED_NOW - 1, hasTime: false, priority: 0, isPinned: false }, FIXED_NOW, palette),
        resolveTaskCardTheme({ status: 'todo', dueAt: null, hasTime: false, priority: 3, isPinned: false }, FIXED_NOW, palette),
        resolveTaskCardTheme({ status: 'todo', dueAt: null, hasTime: false, priority: 2, isPinned: false }, FIXED_NOW, palette),
        resolveTaskCardTheme({ status: 'todo', dueAt: null, hasTime: false, priority: 0, isPinned: false }, FIXED_NOW, palette),
        resolveTaskCardTheme({ status: 'done', dueAt: null, hasTime: false, priority: 0, isPinned: false }, FIXED_NOW, palette),
      ];
      for (const s of samples) {
        expect(s.cardBg).toMatch(/^#[0-9A-Fa-f]{6}$/);
      }
    }
  });

  // 6. Route completeness guardrail: all 4 new Phase 2b routes exist and are registered in _layout.tsx
  it('verifies search, trash, settings, and onboarding routes exist and are registered in root _layout.tsx', () => {
    const root = process.cwd();
    const layout = fs.readFileSync(path.join(root, 'src', 'app', '_layout.tsx'), 'utf8');
    for (const route of ['search', 'trash', 'settings', 'onboarding']) {
      expect(fs.existsSync(path.join(root, 'src', 'app', `${route}.tsx`))).toBe(true);
      expect(layout).toContain(`name="${route}"`);
    }
  });

  // 7. Architectural guardrail: zero direct @/db/(client|schema) or @react-navigation/* imports in UI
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

  // 8. Architectural guardrail: zero callback-form Pressable styles across all UI files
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
