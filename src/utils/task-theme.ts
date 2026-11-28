import type { TaskRecord } from '@/db/types';
import type { AppTheme } from '@/theme/palettes';
import { themeTokens } from '@/theme/tokens';

export type TaskCardTone = 'cream' | 'mint' | 'olive' | 'taupe';

export interface ResolvedTaskCardTheme {
  tone: TaskCardTone;
  cardBg: string;
  eyebrowLabel: string;
  eyebrowColor: string;
  titleColor: string;
  notesColor: string;
  badgeBg: string;
  badgeTextColor: string;
  checkboxBorder: string;
  checkboxFill: string;
  checkboxCheckColor: string;
  isUrgentBadge: boolean;
}

type CardColorSource = Pick<
  AppTheme['colors'],
  | 'cardCream'
  | 'cardMint'
  | 'cardOlive'
  | 'cardTaupe'
  | 'canvasDeep'
  | 'olivePillDark'
  | 'accent'
  | 'inkOnAccent'
  | 'inkPrimary'
  | 'inkSecondary'
  | 'inkOnDark'
  | 'inkOnDarkMuted'
>;

const DEFAULT_LIGHT_SOURCE: CardColorSource = {
  cardCream: themeTokens.colors.cardCream,
  cardMint: themeTokens.colors.cardMint,
  cardOlive: themeTokens.colors.cardOlive,
  cardTaupe: themeTokens.colors.cardTaupe,
  canvasDeep: themeTokens.colors.canvasDeep,
  olivePillDark: themeTokens.colors.olivePillDark,
  accent: themeTokens.colors.accentOrange,
  inkOnAccent: themeTokens.colors.inkPrimary,
  inkPrimary: themeTokens.colors.inkPrimary,
  inkSecondary: themeTokens.colors.inkSecondary,
  inkOnDark: themeTokens.colors.inkOnDark,
  inkOnDarkMuted: themeTokens.colors.inkOnDarkMuted,
};

export function resolveTaskCardTheme(
  task: Pick<TaskRecord, 'status' | 'dueAt' | 'hasTime' | 'priority' | 'isPinned'>,
  referenceMs: number,
  palette: CardColorSource = DEFAULT_LIGHT_SOURCE
): ResolvedTaskCardTheme {
  const isDone = task.status === 'done';
  const isOverdue = !isDone && task.dueAt !== null && task.dueAt < referenceMs;

  // 1. Completed tasks recede calmly onto sage-olive
  if (isDone) {
    return {
      tone: 'olive',
      cardBg: palette.cardOlive,
      eyebrowLabel: 'Completed',
      eyebrowColor: palette.inkOnDarkMuted,
      titleColor: palette.inkOnDark,
      notesColor: palette.inkOnDarkMuted,
      badgeBg: palette.olivePillDark,
      badgeTextColor: palette.inkOnDark,
      checkboxBorder: palette.inkOnDark,
      checkboxFill: palette.canvasDeep,
      checkboxCheckColor: palette.inkOnDark,
      isUrgentBadge: false,
    };
  }

  // 2. Overdue tasks: charcoal-taupe card with vibrant accent badge
  if (isOverdue) {
    return {
      tone: 'taupe',
      cardBg: palette.cardTaupe,
      eyebrowLabel: task.isPinned ? 'Pinned · Overdue' : 'Overdue',
      eyebrowColor: palette.inkOnDarkMuted,
      titleColor: palette.inkOnDark,
      notesColor: palette.inkOnDarkMuted,
      badgeBg: palette.accent,
      badgeTextColor: palette.inkOnAccent,
      checkboxBorder: palette.inkOnDark,
      checkboxFill: palette.accent,
      checkboxCheckColor: palette.inkOnAccent,
      isUrgentBadge: true,
    };
  }

  // 3. Pinned or High Priority (P3): bright warm cream (or elevated dark) card
  if (task.isPinned || task.priority === 3) {
    const isHigh = task.priority === 3;
    return {
      tone: 'cream',
      cardBg: palette.cardCream,
      eyebrowLabel:
        task.isPinned && isHigh
          ? 'Pinned · High'
          : task.isPinned
            ? 'Pinned'
            : 'High Priority',
      eyebrowColor: palette.inkSecondary,
      titleColor: palette.inkPrimary,
      notesColor: palette.inkSecondary,
      badgeBg: isHigh ? palette.accent : palette.cardOlive,
      badgeTextColor: isHigh ? palette.inkOnAccent : palette.inkOnDark,
      checkboxBorder: palette.inkPrimary,
      checkboxFill: palette.canvasDeep,
      checkboxCheckColor: palette.inkOnDark,
      isUrgentBadge: isHigh,
    };
  }

  // 4. Medium Priority (P2) or Timed tasks: botanical eucalyptus-mint card
  if (task.priority === 2 || task.hasTime) {
    return {
      tone: 'mint',
      cardBg: palette.cardMint,
      eyebrowLabel: task.priority === 2 ? 'Medium Priority' : 'Scheduled',
      eyebrowColor: palette.inkPrimary,
      titleColor: palette.inkPrimary,
      notesColor: palette.inkPrimary,
      badgeBg: palette.cardCream,
      badgeTextColor: palette.inkPrimary,
      checkboxBorder: palette.inkPrimary,
      checkboxFill: palette.canvasDeep,
      checkboxCheckColor: palette.inkOnDark,
      isUrgentBadge: false,
    };
  }

  // 5. Standard / Low Priority tasks: muted sage-olive card
  return {
    tone: 'olive',
    cardBg: palette.cardOlive,
    eyebrowLabel: task.priority === 1 ? 'Low Priority' : 'Inbox Task',
    eyebrowColor: palette.inkOnDarkMuted,
    titleColor: palette.inkOnDark,
    notesColor: palette.inkOnDarkMuted,
    badgeBg: palette.olivePillDark,
    badgeTextColor: palette.inkOnDark,
    checkboxBorder: palette.inkOnDark,
    checkboxFill: palette.canvasDeep,
    checkboxCheckColor: palette.inkOnDark,
    isUrgentBadge: false,
  };
}
