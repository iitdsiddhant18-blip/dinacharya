import type { TaskRecord } from '@/db/types';
import { themeTokens } from '@/theme/tokens';
import { formatTaskDueLabel, getPriorityMeta } from '@/utils/task-form';
import * as Haptics from 'expo-haptics';
import {
  Check,
  Clock3,
  FileText,
  Flag,
  Pin,
  RotateCcw,
  Trash2,
} from 'lucide-react-native';
import { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import ReanimatedSwipeable, {
  type SwipeableMethods,
  type SwipeableProps,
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
  const priorityMeta = getPriorityMeta(task.priority);
  const dueInfo = formatTaskDueLabel(task.dueAt, task.hasTime, referenceMs);

  const completionProgress = useSharedValue(isDone ? 1 : 0);

  useEffect(() => {
    completionProgress.value = withTiming(isDone ? 1 : 0, { duration: 220 });
  }, [isDone, completionProgress]);

  const contentAnimatedStyle = useAnimatedStyle(() => ({
    opacity: 1 - completionProgress.value * 0.35,
  }));

  const handleToggle = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onToggleDone(task);
  };

  const handleSwipeOpen = (direction: 'left' | 'right') => {
    swipeableRef.current?.close();
    if (direction === 'left') {
      // User swiped right, revealing left complete/reopen action
      handleToggle();
    } else {
      // User swiped left, revealing right delete action
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      onDelete(task);
    }
  };

  const renderLeftActions: SwipeableProps['renderLeftActions'] = () => (
    <View style={[styles.swipeAction, styles.completeAction]}>
      {isDone ? (
        <RotateCcw size={20} color={themeTokens.colors.textOnDark} strokeWidth={2} />
      ) : (
        <Check size={20} color={themeTokens.colors.textOnDark} strokeWidth={2.2} />
      )}
      <Text style={styles.swipeLabel}>{isDone ? 'Reopen' : 'Done'}</Text>
    </View>
  );

  const renderRightActions: SwipeableProps['renderRightActions'] = () => (
    <View style={[styles.swipeAction, styles.deleteAction]}>
      <Trash2 size={20} color={themeTokens.colors.textOnDark} strokeWidth={2} />
      <Text style={styles.swipeLabel}>Delete</Text>
    </View>
  );

  return (
    <Animated.View layout={LinearTransition.springify().damping(18).stiffness(180)}>
      <ReanimatedSwipeable
        ref={swipeableRef}
        containerStyle={styles.swipeContainer}
        dragOffsetFromLeft={18}
        dragOffsetFromRight={-18}
        friction={2}
        leftThreshold={56}
        rightThreshold={56}
        onSwipeableOpen={handleSwipeOpen}
        renderLeftActions={renderLeftActions}
        renderRightActions={renderRightActions}
      >
        <View style={styles.card}>
          <Pressable
            accessibilityRole="checkbox"
            accessibilityLabel={isDone ? `Mark ${task.title} as not done` : `Complete ${task.title}`}
            accessibilityState={{ checked: isDone }}
            onPress={handleToggle}
            style={({ pressed }) => [styles.checkboxHitTarget, pressed ? styles.pressed : null]}
          >
            <View
              style={[
                styles.checkboxVisual,
                isDone ? styles.checkboxChecked : null,
                !isDone && task.priority > 0 ? { borderColor: priorityMeta.color } : null,
              ]}
            >
              {isDone ? (
                <Check size={14} color={themeTokens.colors.textOnDark} strokeWidth={2.6} />
              ) : null}
            </View>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Edit ${task.title}`}
            onPress={() => onPress(task)}
            style={({ pressed }) => [styles.bodyHitTarget, pressed ? styles.pressed : null]}
          >
            <Animated.View style={[styles.bodyContent, contentAnimatedStyle]}>
              <View style={styles.titleRow}>
                <Text numberOfLines={2} style={[styles.title, isDone ? styles.titleDone : null]}>
                  {task.title}
                </Text>
                {task.isPinned ? (
                  <Pin size={14} color={themeTokens.colors.accentPrimary} strokeWidth={2} />
                ) : null}
              </View>

              {dueInfo || task.priority > 0 || task.notes ? (
                <View style={styles.metaRow}>
                  {dueInfo ? (
                    <View
                      style={[
                        styles.metaPill,
                        !isDone && dueInfo.isOverdue ? styles.overduePill : null,
                      ]}
                    >
                      <Clock3
                        size={12}
                        strokeWidth={2}
                        color={
                          !isDone && dueInfo.isOverdue
                            ? themeTokens.colors.textOnDark
                            : themeTokens.colors.accentPrimary
                        }
                      />
                      <Text
                        style={[
                          styles.metaText,
                          !isDone && dueInfo.isOverdue ? styles.overdueText : null,
                        ]}
                      >
                        {dueInfo.label}
                      </Text>
                    </View>
                  ) : null}

                  {task.priority > 0 ? (
                    <View style={styles.metaPill}>
                      <Flag size={12} strokeWidth={2.2} color={priorityMeta.color} />
                      <Text style={[styles.metaText, { color: priorityMeta.color }]}>
                        {priorityMeta.label}
                      </Text>
                    </View>
                  ) : null}

                  {task.notes ? (
                    <View style={styles.notesIndicator}>
                      <FileText
                        size={13}
                        color={themeTokens.colors.textSecondary}
                        strokeWidth={1.8}
                      />
                    </View>
                  ) : null}
                </View>
              ) : null}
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
    width: 96,
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  completeAction: {
    backgroundColor: themeTokens.colors.accentSoftMint,
  },
  deleteAction: {
    backgroundColor: themeTokens.colors.danger,
  },
  swipeLabel: {
    color: themeTokens.colors.textOnDark,
    fontSize: 12,
    fontWeight: '600',
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: themeTokens.colors.surfaceGlass,
    borderRadius: themeTokens.radius.card,
    borderWidth: 1,
    borderColor: themeTokens.colors.glassBorder,
    paddingVertical: 10,
    paddingLeft: 8,
    paddingRight: 16,
    minHeight: 68,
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
    borderColor: themeTokens.colors.accentPrimary,
    backgroundColor: themeTokens.colors.surfacePure,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxChecked: {
    backgroundColor: themeTokens.colors.accentPrimary,
    borderColor: themeTokens.colors.accentPrimary,
  },
  bodyHitTarget: {
    flex: 1,
    minHeight: themeTokens.touchTargetMin,
    justifyContent: 'center',
    paddingLeft: 4,
  },
  bodyContent: {
    gap: 6,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  title: {
    flex: 1,
    color: themeTokens.colors.textPrimary,
    fontSize: 16,
    fontWeight: '600',
    lineHeight: 22,
  },
  titleDone: {
    textDecorationLine: 'line-through',
    color: themeTokens.colors.textSecondary,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  metaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: themeTokens.colors.surfaceGlassSubtle,
    borderRadius: themeTokens.radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  overduePill: {
    backgroundColor: themeTokens.colors.accentCoral,
  },
  metaText: {
    color: themeTokens.colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  overdueText: {
    color: themeTokens.colors.textOnDark,
  },
  notesIndicator: {
    paddingHorizontal: 4,
  },
  pressed: {
    opacity: 0.78,
  },
});
