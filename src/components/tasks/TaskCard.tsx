import * as Haptics from 'expo-haptics';
import {
  Check,
  Clock3,
  Pin,
  RotateCcw,
  Trash2,
} from 'lucide-react-native';
import React, { useEffect, useRef } from 'react';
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
import type { TaskRecord } from '@/db/types';
import { themeTokens } from '@/theme/tokens';
import { formatTaskDueLabel, getPriorityMeta } from '@/utils/task-form';
import { resolveTaskCardTheme } from '@/utils/task-theme';

interface TaskCardProps {
  task: TaskRecord;
  referenceMs: number;
  onPress: (task: TaskRecord) => void;
  onToggleDone: (task: TaskRecord) => void;
  onDelete: (task: TaskRecord) => void;
}

export function TaskCard({
  task,
  referenceMs,
  onPress,
  onToggleDone,
  onDelete,
}: TaskCardProps) {
  const swipeableRef = useRef<SwipeableMethods>(null);
  const isDone = task.status === 'done';
  const cardTheme = resolveTaskCardTheme(task, referenceMs);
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
                    numberOfLines={2}
                    style={[styles.notesPreview, { color: cardTheme.notesColor }]}
                  >
                    {task.notes}
                  </Text>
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
