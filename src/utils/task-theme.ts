import type { TaskRecord } from '@/db/types';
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

export function resolveTaskCardTheme(
  task: Pick<TaskRecord, 'status' | 'dueAt' | 'hasTime' | 'priority' | 'isPinned'>,
  referenceMs: number
): ResolvedTaskCardTheme {
  const isDone = task.status === 'done';
  const isOverdue = !isDone && task.dueAt !== null && task.dueAt < referenceMs;

  // 1. Completed tasks recede calmly onto sage-olive
  if (isDone) {
    return {
      tone: 'olive',
      cardBg: themeTokens.colors.cardOlive,
      eyebrowLabel: 'Completed',
      eyebrowColor: themeTokens.colors.inkOnDarkMuted,
      titleColor: themeTokens.colors.inkOnDark,
      notesColor: themeTokens.colors.inkOnDarkMuted,
      badgeBg: themeTokens.colors.olivePillDark,
      badgeTextColor: themeTokens.colors.inkOnDark,
      checkboxBorder: themeTokens.colors.inkOnDark,
      checkboxFill: themeTokens.colors.canvasDeep,
      checkboxCheckColor: themeTokens.colors.inkOnDark,
      isUrgentBadge: false,
    };
  }

  // 2. Overdue tasks: charcoal-taupe card with vibrant tangerine badge
  if (isOverdue) {
    return {
      tone: 'taupe',
      cardBg: themeTokens.colors.cardTaupe,
      eyebrowLabel: task.isPinned ? 'Pinned · Overdue' : 'Overdue',
      eyebrowColor: themeTokens.colors.inkOnDarkMuted,
      titleColor: themeTokens.colors.inkOnDark,
      notesColor: themeTokens.colors.inkOnDarkMuted,
      badgeBg: themeTokens.colors.accentOrange,
      badgeTextColor: themeTokens.colors.inkPrimary,
      checkboxBorder: themeTokens.colors.inkOnDark,
      checkboxFill: themeTokens.colors.accentOrange,
      checkboxCheckColor: themeTokens.colors.inkPrimary,
      isUrgentBadge: true,
    };
  }

  // 3. Pinned or High Priority (P3): bright warm cream card
  if (task.isPinned || task.priority === 3) {
    const isHigh = task.priority === 3;
    return {
      tone: 'cream',
      cardBg: themeTokens.colors.cardCream,
      eyebrowLabel: task.isPinned && isHigh ? 'Pinned · High' : task.isPinned ? 'Pinned' : 'High Priority',
      eyebrowColor: themeTokens.colors.inkSecondary,
      titleColor: themeTokens.colors.inkPrimary,
      notesColor: themeTokens.colors.inkSecondary,
      badgeBg: isHigh ? themeTokens.colors.accentOrange : themeTokens.colors.cardOlive,
      badgeTextColor: isHigh ? themeTokens.colors.inkPrimary : themeTokens.colors.inkOnDark,
      checkboxBorder: themeTokens.colors.canvasDeep,
      checkboxFill: themeTokens.colors.canvasDeep,
      checkboxCheckColor: themeTokens.colors.inkOnDark,
      isUrgentBadge: isHigh,
    };
  }

  // 4. Medium Priority (P2) or Timed tasks: botanical eucalyptus-mint card
  if (task.priority === 2 || task.hasTime) {
    return {
      tone: 'mint',
      cardBg: themeTokens.colors.cardMint,
      eyebrowLabel: task.priority === 2 ? 'Medium Priority' : 'Scheduled',
      eyebrowColor: themeTokens.colors.inkPrimary,
      titleColor: themeTokens.colors.inkPrimary,
      notesColor: themeTokens.colors.inkPrimary,
      badgeBg: themeTokens.colors.cardCream,
      badgeTextColor: themeTokens.colors.inkPrimary,
      checkboxBorder: themeTokens.colors.inkPrimary,
      checkboxFill: themeTokens.colors.canvasDeep,
      checkboxCheckColor: themeTokens.colors.inkOnDark,
      isUrgentBadge: false,
    };
  }

  // 5. Standard / Low Priority tasks: muted sage-olive card
  return {
    tone: 'olive',
    cardBg: themeTokens.colors.cardOlive,
    eyebrowLabel: task.priority === 1 ? 'Low Priority' : 'Inbox Task',
    eyebrowColor: themeTokens.colors.inkOnDarkMuted,
    titleColor: themeTokens.colors.inkOnDark,
    notesColor: themeTokens.colors.inkOnDarkMuted,
    badgeBg: themeTokens.colors.olivePillDark,
    badgeTextColor: themeTokens.colors.inkOnDark,
    checkboxBorder: themeTokens.colors.inkOnDark,
    checkboxFill: themeTokens.colors.canvasDeep,
    checkboxCheckColor: themeTokens.colors.inkOnDark,
    isUrgentBadge: false,
  };
}
