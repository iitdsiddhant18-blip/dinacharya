import { DEFAULT_INBOX_PROJECT_ID } from '@/db/seed';
import type { TaskRecord } from '@/db/types';
import { useAppTheme } from '@/hooks/use-app-theme';
import { useTaskAttachments } from '@/hooks/use-attachments';
import { useLocationById } from '@/hooks/use-locations';
import type { TaskBadges } from '@/hooks/use-organization';
import { formatRecurrenceSummary } from '@/services/recurrence-service';
import { themeTokens } from '@/theme/tokens';
import { formatTaskDueLabel, getPriorityMeta } from '@/utils/task-form';
import { resolveTaskCardTheme } from '@/utils/task-theme';
import { formatReminderOffsetLabel } from '@/utils/reminder-helpers';
import * as Haptics from 'expo-haptics';
import {
  Bell,
  Check,
  CheckSquare,
  Clock3,
  Folder,
  GitBranch,
  MapPin,
  Paperclip,
  Pin,
  Repeat,
  RotateCcw,
  Trash2,
} from 'lucide-react-native';
import { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import ReanimatedSwipeable, {
  type SwipeableMethods,
} from 'react-native-gesture-handler/ReanimatedSwipeable';
import Animated, {
  LinearTransition,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

interface TaskCardProps {
  task: TaskRecord;
  referenceMs: number;
  badges?: TaskBadges;
  attachmentCount?: number;
  locationName?: string | null;
  hideProjectBadge?: boolean;
  selectionMode?: boolean;
  isSelected?: boolean;
  onPress: (task: TaskRecord) => void;
  onLongPress?: (task: TaskRecord) => void;
  onToggleDone: (task: TaskRecord) => void;
  onDelete: (task: TaskRecord) => void;
  onToggleSelect?: (task: TaskRecord) => void;
}

export function TaskCard({
  task,
  referenceMs,
  badges,
  attachmentCount: propAttachmentCount,
  locationName: propLocationName,
  hideProjectBadge = false,
  selectionMode = false,
  isSelected = false,
  onPress,
  onLongPress,
  onToggleDone,
  onDelete,
  onToggleSelect,
}: TaskCardProps) {
  const swipeableRef = useRef<SwipeableMethods | null>(null);
  const theme = useAppTheme();
  const liveAttachments = useTaskAttachments(
    propAttachmentCount === undefined ? task.id : undefined
  );
  const liveLocation = useLocationById(
    propLocationName === undefined ? (task.locationId ?? undefined) : undefined
  );
  const resolvedAttachmentCount = propAttachmentCount ?? liveAttachments.length;
  const resolvedLocationName =
    propLocationName !== undefined
      ? propLocationName
      : (liveLocation?.name ?? (task.locationId ? 'Saved place' : null));
  const isDone = task.status === 'done';
  const cardTheme = resolveTaskCardTheme(task, referenceMs, theme.colors);
  const priorityMeta = getPriorityMeta(task.priority);
  const dueInfo = formatTaskDueLabel(task.dueAt, task.hasTime, referenceMs);

  const completionProgress = useSharedValue(isDone ? 1 : 0);

  useEffect(() => {
    completionProgress.value = withTiming(isDone ? 1 : 0, { duration: 220 });
  }, [isDone, completionProgress]);

  const contentAnimatedStyle = useAnimatedStyle(() => ({
    opacity: 1 - completionProgress.value * 0.28,
  }));

  const handleToggle = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    onToggleDone(task);
  };

  const handleLongPress = () => {
    if (!onLongPress) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    onLongPress(task);
  };

  const handleToggleSelect = () => {
    Haptics.selectionAsync().catch(() => {});
    onToggleSelect?.(task);
  };

  const handleSwipeOpen = (direction: 'left' | 'right') => {
    swipeableRef.current?.close();
    if (direction === 'left') {
      handleToggle();
    } else {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      onDelete(task);
    }
  };

  const renderLeftActions = () => (
    <View style={[styles.swipeAction, styles.completeAction]}>
      {isDone ? (
        <RotateCcw color={themeTokens.colors.inkOnDark} size={20} strokeWidth={2} />
      ) : (
        <Check color={themeTokens.colors.inkOnDark} size={20} strokeWidth={2.4} />
      )}
      <Text style={styles.swipeLabel}>{isDone ? 'Reopen' : 'Done'}</Text>
    </View>
  );

  const renderRightActions = () => (
    <View style={[styles.swipeAction, styles.deleteAction]}>
      <Trash2 color={themeTokens.colors.inkOnDark} size={20} strokeWidth={2} />
      <Text style={styles.swipeLabel}>Delete</Text>
    </View>
  );

  const pillLabel = dueInfo
    ? dueInfo.label
    : task.priority > 0
      ? priorityMeta.label
      : isDone
        ? 'Done'
        : 'Anytime';

  const showProject =
    !hideProjectBadge &&
    badges?.project !== undefined &&
    badges.project.id !== DEFAULT_INBOX_PROJECT_ID;
  const visibleTags = badges?.tags.slice(0, 2) ?? [];
  const hasSubtasks = (badges?.subtaskTotal ?? 0) > 0;
  const hasChecklist = (badges?.checklistTotal ?? 0) > 0;
  const hasRepeat = Boolean(task.repeatRule);
  const hasReminder = !isDone && task.dueAt !== null && task.reminderOffsetMin !== null;
  const hasLocation = Boolean(resolvedLocationName);
  const hasAttachments = resolvedAttachmentCount > 0;
  const hasBadgesRow =
    showProject ||
    visibleTags.length > 0 ||
    hasSubtasks ||
    hasChecklist ||
    hasRepeat ||
    hasReminder ||
    hasLocation ||
    hasAttachments;

  const chipBg =
    !theme.isDark && (cardTheme.tone === 'cream' || cardTheme.tone === 'mint')
      ? 'rgba(26, 30, 23, 0.1)'
      : 'rgba(244, 242, 232, 0.16)';

  if (selectionMode) {
    return (
      <Animated.View layout={LinearTransition.springify().damping(18).stiffness(180)} style={styles.swipeContainer}>
        <View
          style={[
            styles.card,
            {
              backgroundColor: cardTheme.cardBg,
              borderWidth: 2.5,
              borderColor: isSelected ? theme.colors.accent : 'transparent',
            },
          ]}
        >
          <Pressable
            accessibilityRole="checkbox"
            accessibilityLabel={isSelected ? `Deselect ${task.title}` : `Select ${task.title}`}
            accessibilityState={{ checked: isSelected }}
            onPress={handleToggleSelect}
            style={styles.checkboxHitTarget}
          >
            <View
              style={[
                styles.checkboxVisual,
                {
                  borderColor: isSelected ? theme.colors.accent : cardTheme.checkboxBorder,
                  backgroundColor: isSelected ? theme.colors.accent : undefined,
                },
              ]}
            >
              {isSelected ? (
                <Check color={theme.colors.inkOnAccent} size={14} strokeWidth={2.6} />
              ) : null}
            </View>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Select ${task.title}`}
            onPress={handleToggleSelect}
            style={styles.bodyHitTarget}
          >
            <Animated.View style={[styles.bodyRow, contentAnimatedStyle]}>
              <View style={styles.textColumn}>
                <View style={styles.eyebrowRow}>
                  {task.isPinned ? (
                    <Pin color={cardTheme.eyebrowColor} size={11} strokeWidth={2.2} />
                  ) : (
                    <Clock3 color={cardTheme.eyebrowColor} size={11} strokeWidth={2.2} />
                  )}
                  <Text
                    numberOfLines={1}
                    style={[styles.eyebrowText, { color: cardTheme.eyebrowColor }]}
                  >
                    {cardTheme.eyebrowLabel}
                  </Text>
                </View>

                <Text
                  numberOfLines={2}
                  style={[
                    styles.title,
                    isDone && styles.titleDone,
                    { color: cardTheme.titleColor },
                  ]}
                >
                  {task.title}
                </Text>

                {task.notes ? (
                  <Text
                    numberOfLines={1}
                    style={[styles.notesPreview, { color: cardTheme.notesColor }]}
                  >
                    {task.notes}
                  </Text>
                ) : null}

                {hasBadgesRow ? (
                  <View style={styles.badgesRow}>
                    {showProject && badges?.project ? (
                      <View style={[styles.metaChip, { backgroundColor: chipBg }]}>
                        <Folder color={cardTheme.titleColor} size={10} strokeWidth={2.2} />
                        <Text
                          numberOfLines={1}
                          style={[styles.metaChipText, { color: cardTheme.titleColor }]}
                        >
                          {badges.project.name}
                        </Text>
                      </View>
                    ) : null}

                    {task.repeatRule ? (
                      <View style={[styles.metaChip, { backgroundColor: chipBg }]}>
                        <Repeat color={cardTheme.titleColor} size={10} strokeWidth={2.2} />
                        <Text
                          numberOfLines={1}
                          style={[styles.metaChipText, { color: cardTheme.titleColor }]}
                        >
                          {formatRecurrenceSummary(task.repeatRule)}
                        </Text>
                      </View>
                    ) : null}

                    {hasReminder ? (
                      <View style={[styles.metaChip, { backgroundColor: chipBg }]}>
                        <Bell color={cardTheme.titleColor} size={10} strokeWidth={2.2} />
                        <Text
                          numberOfLines={1}
                          style={[styles.metaChipText, { color: cardTheme.titleColor }]}
                        >
                          {formatReminderOffsetLabel(task.reminderOffsetMin, true)}
                        </Text>
                      </View>
                    ) : null}

                    {hasSubtasks && badges ? (
                      <View style={[styles.metaChip, { backgroundColor: chipBg }]}>
                        <GitBranch color={cardTheme.titleColor} size={10} strokeWidth={2.2} />
                        <Text style={[styles.metaChipText, { color: cardTheme.titleColor }]}>
                          {badges.subtaskDone}/{badges.subtaskTotal}
                        </Text>
                      </View>
                    ) : null}

                    {hasChecklist && badges ? (
                      <View style={[styles.metaChip, { backgroundColor: chipBg }]}>
                        <CheckSquare color={cardTheme.titleColor} size={10} strokeWidth={2.2} />
                        <Text style={[styles.metaChipText, { color: cardTheme.titleColor }]}>
                          {badges.checklistDone}/{badges.checklistTotal}
                        </Text>
                      </View>
                    ) : null}

                    {hasLocation && resolvedLocationName ? (
                      <View style={[styles.metaChip, { backgroundColor: chipBg }]}>
                        <MapPin color={cardTheme.titleColor} size={10} strokeWidth={2.2} />
                        <Text
                          numberOfLines={1}
                          style={[styles.metaChipText, { color: cardTheme.titleColor }]}
                        >
                          {resolvedLocationName}
                        </Text>
                      </View>
                    ) : null}

                    {hasAttachments ? (
                      <View style={[styles.metaChip, { backgroundColor: chipBg }]}>
                        <Paperclip color={cardTheme.titleColor} size={10} strokeWidth={2.2} />
                        <Text style={[styles.metaChipText, { color: cardTheme.titleColor }]}>
                          {resolvedAttachmentCount}
                        </Text>
                      </View>
                    ) : null}

                    {visibleTags.map((tag) => (
                      <View key={tag.id} style={[styles.metaChip, { backgroundColor: chipBg }]}>
                        <View style={[styles.tagDot, { backgroundColor: tag.color }]} />
                        <Text
                          numberOfLines={1}
                          style={[styles.metaChipText, { color: cardTheme.titleColor }]}
                        >
                          {tag.name}
                        </Text>
                      </View>
                    ))}
                  </View>
                ) : null}
              </View>

              <View style={[styles.pillBadge, { backgroundColor: cardTheme.badgeBg }]}>
                <Text
                  numberOfLines={1}
                  style={[styles.pillText, { color: cardTheme.badgeTextColor }]}
                >
                  {pillLabel}
                </Text>
              </View>
            </Animated.View>
          </Pressable>
        </View>
      </Animated.View>
    );
  }

  return (
    <Animated.View layout={LinearTransition.springify().damping(18).stiffness(180)}>
      <ReanimatedSwipeable
        ref={swipeableRef}
        containerStyle={styles.swipeContainer}
        friction={2}
        leftThreshold={56}
        rightThreshold={56}
        dragOffsetFromLeft={18}
        dragOffsetFromRight={-18}
        onSwipeableOpen={handleSwipeOpen}
        renderLeftActions={renderLeftActions}
        renderRightActions={renderRightActions}
      >
        <View style={[styles.card, { backgroundColor: cardTheme.cardBg }]}>
          <Pressable
            accessibilityRole="checkbox"
            accessibilityLabel={
              isDone ? `Mark ${task.title} as not done` : `Complete ${task.title}`
            }
            accessibilityState={{ checked: isDone }}
            onPress={handleToggle}
            style={styles.checkboxHitTarget}
          >
            <View
              style={[
                styles.checkboxVisual,
                {
                  borderColor: cardTheme.checkboxBorder,
                  backgroundColor: isDone ? cardTheme.checkboxFill : undefined,
                },
              ]}
            >
              {isDone ? (
                <Check color={cardTheme.checkboxCheckColor} size={14} strokeWidth={2.6} />
              ) : null}
            </View>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Edit ${task.title}`}
            onPress={() => onPress(task)}
            onLongPress={handleLongPress}
            delayLongPress={260}
            style={styles.bodyHitTarget}
          >
            <Animated.View style={[styles.bodyRow, contentAnimatedStyle]}>
              <View style={styles.textColumn}>
                <View style={styles.eyebrowRow}>
                  {task.isPinned ? (
                    <Pin color={cardTheme.eyebrowColor} size={11} strokeWidth={2.2} />
                  ) : (
                    <Clock3 color={cardTheme.eyebrowColor} size={11} strokeWidth={2.2} />
                  )}
                  <Text
                    numberOfLines={1}
                    style={[styles.eyebrowText, { color: cardTheme.eyebrowColor }]}
                  >
                    {cardTheme.eyebrowLabel}
                  </Text>
                </View>

                <Text
                  numberOfLines={2}
                  style={[
                    styles.title,
                    isDone && styles.titleDone,
                    { color: cardTheme.titleColor },
                  ]}
                >
                  {task.title}
                </Text>

                {task.notes ? (
                  <Text
                    numberOfLines={1}
                    style={[styles.notesPreview, { color: cardTheme.notesColor }]}
                  >
                    {task.notes}
                  </Text>
                ) : null}

                {hasBadgesRow ? (
                  <View style={styles.badgesRow}>
                    {showProject && badges?.project ? (
                      <View style={[styles.metaChip, { backgroundColor: chipBg }]}>
                        <Folder color={cardTheme.titleColor} size={10} strokeWidth={2.2} />
                        <Text
                          numberOfLines={1}
                          style={[styles.metaChipText, { color: cardTheme.titleColor }]}
                        >
                          {badges.project.name}
                        </Text>
                      </View>
                    ) : null}

                    {task.repeatRule ? (
                      <View style={[styles.metaChip, { backgroundColor: chipBg }]}>
                        <Repeat color={cardTheme.titleColor} size={10} strokeWidth={2.2} />
                        <Text
                          numberOfLines={1}
                          style={[styles.metaChipText, { color: cardTheme.titleColor }]}
                        >
                          {formatRecurrenceSummary(task.repeatRule)}
                        </Text>
                      </View>
                    ) : null}

                    {hasReminder ? (
                      <View style={[styles.metaChip, { backgroundColor: chipBg }]}>
                        <Bell color={cardTheme.titleColor} size={10} strokeWidth={2.2} />
                        <Text
                          numberOfLines={1}
                          style={[styles.metaChipText, { color: cardTheme.titleColor }]}
                        >
                          {formatReminderOffsetLabel(task.reminderOffsetMin, true)}
                        </Text>
                      </View>
                    ) : null}

                    {hasSubtasks && badges ? (
                      <View style={[styles.metaChip, { backgroundColor: chipBg }]}>
                        <GitBranch color={cardTheme.titleColor} size={10} strokeWidth={2.2} />
                        <Text style={[styles.metaChipText, { color: cardTheme.titleColor }]}>
                          {badges.subtaskDone}/{badges.subtaskTotal}
                        </Text>
                      </View>
                    ) : null}

                    {hasChecklist && badges ? (
                      <View style={[styles.metaChip, { backgroundColor: chipBg }]}>
                        <CheckSquare color={cardTheme.titleColor} size={10} strokeWidth={2.2} />
                        <Text style={[styles.metaChipText, { color: cardTheme.titleColor }]}>
                          {badges.checklistDone}/{badges.checklistTotal}
                        </Text>
                      </View>
                    ) : null}

                    {hasLocation && resolvedLocationName ? (
                      <View style={[styles.metaChip, { backgroundColor: chipBg }]}>
                        <MapPin color={cardTheme.titleColor} size={10} strokeWidth={2.2} />
                        <Text
                          numberOfLines={1}
                          style={[styles.metaChipText, { color: cardTheme.titleColor }]}
                        >
                          {resolvedLocationName}
                        </Text>
                      </View>
                    ) : null}

                    {hasAttachments ? (
                      <View style={[styles.metaChip, { backgroundColor: chipBg }]}>
                        <Paperclip color={cardTheme.titleColor} size={10} strokeWidth={2.2} />
                        <Text style={[styles.metaChipText, { color: cardTheme.titleColor }]}>
                          {resolvedAttachmentCount}
                        </Text>
                      </View>
                    ) : null}

                    {visibleTags.map((tag) => (
                      <View key={tag.id} style={[styles.metaChip, { backgroundColor: chipBg }]}>
                        <View style={[styles.tagDot, { backgroundColor: tag.color }]} />
                        <Text
                          numberOfLines={1}
                          style={[styles.metaChipText, { color: cardTheme.titleColor }]}
                        >
                          {tag.name}
                        </Text>
                      </View>
                    ))}
                  </View>
                ) : null}
              </View>

              <View style={[styles.pillBadge, { backgroundColor: cardTheme.badgeBg }]}>
                <Text
                  numberOfLines={1}
                  style={[styles.pillText, { color: cardTheme.badgeTextColor }]}
                >
                  {pillLabel}
                </Text>
              </View>
            </Animated.View>
          </Pressable>
        </View>
      </ReanimatedSwipeable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  swipeContainer: {
    borderRadius: themeTokens.radius.card,
    marginBottom: themeTokens.spacing.md,
    overflow: 'hidden',
  },
  swipeAction: {
    width: 92,
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  completeAction: {
    backgroundColor: themeTokens.colors.success,
  },
  deleteAction: {
    backgroundColor: themeTokens.colors.danger,
  },
  swipeLabel: {
    color: themeTokens.colors.inkOnDark,
    fontSize: 12,
    fontWeight: '700',
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: themeTokens.radius.card,
    paddingVertical: 14,
    paddingLeft: 8,
    paddingRight: 16,
    minHeight: 86,
  },
  checkboxHitTarget: {
    width: themeTokens.touchTargetMin,
    height: themeTokens.touchTargetMin,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxVisual: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bodyHitTarget: {
    flex: 1,
    minHeight: themeTokens.touchTargetMin,
    justifyContent: 'center',
    paddingLeft: 2,
  },
  bodyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  textColumn: {
    flex: 1,
    gap: 4,
  },
  eyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  eyebrowText: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  title: {
    fontFamily: themeTokens.fonts.display,
    fontSize: 18,
    fontWeight: '700',
    lineHeight: 23,
  },
  titleDone: {
    textDecorationLine: 'line-through',
  },
  notesPreview: {
    fontSize: 12,
    lineHeight: 17,
  },
  badgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4,
  },
  metaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: themeTokens.radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 3,
    maxWidth: 118,
  },
  metaChipText: {
    fontSize: 11,
    fontWeight: '600',
  },
  tagDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  pillBadge: {
    borderRadius: themeTokens.radius.pill,
    paddingHorizontal: 13,
    paddingVertical: 9,
    maxWidth: 124,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillText: {
    fontSize: 12,
    fontWeight: '700',
  },
});
