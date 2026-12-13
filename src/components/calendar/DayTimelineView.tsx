import { format } from 'date-fns';
import {
  CalendarClock,
  Check,
  Clock3,
  Snowflake,
  Trash2,
} from 'lucide-react-native';
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { HabitIcon } from '@/components/ui/HabitIcon';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import type { TaskRecord } from '@/db/types';
import { useAppTheme } from '@/hooks/use-app-theme';
import type { CalendarDayHabitItem } from '@/hooks/use-calendar';
import type { DayTimelineLayout } from '@/services/calendar-service';
import { themeTokens } from '@/theme/tokens';
import {
  computeTimelineHourBounds,
  formatHourLabel,
} from '@/utils/habit-calendar-ui';
import { resolveTaskCardTheme } from '@/utils/task-theme';

const HOUR_HEIGHT = 64;

interface DayTimelineViewProps {
  dateKey: string;
  todayKey: string;
  mode: 'agenda' | 'timeline';
  timeline: DayTimelineLayout;
  scheduledHabits: CalendarDayHabitItem[];
  referenceMs: number;
  onOpenTask: (task: TaskRecord) => void;
  onToggleTaskDone: (task: TaskRecord) => void;
  onRescheduleTask: (task: TaskRecord) => void;
  onDeleteTask: (task: TaskRecord) => void;
  onToggleHabit: (habitId: string) => void;
}

export function DayTimelineView({
  dateKey,
  todayKey,
  mode,
  timeline,
  scheduledHabits,
  referenceMs,
  onOpenTask,
  onToggleTaskDone,
  onRescheduleTask,
  onDeleteTask,
  onToggleHabit,
}: DayTimelineViewProps) {
  const theme = useAppTheme();
  const isFutureDay = dateKey > todayKey;
  const bounds = computeTimelineHourBounds(timeline.timedBlocks);

  const hasAnyContent =
    scheduledHabits.length > 0 ||
    timeline.allDayTasks.length > 0 ||
    timeline.timedBlocks.length > 0 ||
    timeline.completedTasks.length > 0;

  const refDate = new Date(referenceMs);
  const nowMinutes = refDate.getHours() * 60 + refDate.getMinutes();
  const showNowLine =
    dateKey === todayKey &&
    nowMinutes >= bounds.startHour * 60 &&
    nowMinutes <= (bounds.endHour + 1) * 60;
  const nowTop = (nowMinutes - bounds.startHour * 60) * (HOUR_HEIGHT / 60);

  const renderTaskRow = (task: TaskRecord) => {
    const resolved = resolveTaskCardTheme(task, referenceMs, theme.colors);
    const isDone = task.status === 'done';
    const timeLabel =
      task.hasTime && task.dueAt !== null
        ? format(new Date(task.dueAt), 'h:mm a')
        : 'All day';

    return (
      <View
        key={task.id}
        style={[styles.taskRow, { backgroundColor: resolved.cardBg }]}
      >
        <TouchableOpacity
          accessibilityRole="checkbox"
          accessibilityLabel={
            isDone ? `Mark ${task.title} as not done` : `Complete ${task.title}`
          }
          accessibilityState={{ checked: isDone }}
          activeOpacity={0.8}
          onPress={() => onToggleTaskDone(task)}
          style={styles.checkHit}
        >
          <View
            style={[
              styles.checkBox,
              { borderColor: resolved.checkboxBorder },
              isDone ? { backgroundColor: resolved.checkboxFill } : null,
            ]}
          >
            {isDone ? (
              <Check color={resolved.checkboxCheckColor} size={13} strokeWidth={2.8} />
            ) : null}
          </View>
        </TouchableOpacity>

        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={`Open task ${task.title}`}
          activeOpacity={0.8}
          onPress={() => onOpenTask(task)}
          style={styles.taskBody}
        >
          <Text
            numberOfLines={2}
            style={[
              styles.taskTitle,
              { color: resolved.titleColor },
              isDone ? styles.taskTitleDone : null,
            ]}
          >
            {task.title}
          </Text>
          <View style={[styles.badge, { backgroundColor: resolved.badgeBg }]}>
            <Clock3 color={resolved.badgeTextColor} size={11} strokeWidth={2.2} />
            <Text style={[styles.badgeText, { color: resolved.badgeTextColor }]}>
              {timeLabel}
            </Text>
          </View>
        </TouchableOpacity>

        {!isDone ? (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={`Reschedule ${task.title}`}
            activeOpacity={0.8}
            onPress={() => onRescheduleTask(task)}
            style={styles.iconActionBtn}
          >
            <CalendarClock color={resolved.titleColor} size={18} strokeWidth={2} />
          </TouchableOpacity>
        ) : null}

        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={`Delete ${task.title}`}
          activeOpacity={0.8}
          onPress={() => onDeleteTask(task)}
          style={styles.iconActionBtn}
        >
          <Trash2 color={resolved.eyebrowColor} size={17} strokeWidth={2} />
        </TouchableOpacity>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      {scheduledHabits.length > 0 ? (
        <SurfaceCard style={styles.habitsCard} tone="cream">
          <Text style={[styles.sectionEyebrow, { color: theme.colors.inkSecondary }]}>
            Scheduled habits
          </Text>
          <View style={styles.habitsWrap}>
            {scheduledHabits.map((item) => {
              const activeTint = item.completed
                ? item.habit.color
                : item.frozen
                  ? '#5A7D8C'
                  : theme.colors.sandPill;
              const textInk = item.completed
                ? theme.colors.inkOnAccent
                : item.frozen
                  ? theme.colors.inkOnDark
                  : theme.colors.inkPrimary;

              return (
                <TouchableOpacity
                  key={item.habit.id}
                  accessibilityRole="checkbox"
                  accessibilityLabel={`${item.habit.name}, ${item.status}`}
                  accessibilityState={{ checked: item.completed, disabled: isFutureDay }}
                  activeOpacity={isFutureDay ? 1 : 0.85}
                  disabled={isFutureDay}
                  onPress={() => onToggleHabit(item.habit.id)}
                  style={[
                    styles.habitChip,
                    { backgroundColor: activeTint },
                    isFutureDay ? styles.habitDisabled : null,
                  ]}
                >
                  <HabitIcon color={textInk} name={item.icon} size={14} />
                  <Text numberOfLines={1} style={[styles.habitChipText, { color: textInk }]}>
                    {item.habit.name}
                  </Text>
                  {item.completed ? (
                    <Check color={textInk} size={14} strokeWidth={2.6} />
                  ) : item.frozen ? (
                    <Snowflake color={textInk} size={14} strokeWidth={2.2} />
                  ) : null}
                </TouchableOpacity>
              );
            })}
          </View>
        </SurfaceCard>
      ) : null}

      {!hasAnyContent ? (
        <SurfaceCard style={styles.emptyCard} tone="cream">
          <Text style={[styles.emptyTitle, { color: theme.colors.inkPrimary }]}>
            Clear day
          </Text>
          <Text style={[styles.emptySubtitle, { color: theme.colors.inkSecondary }]}>
            No tasks or scheduled routines on this date. Tap + below to plan something.
          </Text>
        </SurfaceCard>
      ) : null}

      {timeline.allDayTasks.length > 0 ? (
        <View style={styles.sectionBlock}>
          <Text style={[styles.sectionHeader, { color: theme.colors.inkOnDark }]}>
            All-day · {timeline.allDayTasks.length}
          </Text>
          <View style={styles.cardsStack}>{timeline.allDayTasks.map(renderTaskRow)}</View>
        </View>
      ) : null}

      {mode === 'agenda' ? (
        timeline.timedBlocks.length > 0 ? (
          <View style={styles.sectionBlock}>
            <Text style={[styles.sectionHeader, { color: theme.colors.inkOnDark }]}>
              Timed Schedule · {timeline.timedBlocks.length}
            </Text>
            <View style={styles.cardsStack}>
              {timeline.timedBlocks.map((block) => renderTaskRow(block.task))}
            </View>
          </View>
        ) : null
      ) : (
        <SurfaceCard style={styles.timelineCard} tone="cream">
          <Text style={[styles.sectionEyebrow, { color: theme.colors.inkSecondary }]}>
            Hourly Timeline ({timeline.timedBlocks.length} scheduled)
          </Text>
          <View style={styles.timelineCanvas}>
            <View style={styles.hoursGrid}>
              {bounds.hours.map((h) => (
                <View
                  key={`hour-row-${h}`}
                  style={[styles.hourRow, { borderTopColor: theme.colors.borderWarm }]}
                >
                  <Text style={[styles.hourLabel, { color: theme.colors.inkSecondary }]}>
                    {formatHourLabel(h)}
                  </Text>
                  <View style={styles.hourTrackSpace} />
                </View>
              ))}
            </View>

            <View pointerEvents="box-none" style={styles.blocksOverlay}>
              {showNowLine ? (
                <View
                  pointerEvents="none"
                  style={[
                    styles.nowLine,
                    { top: nowTop, backgroundColor: theme.colors.accent },
                  ]}
                >
                  <View
                    style={[styles.nowDot, { backgroundColor: theme.colors.accent }]}
                  />
                </View>
              ) : null}

              {timeline.timedBlocks.map((block) => {
                const resolved = resolveTaskCardTheme(
                  block.task,
                  referenceMs,
                  theme.colors
                );
                const top =
                  (block.startMinutes - bounds.startHour * 60) * (HOUR_HEIGHT / 60);
                const height = Math.max(
                  46,
                  (block.endMinutes - block.startMinutes) * (HOUR_HEIGHT / 60) - 4
                );
                const leftPct = `${(block.laneIndex / block.laneCount) * 100}%` as const;
                const widthPct = `${(1 / block.laneCount) * 100}%` as const;

                return (
                  <View
                    key={block.task.id}
                    style={[
                      styles.blockLaneWrap,
                      {
                        top,
                        height,
                        left: leftPct,
                        width: widthPct,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.timelineBlock,
                        { backgroundColor: resolved.cardBg },
                      ]}
                    >
                      <TouchableOpacity
                        accessibilityRole="button"
                        accessibilityLabel={`Open ${block.task.title} at ${format(
                          new Date(block.task.dueAt as number),
                          'h:mm a'
                        )}`}
                        activeOpacity={0.85}
                        onPress={() => onOpenTask(block.task)}
                        style={styles.timelineBlockTouch}
                      >
                        <Text
                          numberOfLines={1}
                          style={[styles.blockTitle, { color: resolved.titleColor }]}
                        >
                          {block.task.title}
                        </Text>
                        <Text
                          numberOfLines={1}
                          style={[styles.blockTime, { color: resolved.eyebrowColor }]}
                        >
                          {format(new Date(block.task.dueAt as number), 'h:mm a')}
                        </Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        accessibilityRole="button"
                        accessibilityLabel={`Reschedule ${block.task.title}`}
                        activeOpacity={0.8}
                        onPress={() => onRescheduleTask(block.task)}
                        style={styles.blockRescheduleBtn}
                      >
                        <CalendarClock
                          color={resolved.titleColor}
                          size={15}
                          strokeWidth={2}
                        />
                      </TouchableOpacity>
                    </View>
                  </View>
                );
              })}
            </View>
          </View>
        </SurfaceCard>
      )}

      {timeline.completedTasks.length > 0 ? (
        <View style={styles.sectionBlock}>
          <Text style={[styles.sectionHeader, { color: theme.colors.inkOnDarkMuted }]}>
            Completed · {timeline.completedTasks.length}
          </Text>
          <View style={styles.cardsStack}>{timeline.completedTasks.map(renderTaskRow)}</View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 16,
  },
  habitsCard: {
    gap: 10,
    padding: 16,
  },
  sectionEyebrow: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  habitsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  habitChip: {
    minHeight: 40,
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: themeTokens.radius.pill,
  },
  habitDisabled: {
    opacity: 0.55,
  },
  habitChipText: {
    fontSize: 13,
    fontWeight: '700',
    flexShrink: 1,
  },
  emptyCard: {
    alignItems: 'center',
    paddingVertical: 26,
    gap: 6,
  },
  emptyTitle: {
    fontFamily: themeTokens.fonts.display,
    fontSize: 18,
    fontWeight: '700',
  },
  emptySubtitle: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  sectionBlock: {
    gap: 10,
  },
  sectionHeader: {
    fontFamily: themeTokens.fonts.display,
    fontSize: 17,
    fontWeight: '700',
  },
  cardsStack: {
    gap: 10,
  },
  taskRow: {
    borderRadius: 20,
    paddingVertical: 10,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  checkHit: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkBox: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  taskBody: {
    flex: 1,
    gap: 5,
  },
  taskTitle: {
    fontFamily: themeTokens.fonts.display,
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 20,
  },
  taskTitleDone: {
    textDecorationLine: 'line-through',
    opacity: 0.75,
  },
  badge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: themeTokens.radius.pill,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  iconActionBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timelineCard: {
    padding: 16,
    gap: 12,
  },
  timelineCanvas: {
    position: 'relative',
  },
  hoursGrid: {
    width: '100%',
  },
  hourRow: {
    height: HOUR_HEIGHT,
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  hourLabel: {
    width: 50,
    paddingTop: 4,
    fontSize: 11,
    fontWeight: '600',
  },
  hourTrackSpace: {
    flex: 1,
    height: HOUR_HEIGHT,
  },
  blocksOverlay: {
    position: 'absolute',
    top: 0,
    left: 52,
    right: 0,
    bottom: 0,
  },
  nowLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 2,
    zIndex: 5,
  },
  nowDot: {
    position: 'absolute',
    left: -4,
    top: -3,
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  blockLaneWrap: {
    position: 'absolute',
    paddingHorizontal: 2,
    zIndex: 2,
  },
  timelineBlock: {
    flex: 1,
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
  },
  timelineBlockTouch: {
    flex: 1,
    justifyContent: 'center',
    gap: 1,
  },
  blockTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  blockTime: {
    fontSize: 11,
    fontWeight: '600',
  },
  blockRescheduleBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
