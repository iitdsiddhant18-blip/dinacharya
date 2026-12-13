import { format } from 'date-fns';
import * as Haptics from 'expo-haptics';
import { router, useFocusEffect } from 'expo-router';
import {
  Award,
  Check,
  ChevronDown,
  ChevronUp,
  Flame,
  Plus,
  RotateCcw,
  Snowflake,
  TrendingUp,
} from 'lucide-react-native';
import React, { useCallback, useState } from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  HabitEditorModal,
  type HabitEditorSaveValues,
} from '@/components/habits/HabitEditorModal';
import { HabitHeatmapSvg } from '@/components/habits/HabitHeatmapSvg';
import { HabitIcon } from '@/components/ui/HabitIcon';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import { useAppTheme } from '@/hooks/use-app-theme';
import { useHabitsDashboard } from '@/hooks/use-habits';
import { useStatusBarStyle } from '@/hooks/use-status-bar';
import { habitRepo } from '@/repositories';
import {
  buildHabitHeatmapGrid,
  formatHabitScheduleLabel,
  parseLocalDateKey,
  toLocalDateKey,
} from '@/services/habit-service';
import { useThemeStore } from '@/stores/theme-store';
import { themeTokens } from '@/theme/tokens';

export default function HabitsScreen() {
  const theme = useAppTheme();
  useStatusBarStyle(theme.statusBarSecondary);

  const [todayKey, setTodayKey] = useState(() => toLocalDateKey(Date.now()));
  const [editorVisible, setEditorVisible] = useState(false);
  const [showArchived, setShowArchived] = useState(false);

  const weekStartDay = useThemeStore((s) => s.preferences.weekStartDay);
  const { active, archived } = useHabitsDashboard(todayKey);

  useFocusEffect(
    useCallback(() => {
      setTodayKey(toLocalDateKey(Date.now()));
    }, [])
  );

  const dueTodayItems = active.filter((item) => item.summary.isDueToday);
  const doneTodayCount = dueTodayItems.filter(
    (item) => item.summary.completedToday
  ).length;
  const topStreak = active.reduce(
    (max, item) => Math.max(max, item.summary.currentStreak),
    0
  );

  const handleToggleToday = (habitId: string) => {
    try {
      const result = habitRepo.toggleCheckIn(habitId, todayKey);
      if (result.completed) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
          () => {}
        );
      } else {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      }
    } catch (err) {
      Alert.alert(
        'Check-in failed',
        err instanceof Error ? err.message : 'Unable to update habit'
      );
    }
  };

  const handleFreezeToday = (habitId: string) => {
    try {
      habitRepo.logFreezeDay(habitId, todayKey);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    } catch (err) {
      Alert.alert(
        'Freeze limit reached',
        err instanceof Error ? err.message : 'Weekly freeze limit reached'
      );
    }
  };

  const handleCreateHabit = (values: HabitEditorSaveValues) => {
    try {
      habitRepo.create({
        name: values.name,
        color: values.color,
        icon: values.icon,
        schedule: values.schedule,
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => {}
      );
      setEditorVisible(false);
    } catch (err) {
      Alert.alert(
        'Cannot create habit',
        err instanceof Error ? err.message : 'Invalid habit details'
      );
    }
  };

  const handleRestoreArchived = (habitId: string) => {
    habitRepo.unarchive(habitId);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  };

  return (
    <ScreenBackground variant="oliveDark">
      <SafeAreaView edges={['top']} style={styles.safe}>
        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.headerRow}>
            <View style={styles.headerText}>
              <Text style={[styles.title, { color: theme.colors.inkOnDark }]}>
                Habits
              </Text>
              <Text style={[styles.subtitle, { color: theme.colors.inkOnDarkMuted }]}>
                {format(parseLocalDateKey(todayKey), 'EEEE, d MMMM')} · {active.length}{' '}
                active
              </Text>
            </View>

            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Create new habit"
              activeOpacity={0.85}
              onPress={() => setEditorVisible(true)}
              style={[styles.newBtn, { backgroundColor: theme.colors.accent }]}
            >
              <Plus color={theme.colors.inkOnAccent} size={17} strokeWidth={2.5} />
              <Text style={[styles.newBtnText, { color: theme.colors.inkOnAccent }]}>
                New
              </Text>
            </TouchableOpacity>
          </View>

          <View style={styles.summaryRow}>
            <SurfaceCard style={styles.summaryTile} tone="mint">
              <Text style={[styles.tileEyebrow, { color: theme.colors.inkPrimary }]}>
                Today&apos;s Progress
              </Text>
              <Text style={[styles.tileMetric, { color: theme.colors.inkPrimary }]}>
                {doneTodayCount} / {dueTodayItems.length}
              </Text>
              <Text style={[styles.tileCaption, { color: theme.colors.inkPrimary }]}>
                Scheduled today
              </Text>
            </SurfaceCard>

            <SurfaceCard style={styles.summaryTile} tone="cream">
              <Text style={[styles.tileEyebrow, { color: theme.colors.inkSecondary }]}>
                Top Streak
              </Text>
              <Text style={[styles.tileMetric, { color: theme.colors.inkPrimary }]}>
                {topStreak}d
              </Text>
              <Text style={[styles.tileCaption, { color: theme.colors.inkSecondary }]}>
                Best active run
              </Text>
            </SurfaceCard>
          </View>

          {active.length === 0 ? (
            <SurfaceCard style={styles.emptyCard} tone="cream">
              <View
                style={[
                  styles.emptyIconCircle,
                  { backgroundColor: theme.colors.accent },
                ]}
              >
                <Flame color={theme.colors.inkOnAccent} size={22} strokeWidth={2.2} />
              </View>
              <Text style={[styles.emptyTitle, { color: theme.colors.inkPrimary }]}>
                Build daily momentum
              </Text>
              <Text
                style={[styles.emptySubtitle, { color: theme.colors.inkSecondary }]}
              >
                Create your first habit to track streaks, freeze days, and visual activity heatmaps.
              </Text>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Create first habit"
                activeOpacity={0.85}
                onPress={() => setEditorVisible(true)}
                style={[styles.emptyCta, { backgroundColor: theme.colors.accent }]}
              >
                <Plus color={theme.colors.inkOnAccent} size={18} strokeWidth={2.4} />
                <Text
                  style={[styles.emptyCtaText, { color: theme.colors.inkOnAccent }]}
                >
                  Create First Habit
                </Text>
              </TouchableOpacity>
            </SurfaceCard>
          ) : (
            <View style={styles.cardsStack}>
              {active.map(({ habit, schedule, icon, summary, logs }) => {
                const miniCells = buildHabitHeatmapGrid({
                  schedule,
                  logs,
                  referenceDateKey: todayKey,
                  weeks: 6,
                  weekStartDay,
                });
                const ratePct = Math.round(summary.completionRate30d * 100);
                const canFreeze =
                  !summary.completedToday &&
                  !summary.frozenToday &&
                  summary.isDueToday;

                return (
                  <SurfaceCard key={habit.id} style={styles.habitCard} tone="cream">
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel={`Open details for ${habit.name}`}
                      activeOpacity={0.85}
                      onPress={() =>
                        router.push({
                          pathname: '/habit/[id]',
                          params: { id: habit.id },
                        })
                      }
                      style={styles.cardTopTouch}
                    >
                      <View style={styles.habitHeader}>
                        <View
                          style={[
                            styles.habitIconCircle,
                            { backgroundColor: habit.color },
                          ]}
                        >
                          <HabitIcon
                            color={theme.colors.inkOnAccent}
                            name={icon}
                            size={20}
                          />
                        </View>
                        <View style={styles.habitTitleBlock}>
                          <Text
                            numberOfLines={1}
                            style={[
                              styles.habitName,
                              { color: theme.colors.inkPrimary },
                            ]}
                          >
                            {habit.name}
                          </Text>
                          <Text
                            style={[
                              styles.habitSchedule,
                              { color: theme.colors.inkSecondary },
                            ]}
                          >
                            {formatHabitScheduleLabel(schedule)}
                          </Text>
                        </View>
                      </View>

                      <View style={styles.badgesRow}>
                        <View
                          style={[
                            styles.statChip,
                            { backgroundColor: theme.colors.sandPill },
                          ]}
                        >
                          <Flame
                            color={theme.colors.accent}
                            size={13}
                            strokeWidth={2.2}
                          />
                          <Text
                            style={[
                              styles.statChipText,
                              { color: theme.colors.inkPrimary },
                            ]}
                          >
                            {summary.currentStreak}d streak
                          </Text>
                        </View>

                        <View
                          style={[
                            styles.statChip,
                            { backgroundColor: theme.colors.sandPill },
                          ]}
                        >
                          <Award
                            color={theme.colors.inkSecondary}
                            size={13}
                            strokeWidth={2}
                          />
                          <Text
                            style={[
                              styles.statChipText,
                              { color: theme.colors.inkPrimary },
                            ]}
                          >
                            Best {summary.bestStreak}d
                          </Text>
                        </View>

                        <View
                          style={[
                            styles.statChip,
                            { backgroundColor: theme.colors.sandPill },
                          ]}
                        >
                          <TrendingUp
                            color={theme.colors.inkSecondary}
                            size={13}
                            strokeWidth={2}
                          />
                          <Text
                            style={[
                              styles.statChipText,
                              { color: theme.colors.inkPrimary },
                            ]}
                          >
                            {ratePct}% 30d
                          </Text>
                        </View>
                      </View>

                      <HabitHeatmapSvg
                        cells={miniCells}
                        compact
                        habitColor={habit.color}
                        weekStartDay={weekStartDay}
                        weeks={6}
                      />
                    </TouchableOpacity>

                    <View style={styles.actionsRow}>
                      <TouchableOpacity
                        accessibilityRole="button"
                        accessibilityLabel={
                          summary.completedToday
                            ? `Undo check-in for ${habit.name}`
                            : `Check in ${habit.name} today`
                        }
                        activeOpacity={0.85}
                        onPress={() => handleToggleToday(habit.id)}
                        style={[
                          styles.checkInBtn,
                          {
                            backgroundColor: summary.completedToday
                              ? habit.color
                              : summary.frozenToday
                                ? '#5A7D8C'
                                : theme.colors.accent,
                          },
                        ]}
                      >
                        {summary.frozenToday ? (
                          <Snowflake
                            color={theme.colors.inkOnDark}
                            size={17}
                            strokeWidth={2.2}
                          />
                        ) : (
                          <Check
                            color={theme.colors.inkOnAccent}
                            size={17}
                            strokeWidth={2.6}
                          />
                        )}
                        <Text
                          style={[
                            styles.checkInBtnText,
                            {
                              color: summary.frozenToday
                                ? theme.colors.inkOnDark
                                : theme.colors.inkOnAccent,
                            },
                          ]}
                        >
                          {summary.completedToday
                            ? 'Done today'
                            : summary.frozenToday
                              ? 'Frozen today'
                              : 'Check in'}
                        </Text>
                      </TouchableOpacity>

                      {canFreeze ? (
                        <TouchableOpacity
                          accessibilityRole="button"
                          accessibilityLabel={`Freeze today for ${habit.name}`}
                          activeOpacity={0.85}
                          onPress={() => handleFreezeToday(habit.id)}
                          style={[
                            styles.freezeBtn,
                            { backgroundColor: theme.colors.sandPill },
                          ]}
                        >
                          <Snowflake
                            color={theme.colors.inkPrimary}
                            size={16}
                            strokeWidth={2}
                          />
                          <Text
                            style={[
                              styles.freezeBtnText,
                              { color: theme.colors.inkPrimary },
                            ]}
                          >
                            Freeze
                          </Text>
                        </TouchableOpacity>
                      ) : null}
                    </View>
                  </SurfaceCard>
                );
              })}
            </View>
          )}

          {archived.length > 0 ? (
            <View style={styles.archivedSection}>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={
                  showArchived
                    ? 'Hide archived habits'
                    : `Show ${archived.length} archived habits`
                }
                activeOpacity={0.85}
                onPress={() => setShowArchived((prev) => !prev)}
                style={styles.archivedHeader}
              >
                <Text
                  style={[
                    styles.archivedTitle,
                    { color: theme.colors.inkOnDarkMuted },
                  ]}
                >
                  Archived Habits ({archived.length})
                </Text>
                {showArchived ? (
                  <ChevronUp color={theme.colors.inkOnDarkMuted} size={18} />
                ) : (
                  <ChevronDown color={theme.colors.inkOnDarkMuted} size={18} />
                )}
              </TouchableOpacity>

              {showArchived ? (
                <View style={styles.archivedStack}>
                  {archived.map(({ habit, schedule, icon }) => (
                    <SurfaceCard
                      key={habit.id}
                      style={styles.archivedCard}
                      tone="deep"
                    >
                      <View style={styles.archivedRow}>
                        <View style={styles.archivedLeft}>
                          <View
                            style={[
                              styles.archivedIconCircle,
                              { backgroundColor: habit.color },
                            ]}
                          >
                            <HabitIcon
                              color={theme.colors.inkOnAccent}
                              name={icon}
                              size={16}
                            />
                          </View>
                          <View style={styles.archivedMeta}>
                            <Text
                              numberOfLines={1}
                              style={[
                                styles.archivedName,
                                { color: theme.colors.inkOnDark },
                              ]}
                            >
                              {habit.name}
                            </Text>
                            <Text
                              style={[
                                styles.archivedSub,
                                { color: theme.colors.inkOnDarkMuted },
                              ]}
                            >
                              {formatHabitScheduleLabel(schedule)}
                            </Text>
                          </View>
                        </View>

                        <TouchableOpacity
                          accessibilityRole="button"
                          accessibilityLabel={`Restore ${habit.name}`}
                          activeOpacity={0.85}
                          onPress={() => handleRestoreArchived(habit.id)}
                          style={[
                            styles.restoreBtn,
                            { backgroundColor: theme.colors.cardCream },
                          ]}
                        >
                          <RotateCcw
                            color={theme.colors.inkPrimary}
                            size={14}
                            strokeWidth={2.2}
                          />
                          <Text
                            style={[
                              styles.restoreText,
                              { color: theme.colors.inkPrimary },
                            ]}
                          >
                            Restore
                          </Text>
                        </TouchableOpacity>
                      </View>
                    </SurfaceCard>
                  ))}
                </View>
              ) : null}
            </View>
          ) : null}
        </ScrollView>

        <HabitEditorModal
          onClose={() => setEditorVisible(false)}
          onSave={handleCreateHabit}
          visible={editorVisible}
        />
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
    gap: themeTokens.spacing.lg,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  headerText: {
    flex: 1,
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
  newBtn: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: themeTokens.radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  newBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  summaryRow: {
    flexDirection: 'row',
    gap: 12,
  },
  summaryTile: {
    flex: 1,
    padding: 16,
    gap: 4,
  },
  tileEyebrow: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  tileMetric: {
    fontFamily: themeTokens.fonts.display,
    fontSize: 28,
    fontWeight: '700',
  },
  tileCaption: {
    fontSize: 12,
    fontWeight: '500',
  },
  emptyCard: {
    alignItems: 'center',
    paddingVertical: 30,
    gap: 10,
  },
  emptyIconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    fontFamily: themeTokens.fonts.display,
    fontSize: 20,
    fontWeight: '700',
  },
  emptySubtitle: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  emptyCta: {
    marginTop: 6,
    minHeight: themeTokens.touchTargetMin,
    paddingHorizontal: 20,
    borderRadius: themeTokens.radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  emptyCtaText: {
    fontSize: 15,
    fontWeight: '700',
  },
  cardsStack: {
    gap: 14,
  },
  habitCard: {
    padding: 18,
    gap: 14,
  },
  cardTopTouch: {
    gap: 12,
  },
  habitHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  habitIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  habitTitleBlock: {
    flex: 1,
    gap: 2,
  },
  habitName: {
    fontFamily: themeTokens.fonts.display,
    fontSize: 18,
    fontWeight: '700',
  },
  habitSchedule: {
    fontSize: 12,
    fontWeight: '600',
  },
  badgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  statChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: themeTokens.radius.pill,
  },
  statChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  checkInBtn: {
    flex: 1,
    minHeight: themeTokens.touchTargetMin,
    borderRadius: themeTokens.radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  checkInBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  freezeBtn: {
    minHeight: themeTokens.touchTargetMin,
    paddingHorizontal: 16,
    borderRadius: themeTokens.radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  freezeBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  archivedSection: {
    gap: 10,
  },
  archivedHeader: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  archivedTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  archivedStack: {
    gap: 10,
  },
  archivedCard: {
    padding: 14,
  },
  archivedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  archivedLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  archivedIconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  archivedMeta: {
    flex: 1,
  },
  archivedName: {
    fontSize: 15,
    fontWeight: '700',
  },
  archivedSub: {
    fontSize: 12,
    fontWeight: '500',
  },
  restoreBtn: {
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: themeTokens.radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  restoreText: {
    fontSize: 12,
    fontWeight: '700',
  },
});
