import * as Haptics from 'expo-haptics';
import { ChevronDown, ChevronUp, GripVertical } from 'lucide-react-native';
import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  LinearTransition,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import type { TaskRecord } from '@/db/types';
import { themeTokens } from '@/theme/tokens';
import { resolveTaskCardTheme } from '@/utils/task-theme';

const ROW_STRIDE = 78;

interface ReorderableRowProps {
  task: TaskRecord;
  index: number;
  total: number;
  referenceMs: number;
  isDragging: boolean;
  onDragStart: (index: number) => void;
  onDragEnd: (fromIndex: number, toIndex: number) => void;
  onStepMove: (fromIndex: number, toIndex: number) => void;
}

function ReorderableRow({
  task,
  index,
  total,
  referenceMs,
  isDragging,
  onDragStart,
  onDragEnd,
  onStepMove,
}: ReorderableRowProps) {
  const cardTheme = resolveTaskCardTheme(task, referenceMs);
  const translateY = useSharedValue(0);
  const scale = useSharedValue(1);
  const lastCrossedOffset = useSharedValue(0);

  const panGesture = Gesture.Pan()
    .runOnJS(true)
    .onBegin(() => {
      scale.value = withSpring(1.03, { damping: 18, stiffness: 220 });
      lastCrossedOffset.value = 0;
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      onDragStart(index);
    })
    .onUpdate((event) => {
      translateY.value = event.translationY;
      const offsetSteps = Math.round(event.translationY / ROW_STRIDE);
      if (offsetSteps !== lastCrossedOffset.value) {
        lastCrossedOffset.value = offsetSteps;
        Haptics.selectionAsync().catch(() => {});
      }
    })
    .onEnd((event) => {
      const offsetSteps = Math.round(event.translationY / ROW_STRIDE);
      const targetIndex = Math.max(0, Math.min(total - 1, index + offsetSteps));
      translateY.value = withSpring(0, { damping: 20, stiffness: 240 });
      scale.value = withSpring(1, { damping: 20, stiffness: 240 });
      onDragEnd(index, targetIndex);
    })
    .onFinalize(() => {
      translateY.value = withSpring(0, { damping: 20, stiffness: 240 });
      scale.value = withSpring(1, { damping: 20, stiffness: 240 });
    });

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }, { scale: scale.value }],
  }));

  return (
    <Animated.View
      layout={LinearTransition.springify().damping(18).stiffness(180)}
      style={[styles.rowOuter, isDragging && styles.rowDragging, animatedStyle]}
    >
      <View style={[styles.rowCard, { backgroundColor: cardTheme.cardBg }]}>
        <GestureDetector gesture={panGesture}>
          <View
            accessibilityRole="adjustable"
            accessibilityLabel={`Drag to reorder ${task.title}`}
            style={styles.dragHandle}
          >
            <GripVertical color={cardTheme.titleColor} size={20} strokeWidth={2.2} />
          </View>
        </GestureDetector>

        <View style={styles.titleBox}>
          <Text
            numberOfLines={1}
            style={[styles.rowTitle, { color: cardTheme.titleColor }]}
          >
            {task.title}
          </Text>
          <Text
            numberOfLines={1}
            style={[styles.rowEyebrow, { color: cardTheme.eyebrowColor }]}
          >
            Position {index + 1} of {total}
          </Text>
        </View>

        <View style={styles.stepControls}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={`Move ${task.title} up`}
            activeOpacity={0.8}
            disabled={index === 0}
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              onStepMove(index, index - 1);
            }}
            style={[styles.stepBtn, index === 0 && styles.stepBtnDisabled]}
          >
            <ChevronUp color={cardTheme.titleColor} size={18} strokeWidth={2.2} />
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={`Move ${task.title} down`}
            activeOpacity={0.8}
            disabled={index === total - 1}
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              onStepMove(index, index + 1);
            }}
            style={[styles.stepBtn, index === total - 1 && styles.stepBtnDisabled]}
          >
            <ChevronDown color={cardTheme.titleColor} size={18} strokeWidth={2.2} />
          </TouchableOpacity>
        </View>
      </View>
    </Animated.View>
  );
}

interface ReorderableTaskListProps {
  tasks: TaskRecord[];
  referenceMs: number;
  onReorder: (orderedIds: string[], fromIndex: number, toIndex: number) => void;
}

export function ReorderableTaskList({
  tasks,
  referenceMs,
  onReorder,
}: ReorderableTaskListProps) {
  const [draggingIndex, setDraggingIndex] = useState<number | null>(null);

  const orderedIds = tasks.map((t) => t.id);

  const handleCommit = (fromIndex: number, toIndex: number) => {
    setDraggingIndex(null);
    if (fromIndex !== toIndex) {
      onReorder(orderedIds, fromIndex, toIndex);
    }
  };

  return (
    <View style={styles.list}>
      <Text style={styles.helperBanner}>
        Hold and drag the grip handle (or tap arrows) to reorder. Changes save instantly.
      </Text>
      {tasks.map((task, index) => (
        <ReorderableRow
          key={task.id}
          task={task}
          index={index}
          total={tasks.length}
          referenceMs={referenceMs}
          isDragging={draggingIndex === index}
          onDragStart={setDraggingIndex}
          onDragEnd={handleCommit}
          onStepMove={(from, to) => onReorder(orderedIds, from, to)}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: {
    gap: 10,
  },
  helperBanner: {
    color: themeTokens.colors.inkSecondary,
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 4,
  },
  rowOuter: {
    zIndex: 1,
  },
  rowDragging: {
    zIndex: 50,
    elevation: 12,
  },
  rowCard: {
    minHeight: 68,
    borderRadius: themeTokens.radius.tile,
    flexDirection: 'row',
    alignItems: 'center',
    paddingRight: 8,
  },
  dragHandle: {
    width: themeTokens.touchTargetMin,
    height: 64,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleBox: {
    flex: 1,
    gap: 2,
  },
  rowTitle: {
    fontFamily: themeTokens.fonts.display,
    fontSize: 16,
    fontWeight: '700',
  },
  rowEyebrow: {
    fontSize: 11,
    fontWeight: '600',
  },
  stepControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  stepBtn: {
    width: 40,
    height: 44,
    borderRadius: themeTokens.radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBtnDisabled: {
    opacity: 0.3,
  },
});
