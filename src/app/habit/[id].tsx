import * as Haptics from 'expo-haptics';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import {
  Archive,
  Check,
  ChevronLeft,
  Pencil,
  RotateCcw,
  Snowflake,
  Trash2,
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
import { useHabitDetail } from '@/hooks/use-habits';
import { useStatusBarStyle } from '@/hooks/use-status-bar';
import { habitRepo } from '@/repositories';
import {
  DEFAULT_HEATMAP_WEEKS,
  formatHabitScheduleLabel,
  toLocalDateKey,
} from '@/services/habit-service';
import { useThemeStore } from '@/stores/theme-store';
import { themeTokens } from '@/theme/tokens';
import { buildRecentDaysStrip } from '@/utils/habit-calendar-ui';

export default function HabitDetailScreen() {
  const theme = useAppTheme();
  useStatusBarStyle(theme.statusBarPrimary);

  const { id } = useLocalSearchParams<{ id: string }>();
  const [todayKey, setTodayKey] = useState(() => toLocalDateKey(Date.now()));
  const [editorVisible, setEditorVisible] = useState(false);

  const weekStartDay = useThemeStore((s) => s.preferences.weekStartDay);
  const { habit, schedule, icon, summary, logs, heatmapCells } = useHabitDetail(
    id,
    todayKey,
    DEFAULT_HEATMAP_WEEKS
  );

  useFocusEffect(
    useCallback(() => {
      setTodayKey(toLocalDateKey(Date.now()));
    }, [])
  );

  const isArchived = habit ? habit.targetPerPeriod === 0 : false;
  const recentStrip = buildRecentDaysStrip(todayKey, 7);
  const logStatusMap = new Map(logs.map((entry) => [entry.dateKey, entry.status]));

  const handleToggleDay = (dateKey: string) => {
    if (!habit) return;
    try {
      const res = habitRepo.toggleCheckIn(habit.id, dateKey);
      if (res.completed) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
          () => {}
        );
      } else {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      }
    } catch (err) {
      Alert.alert(
        'Unable to update check-in',
        err instanceof Error ? err.message : 'Check-in failed'
      );
    }
  };

  const handleFreezeDay = (dateKey: string) => {
    if (!habit) return;
    try {
      habitRepo.logFreezeDay(habit.id, dateKey);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    } catch (err) {
      Alert.alert(
        'Cannot freeze day',
        err instanceof Error ? err.message : 'Weekly freeze quota reached'
      );
    }
  };

  const handleSaveEdit = (values: HabitEditorSaveValues) => {
    if (!habit) return;
    try {
      habitRepo.update(habit.id, {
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
        'Cannot update habit',
        err instanceof Error ? err.message : 'Invalid habit details'
      );
    }
  };

  const handleToggleArchive = () => {
    if (!habit) return;
    if (isArchived) {
      habitRepo.unarchive(habit.id);
    } else {
      habitRepo.archive(habit.id);
    }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  };

  const handleDelete = () => {
    if (!habit) return;
    Alert.alert(
      'Delete habit?',
      `This moves "${habit.name}" and its streak logs to Trash.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            habitRepo.softDelete(habit.id);
            Haptics.notificationAsync(
              Haptics.NotificationFeedbackType.Warning
            ).catch(() => {});
            router.back();
          },
        },
      ]
    );
  };

  return (
    <ScreenBackground variant="cream">
      <SafeAreaView edges={['top']} style={styles.safe}>
        <View style={styles.topBar}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Go back"
            activeOpacity={0.8}
            onPress={() => router.back()}
            style={[styles.backBtn, { borderColor: theme.colors.inkPrimary }]}
          >
            <ChevronLeft color={theme.colors.inkPrimary} size={22} strokeWidth={2} />
          </TouchableOpacity>

          {habit ? (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Edit habit"
              activeOpacity={0.85}
              onPress={() => setEditorVisible(true)}
              style={[styles.editBtn, { backgroundColor: theme.colors.sandPill }]}
            >
              <Pencil color={theme.colors.inkPrimary} size={15} strokeWidth={2} />
              <Text style={[styles.editBtnText, { color: theme.colors.inkPrimary }]}>
                Edit
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>

        {!habit || !schedule || !summary ? (
          <View style={styles.missingWrap}>
            <SurfaceCard style={styles.missingCard} tone="cream">
              <Text style={[styles.missingTitle, { color: theme.colors.inkPrimary }]}>
                Habit not found
              </Text>
              <Text
                style={[styles.missingSub, { color: theme.colors.inkSecondary }]}
              >
                This habit may have been deleted.
              </Text>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Return to habits"
                activeOpacity={0.85}
                onPress={() => router.back()}
                style={[styles.returnBtn, { backgroundColor: theme.colors.accent }]}
              >
                <Text
                  style={[styles.returnBtnText, { color: theme.colors.inkOnAccent }]}
                >
                  Return
                </Text>
              </TouchableOpacity>
            </SurfaceCard>
          </View>
        ) : (
          <ScrollView
            contentContainerStyle={styles.content}
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.heroRow}>
              <View style={[styles.heroIcon, { backgroundColor: habit.color }]}>
                <HabitIcon color={theme.colors.inkOnAccent} name={icon} size={24} />
              </View>
              <View style={styles.heroTextWrap}>
                <Text style={[styles.heroTitle, { color: theme.colors.inkPrimary }]}>
                  {habit.name}
                </Text>
                <Text style={[styles.heroSub, { color: theme.colors.inkSecondary }]}>
                  {formatHabitScheduleLabel(schedule)}
                  {isArchived ? ' · Archived' : ''}
                </Text>
              </View>
            </View>

            <View style={styles.statsRow}>
              <SurfaceCard style={styles.statTile} tone="mint">
                <Text style={[styles.statLabel, { color: theme.colors.inkPrimary }]}>
                  Current
                </Text>
                <Text style={[styles.statValue, { color: theme.colors.inkPrimary }]}>
                  {summary.currentStreak}d
                </Text>
              </SurfaceCard>

              <SurfaceCard style={styles.statTile} tone="cream">
                <Text
                  style={[styles.statLabel, { color: theme.colors.inkSecondary }]}
                >
                  Best
                </Text>
                <Text style={[styles.statValue, { color: theme.colors.inkPrimary }]}>
                  {summary.bestStreak}d
                </Text>
              </SurfaceCard>

              <SurfaceCard style={styles.statTile} tone="cream">
                <Text
                  style={[styles.statLabel, { color: theme.colors.inkSecondary }]}
                >
                  30d Rate
                </Text>
                <Text style={[styles.statValue, { color: theme.colors.inkPrimary }]}>
                  {Math.round(summary.completionRate30d * 100)}%
                </Text>
              </SurfaceCard>
            </View>

            <SurfaceCard style={styles.stripCard} tone="cream">
              <View style={styles.stripHeader}>
                <Text style={[styles.cardTitle, { color: theme.colors.inkPrimary }]}>
                  Last 7 Days
                </Text>
                <Text
                  style={[styles.stripHint, { color: theme.colors.inkSecondary }]}
                >
                  Tap to log · Long press to freeze
                </Text>
              </View>

              <View style={styles.stripRow}>
                {recentStrip.map((day) => {
                  const status = logStatusMap.get(day.dateKey);
                  const isDone = status === 'done';
                  const isFrozen = status === 'freeze';
                  const tileBg = isDone
                    ? habit.color
                    : isFrozen
                      ? '#5A7D8C'
                      : theme.colors.sandPill;
                  const iconInk = isDone
                    ? theme.colors.inkOnAccent
                    : isFrozen
                      ? theme.colors.inkOnDark
                      : theme.colors.inkSecondary;

                  return (
                    <TouchableOpacity
                      key={day.dateKey}
                      accessibilityRole="button"
                      accessibilityLabel={`${day.dayShort} ${day.dayNum}, ${status ?? 'unlogged'}`}
                      activeOpacity={0.82}
                      onLongPress={() => handleFreezeDay(day.dateKey)}
                      onPress={() => handleToggleDay(day.dateKey)}
                      style={[
                        styles.dayPill,
                        { backgroundColor: tileBg },
                        day.isToday
                          ? {
                              borderWidth: 2,
                              borderColor: theme.colors.inkPrimary,
                            }
                          : null,
                      ]}
                    >
                      <Text
                        style={[
                          styles.dayShort,
                          {
                            color: isDone
                              ? theme.colors.inkOnAccent
                              : isFrozen
                                ? theme.colors.inkOnDark
                                : theme.colors.inkSecondary,
                          },
                        ]}
                      >
                        {day.dayShort}
                      </Text>
                      <Text
                        style={[
                          styles.dayNum,
                          {
                            color: isDone
                              ? theme.colors.inkOnAccent
                              : isFrozen
                                ? theme.colors.inkOnDark
                                : theme.colors.inkPrimary,
                          },
                        ]}
                      >
                        {day.dayNum}
                      </Text>
                      {isDone ? (
                        <Check color={iconInk} size={13} strokeWidth={2.8} />
                      ) : isFrozen ? (
                        <Snowflake color={iconInk} size={13} strokeWidth={2.2} />
                      ) : (
                        <View style={styles.emptyDot} />
                      )}
                    </TouchableOpacity>
                  );
                })}
              </View>
            </SurfaceCard>

            <SurfaceCard style={styles.heatmapCard} tone="cream">
              <View style={styles.stripHeader}>
                <Text style={[styles.cardTitle, { color: theme.colors.inkPrimary }]}>
                  12-Week Activity
                </Text>
                <Text
                  style={[styles.stripHint, { color: theme.colors.inkSecondary }]}
                >
                  {summary.totalCompletions} total check-ins
                </Text>
              </View>

              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <HabitHeatmapSvg
                  cells={heatmapCells}
                  habitColor={habit.color}
                  weekStartDay={weekStartDay}
                  weeks={DEFAULT_HEATMAP_WEEKS}
                />
              </ScrollView>
            </SurfaceCard>

            <View style={styles.footerActions}>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={isArchived ? 'Restore habit' : 'Archive habit'}
                activeOpacity={0.85}
                onPress={handleToggleArchive}
                style={[
                  styles.secondaryActionBtn,
                  {
                    backgroundColor: theme.colors.sandPill,
                  },
                ]}
              >
                {isArchived ? (
                  <RotateCcw
                    color={theme.colors.inkPrimary}
                    size={17}
                    strokeWidth={2}
                  />
                ) : (
                  <Archive
                    color={theme.colors.inkPrimary}
                    size={17}
                    strokeWidth={2}
                  />
                )}
                <Text
                  style={[
                    styles.secondaryActionText,
                    { color: theme.colors.inkPrimary },
                  ]}
                >
                  {isArchived ? 'Restore Habit' : 'Archive Habit'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Delete habit"
                activeOpacity={0.85}
                onPress={handleDelete}
                style={[
                  styles.deleteBtn,
                  {
                    backgroundColor: theme.colors.cardCream,
                    borderColor: theme.colors.danger,
                  },
                ]}
              >
                <Trash2 color={theme.colors.danger} size={17} strokeWidth={2} />
                <Text style={[styles.deleteText, { color: theme.colors.danger }]}>
                  Delete Habit
                </Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        )}

        {habit && schedule ? (
          <HabitEditorModal
            editingHabit={{
              id: habit.id,
              name: habit.name,
              color: habit.color,
              icon,
              schedule,
            }}
            onClose={() => setEditorVisible(false)}
            onSave={handleSaveEdit}
            visible={editorVisible}
          />
        ) : null}
      </SafeAreaView>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: themeTokens.spacing.screenHorizontal,
    paddingVertical: themeTokens.spacing.md,
  },
  backBtn: {
    width: themeTokens.touchTargetMin,
    height: themeTokens.touchTargetMin,
    borderRadius: themeTokens.radius.pill,
    borderWidth: 1.2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editBtn: {
    minHeight: 42,
    paddingHorizontal: 14,
    borderRadius: themeTokens.radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  editBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  missingWrap: {
    paddingHorizontal: themeTokens.spacing.screenHorizontal,
    paddingTop: 40,
  },
  missingCard: {
    alignItems: 'center',
    gap: 10,
    paddingVertical: 28,
  },
  missingTitle: {
    fontFamily: themeTokens.fonts.display,
    fontSize: 20,
    fontWeight: '700',
  },
  missingSub: {
    fontSize: 14,
  },
  returnBtn: {
    marginTop: 8,
    minHeight: themeTokens.touchTargetMin,
    paddingHorizontal: 22,
    borderRadius: themeTokens.radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  returnBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  content: {
    paddingHorizontal: themeTokens.spacing.screenHorizontal,
    paddingBottom: 44,
    gap: 16,
  },
  heroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  heroIcon: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTextWrap: {
    flex: 1,
    gap: 3,
  },
  heroTitle: {
    fontFamily: themeTokens.fonts.display,
    fontSize: 26,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  heroSub: {
    fontSize: 13,
    fontWeight: '600',
  },
  statsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  statTile: {
    flex: 1,
    padding: 14,
    gap: 4,
  },
  statLabel: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  statValue: {
    fontFamily: themeTokens.fonts.display,
    fontSize: 24,
    fontWeight: '700',
  },
  stripCard: {
    padding: 16,
    gap: 12,
  },
  stripHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  cardTitle: {
    fontFamily: themeTokens.fonts.display,
    fontSize: 17,
    fontWeight: '700',
  },
  stripHint: {
    fontSize: 11,
    fontWeight: '600',
  },
  stripRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 6,
  },
  dayPill: {
    flex: 1,
    minHeight: 62,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    gap: 2,
  },
  dayShort: {
    fontSize: 10,
    fontWeight: '700',
  },
  dayNum: {
    fontSize: 14,
    fontWeight: '700',
  },
  emptyDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    opacity: 0.25,
    backgroundColor: '#1A1E17',
  },
  heatmapCard: {
    padding: 16,
    gap: 14,
  },
  footerActions: {
    gap: 10,
    marginTop: 4,
  },
  secondaryActionBtn: {
    minHeight: themeTokens.touchTargetMin,
    borderRadius: themeTokens.radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  secondaryActionText: {
    fontSize: 14,
    fontWeight: '700',
  },
  deleteBtn: {
    minHeight: themeTokens.touchTargetMin,
    borderRadius: themeTokens.radius.pill,
    borderWidth: 1.2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  deleteText: {
    fontSize: 14,
    fontWeight: '700',
  },
});
