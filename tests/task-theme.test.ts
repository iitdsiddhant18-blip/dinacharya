/**
 * @jest-environment node
 */
import { themeTokens } from '@/theme/tokens';
import { resolveTaskCardTheme } from '@/utils/task-theme';

const FIXED_NOW = new Date(2026, 10, 28, 12, 0, 0, 0).getTime();
const ONE_HOUR = 60 * 60 * 1000;

describe('Part 1c: Botanical Olive & Warm Cream task card theme resolver', () => {
  // 1. Happy path: overdue open task uses charcoal-taupe card + tangerine badge
  it('assigns taupe card and vibrant tangerine badge to overdue open tasks', () => {
    const resolved = resolveTaskCardTheme(
      { status: 'todo', dueAt: FIXED_NOW - ONE_HOUR, hasTime: true, priority: 1, isPinned: false },
      FIXED_NOW
    );
    expect(resolved.tone).toBe('taupe');
    expect(resolved.cardBg).toBe(themeTokens.colors.cardTaupe);
    expect(resolved.badgeBg).toBe(themeTokens.colors.accentOrange);
    expect(resolved.isUrgentBadge).toBe(true);
  });

  // 2. Happy path: pinned or high-priority open task uses bright warm cream card
  it('assigns warm cream card to pinned or high-priority open tasks', () => {
    const pinned = resolveTaskCardTheme(
      { status: 'todo', dueAt: FIXED_NOW + ONE_HOUR, hasTime: false, priority: 0, isPinned: true },
      FIXED_NOW
    );
    const high = resolveTaskCardTheme(
      { status: 'todo', dueAt: FIXED_NOW + ONE_HOUR, hasTime: false, priority: 3, isPinned: false },
      FIXED_NOW
    );
    expect(pinned.tone).toBe('cream');
    expect(high.tone).toBe('cream');
    expect(high.badgeBg).toBe(themeTokens.colors.accentOrange);
  });

  // 3. Happy path: medium-priority or timed open task uses botanical mint card
  it('assigns botanical mint card to medium-priority or timed open tasks', () => {
    const medium = resolveTaskCardTheme(
      { status: 'todo', dueAt: FIXED_NOW + ONE_HOUR, hasTime: false, priority: 2, isPinned: false },
      FIXED_NOW
    );
    const timed = resolveTaskCardTheme(
      { status: 'todo', dueAt: FIXED_NOW + ONE_HOUR, hasTime: true, priority: 0, isPinned: false },
      FIXED_NOW
    );
    expect(medium.tone).toBe('mint');
    expect(timed.tone).toBe('mint');
    expect(timed.badgeBg).toBe(themeTokens.colors.cardCream);
  });

  // 4. Happy path: standard/low open task uses sage-olive card
  it('assigns sage-olive card to standard or low-priority untimed open tasks', () => {
    const standard = resolveTaskCardTheme(
      { status: 'todo', dueAt: null, hasTime: false, priority: 0, isPinned: false },
      FIXED_NOW
    );
    expect(standard.tone).toBe('olive');
    expect(standard.cardBg).toBe(themeTokens.colors.cardOlive);
    expect(standard.badgeBg).toBe(themeTokens.colors.olivePillDark);
  });

  // 5. Negative guardrail: completed past-due task NEVER shows urgent overdue styling
  it('overrides overdue urgency when a past-due task is already completed', () => {
    const completedPastDue = resolveTaskCardTheme(
      { status: 'done', dueAt: FIXED_NOW - ONE_HOUR, hasTime: true, priority: 3, isPinned: true },
      FIXED_NOW
    );
    expect(completedPastDue.tone).toBe('olive');
    expect(completedPastDue.isUrgentBadge).toBe(false);
    expect(completedPastDue.eyebrowLabel).toBe('Completed');
  });

  // 6. Precedence guardrail: overdue takes precedence over pinned & medium/high
  it('gives overdue taupe precedence over pinned and priority on open tasks', () => {
    const pinnedOverdue = resolveTaskCardTheme(
      { status: 'todo', dueAt: FIXED_NOW - 1000, hasTime: false, priority: 3, isPinned: true },
      FIXED_NOW
    );
    expect(pinnedOverdue.tone).toBe('taupe');
    expect(pinnedOverdue.eyebrowLabel).toBe('Pinned · Overdue');
  });

  // 7. Boundary guardrail: task due at exact referenceMs is NOT overdue
  it('does not flag a task as overdue when dueAt equals exact referenceMs', () => {
    const exactNow = resolveTaskCardTheme(
      { status: 'todo', dueAt: FIXED_NOW, hasTime: true, priority: 1, isPinned: false },
      FIXED_NOW
    );
    expect(exactNow.tone).toBe('mint');
    expect(exactNow.isUrgentBadge).toBe(false);
  });

  // 8. Opacity guardrail: every resolved card surface is a solid 6-digit hex color (prevents swipe bleed-through)
  it('guarantees every card tone returns an opaque hex surface to prevent swipe bleed-through', () => {
    const samples = [
      resolveTaskCardTheme({ status: 'todo', dueAt: FIXED_NOW - 1, hasTime: false, priority: 0, isPinned: false }, FIXED_NOW),
      resolveTaskCardTheme({ status: 'todo', dueAt: null, hasTime: false, priority: 3, isPinned: false }, FIXED_NOW),
      resolveTaskCardTheme({ status: 'todo', dueAt: null, hasTime: false, priority: 2, isPinned: false }, FIXED_NOW),
      resolveTaskCardTheme({ status: 'todo', dueAt: null, hasTime: false, priority: 0, isPinned: false }, FIXED_NOW),
      resolveTaskCardTheme({ status: 'done', dueAt: FIXED_NOW - 1, hasTime: false, priority: 0, isPinned: false }, FIXED_NOW),
    ];
    for (const s of samples) {
      expect(s.cardBg).toMatch(/^#[0-9A-Fa-f]{6}$/);
    }
  });
});
