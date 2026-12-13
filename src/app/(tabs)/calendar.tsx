import { format } from 'date-fns';
import * as Haptics from 'expo-haptics';
import { router, useFocusEffect } from 'expo-router';
import { CalendarDays, Clock3, Plus } from 'lucide-react-native';
import React, { useCallback, useState } from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { CalendarMonthGrid } from '@/components/calendar/CalendarMonthGrid';
import { DayTimelineView } from '@/components/calendar/DayTimelineView';
import { RescheduleTaskModal } from '@/components/calendar/RescheduleTaskModal';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import { UndoSnackbar } from '@/components/ui/UndoSnackbar';
import type { TaskRecord } from '@/db/types';
import { useAppTheme } from '@/hooks/use-app-theme';
import { useCalendarDay, useCalendarMonth } from '@/hooks/use-calendar';
import { useStatusBarStyle } from '@/hooks/use-status-bar';
import { habitRepo, taskRepo } from '@/repositories';
import {
  parseLocalDateKey,
  toLocalDateKey,
} from '@/services/habit-service';
import { notificationRuntime } from '@/services/notification-runtime';
import { useUiStore } from '@/stores/ui-store';
import { themeTokens } from '@/theme/tokens';

export default function CalendarScreen() {
  const theme = useAppTheme();
  useStatusBarStyle(theme.statusBarSecondary);
  const insets = useSafeAreaInsets();

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [viewYear, setViewYear] = useState(() => new Date().getFullYear());
  const [viewMonth1, setViewMonth1] = useState(() => new Date().getMonth() + 1);
  const [selectedDateKey, setSelectedDateKey] = useState(() =>
    toLocalDateKey(Date.now())
  );
  const [viewMode, setViewMode] = useState<'agenda' | 'timeline'>('agenda');
  const [rescheduleTarget, setRescheduleTarget] = useState<TaskRecord | null>(
    null
  );

  const showUndoDelete = useUiStore((s) => s.showUndoDelete);

  useFocusEffect(
    useCallback(() => {
      setNowMs(Date.now());
    }, [])
  );

  const todayKey = toLocalDateKey(nowMs);
  const { cells, weekdayLabels } = useCalendarMonth(viewYear, viewMonth1, nowMs);
  const { timeline, scheduledHabits } = useCalendarDay(selectedDateKey);

  const handlePrevMonth = () => {
    if (viewMonth1 === 1) {
      setViewYear((y) => y - 1);
      setViewMonth1(12);
    } else {
      setViewMonth1((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth1 === 12) {
      setViewYear((y) => y + 1);
      setViewMonth1(1);
    } else {
      setViewMonth1((m) => m + 1);
    }
  };

  const handleJumpToday = () => {
    const freshNow = Date.now();
    const d = new Date(freshNow);
    setNowMs(freshNow);
    setViewYear(d.getFullYear());
    setViewMonth1(d.getMonth() + 1);
    setSelectedDateKey(toLocalDateKey(freshNow));
  };

  const handleSelectDate = (dateKey: string) => {
    setSelectedDateKey(dateKey);
    const parsed = parseLocalDateKey(dateKey);
    setViewYear(parsed.getFullYear());
    setViewMonth1(parsed.getMonth() + 1);
  };

  const handleOpenTask = (task: TaskRecord) => {
    router.push({ pathname: '/task/[id]', params: { id: task.id } });
  };

  const handleToggleTaskDone = (task: TaskRecord) => {
    taskRepo.toggleDone(task.id);
    void notificationRuntime.syncTasksAfterBulkChange();
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setNowMs(Date.now());
  };

  const handleDeleteTask = (task: TaskRecord) => {
    taskRepo.softDelete(task.id);
    void notificationRuntime.cancelTask(task.id);
    showUndoDelete(task.id, task.title);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(
      () => {}
    );
    setNowMs(Date.now());
  };

  const handleReschedule = (
    task: TaskRecord,
    payload: { dueAt: number; hasTime: boolean }
  ) => {
    taskRepo.update(task.id, {
      dueAt: payload.dueAt,
      hasTime: payload.hasTime,
    });
    void notificationRuntime.syncTask(task.id);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
      () => {}
    );
    setNowMs(Date.now());
  };

  const handleToggleHabit = (habitId: string) => {
    try {
      habitRepo.toggleCheckIn(habitId, selectedDateKey);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    } catch (err) {
      Alert.alert(
        'Cannot update habit',
        err instanceof Error ? err.message : 'Unable to log habit for this date'
      );
    }
  };

  const fabBottom = Math.max(insets.bottom, 12) + 86;

  return (
    <ScreenBackground variant="oliveDark">
      <SafeAreaView edges={['top']} style={styles.safe}>
        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        >
          <View>
            <Text style={[styles.title, { color: theme.colors.inkOnDark }]}>
              Calendar
            </Text>
            <Text style={[styles.subtitle, { color: theme.colors.inkOnDarkMuted }]}>
              {format(parseLocalDateKey(selectedDateKey), 'EEEE, d MMMM yyyy')}
            </Text>
          </View>

          <SurfaceCard style={styles.calendarCard} tone="cream">
            <CalendarMonthGrid
              cells={cells}
              month1={viewMonth1}
              onJumpToday={handleJumpToday}
              onNextMonth={handleNextMonth}
              onPrevMonth={handlePrevMonth}
              onSelectDate={handleSelectDate}
              selectedDateKey={selectedDateKey}
              weekdayLabels={weekdayLabels}
              year={viewYear}
            />
          </SurfaceCard>

          <View style={styles.modeBar}>
            <View style={styles.selectedDateBlock}>
              <Text style={[styles.selectedLabel, { color: theme.colors.inkOnDark }]}>
                {selectedDateKey === todayKey
                  ? 'Today'
                  : format(parseLocalDateKey(selectedDateKey), 'EEE, d MMM')}
              </Text>
            </View>

            <View
              style={[
                styles.segmentedWrap,
                { backgroundColor: theme.colors.canvasDeep },
              ]}
            >
              <TouchableOpacity
                accessibilityRole="tab"
                accessibilityLabel="Agenda view"
                accessibilityState={{ selected: viewMode === 'agenda' }}
                activeOpacity={0.85}
                onPress={() => setViewMode('agenda')}
                style={[
                  styles.segmentBtn,
                  viewMode === 'agenda'
                    ? { backgroundColor: theme.colors.accent }
                    : null,
                ]}
              >
                <CalendarDays
                  color={
                    viewMode === 'agenda'
                      ? theme.colors.inkOnAccent
                      : theme.colors.inkOnDarkMuted
                  }
                  size={15}
                  strokeWidth={2}
                />
                <Text
                  style={[
                    styles.segmentText,
                    {
                      color:
                        viewMode === 'agenda'
                          ? theme.colors.inkOnAccent
                          : theme.colors.inkOnDarkMuted,
                    },
                  ]}
                >
                  Agenda
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                accessibilityRole="tab"
                accessibilityLabel="Hourly timeline view"
                accessibilityState={{ selected: viewMode === 'timeline' }}
                activeOpacity={0.85}
                onPress={() => setViewMode('timeline')}
                style={[
                  styles.segmentBtn,
                  viewMode === 'timeline'
                    ? { backgroundColor: theme.colors.accent }
                    : null,
                ]}
              >
                <Clock3
                  color={
                    viewMode === 'timeline'
                      ? theme.colors.inkOnAccent
                      : theme.colors.inkOnDarkMuted
                  }
                  size={15}
                  strokeWidth={2}
                />
                <Text
                  style={[
                    styles.segmentText,
                    {
                      color:
                        viewMode === 'timeline'
                          ? theme.colors.inkOnAccent
                          : theme.colors.inkOnDarkMuted,
                    },
                  ]}
                >
                  Timeline
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          <DayTimelineView
            dateKey={selectedDateKey}
            mode={viewMode}
            onDeleteTask={handleDeleteTask}
            onOpenTask={handleOpenTask}
            onRescheduleTask={setRescheduleTarget}
            onToggleHabit={handleToggleHabit}
            onToggleTaskDone={handleToggleTaskDone}
            referenceMs={nowMs}
            scheduledHabits={scheduledHabits}
            timeline={timeline}
            todayKey={todayKey}
          />
        </ScrollView>

        <UndoSnackbar />

        <RescheduleTaskModal
          onClose={() => setRescheduleTarget(null)}
          onReschedule={handleReschedule}
          referenceMs={nowMs}
          task={rescheduleTarget}
        />

        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={`Add task on ${selectedDateKey}`}
          activeOpacity={0.85}
          onPress={() =>
            router.push({
              pathname: '/task/new',
              params: { dueDateKey: selectedDateKey },
            })
          }
          style={[
            styles.fab,
            { bottom: fabBottom, backgroundColor: theme.colors.accent },
          ]}
        >
          <Plus color={theme.colors.inkOnAccent} size={26} strokeWidth={2.5} />
        </TouchableOpacity>
      </SafeAreaView>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  content: {
    paddingHorizontal: themeTokens.spacing.screenHorizontal,
    paddingTop: themeTokens.spacing.lg,
    paddingBottom: themeTokens.spacing.dockClearance,
    gap: 16,
  },
  title: {
    fontFamily: themeTokens.fonts.display,
    fontSize: 30,
    fontWeight: '700',
    letterSpacing: -0.5,
  },
  subtitle: {
    marginTop: 4,
    fontSize: 13,
    fontWeight: '500',
  },
  calendarCard: {
    padding: 14,
  },
  modeBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  selectedDateBlock: {
    flex: 1,
  },
  selectedLabel: {
    fontFamily: themeTokens.fonts.display,
    fontSize: 19,
    fontWeight: '700',
  },
  segmentedWrap: {
    flexDirection: 'row',
    borderRadius: themeTokens.radius.pill,
    padding: 4,
    gap: 4,
  },
  segmentBtn: {
    minHeight: 38,
    paddingHorizontal: 14,
    borderRadius: themeTokens.radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  segmentText: {
    fontSize: 13,
    fontWeight: '700',
  },
  fab: {
    position: 'absolute',
    right: themeTokens.spacing.screenHorizontal,
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0E120B',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.35,
    shadowRadius: 14,
    elevation: 10,
  },
});
