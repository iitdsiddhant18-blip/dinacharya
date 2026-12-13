import { format } from 'date-fns';
import { router, useFocusEffect } from 'expo-router';
import { ChevronLeft, Flame } from 'lucide-react-native';
import React, { useCallback, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BarChartSvg } from '@/components/analytics/BarChartSvg';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import { useAnalyticsDashboard } from '@/hooks/use-analytics';
import { useAppTheme } from '@/hooks/use-app-theme';
import { useStatusBarStyle } from '@/hooks/use-status-bar';
import { parseLocalDateKey } from '@/services/habit-service';
import { themeTokens } from '@/theme/tokens';

export default function AnalyticsScreen() {
  const theme = useAppTheme();
  useStatusBarStyle(theme.statusBarPrimary);

  const [windowDays, setWindowDays] = useState<7 | 30>(7);
  const [referenceMs, setReferenceMs] = useState(() => Date.now());

  useFocusEffect(
    useCallback(() => {
      setReferenceMs(Date.now());
    }, [])
  );

  const summary = useAnalyticsDashboard(windowDays, referenceMs);

  const taskChartData = summary.dailySeries.map((day) => ({
    label: day.label,
    value: day.tasksCompleted,
  }));

  const focusChartData = summary.dailySeries.map((day) => ({
    label: day.label,
    value: day.focusMinutes,
  }));

  const maxProjectTotal = Math.max(
    1,
    ...summary.projectBreakdown.map(
      (row) => row.completedInWindow + row.openCount
    )
  );

  const peakLabel = summary.peakDay
    ? `Peak: ${format(parseLocalDateKey(summary.peakDay.dateKey), 'MMM d')} (${summary.peakDay.tasksCompleted} tasks · ${summary.peakDay.focusMinutes}m)`
    : undefined;

  const habitPct = Math.round(summary.habitCompletionRateInWindow * 100);

  return (
    <ScreenBackground variant="cream">
      <SafeAreaView edges={['top']} style={styles.safe}>
        <View style={styles.header}>
          <TouchableOpacity
            accessibilityLabel="Go back"
            accessibilityRole="button"
            activeOpacity={0.8}
            onPress={() => router.back()}
            style={[styles.backBtn, { borderColor: theme.colors.inkPrimary }]}
          >
            <ChevronLeft
              color={theme.colors.inkPrimary}
              size={22}
              strokeWidth={2}
            />
          </TouchableOpacity>
          <View style={styles.headerText}>
            <Text
              style={[
                styles.headerTitle,
                {
                  color: theme.colors.inkPrimary,
                  fontFamily: theme.fonts.display,
                },
              ]}
            >
              Analytics
            </Text>
            <Text
              style={[
                styles.headerSubtitle,
                { color: theme.colors.inkSecondary },
              ]}
            >
              {summary.openTopLevelTasks} open · {summary.overdueOpenTasks} overdue
            </Text>
          </View>
        </View>

        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.segmentRow}>
            {([7, 30] as const).map((days) => {
              const active = windowDays === days;
              return (
                <Pressable
                  key={days}
                  accessibilityLabel={`${days} Days window`}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  onPress={() => setWindowDays(days)}
                  style={[
                    styles.segmentPill,
                    {
                      backgroundColor: active
                        ? theme.colors.olivePillDark
                        : theme.colors.sandPill,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.segmentText,
                      {
                        color: active
                          ? theme.colors.inkOnDark
                          : theme.colors.inkPrimary,
                      },
                    ]}
                  >
                    {days} Days
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.kpiGrid}>
            <SurfaceCard
              style={[styles.kpiCard, { borderColor: theme.colors.borderWarm }]}
              tone="cream"
            >
              <Text
                style={[styles.kpiLabel, { color: theme.colors.inkSecondary }]}
              >
                Tasks Done
              </Text>
              <Text
                style={[
                  styles.kpiValue,
                  {
                    color: theme.colors.inkPrimary,
                    fontFamily: theme.fonts.display,
                  },
                ]}
              >
                {summary.totalTasksCompletedInWindow}
              </Text>
              <Text
                style={[styles.kpiSub, { color: theme.colors.inkSecondary }]}
              >
                Last {windowDays} days
              </Text>
            </SurfaceCard>

            <SurfaceCard
              style={[styles.kpiCard, { borderColor: theme.colors.borderWarm }]}
              tone="cream"
            >
              <Text
                style={[styles.kpiLabel, { color: theme.colors.inkSecondary }]}
              >
                Focus Min
              </Text>
              <Text
                style={[
                  styles.kpiValue,
                  {
                    color: theme.colors.inkPrimary,
                    fontFamily: theme.fonts.display,
                  },
                ]}
              >
                {summary.totalFocusMinutesInWindow}m
              </Text>
              <Text
                style={[styles.kpiSub, { color: theme.colors.inkSecondary }]}
              >
                {summary.focusSessionsInWindow}{' '}
                {summary.focusSessionsInWindow === 1 ? 'session' : 'sessions'}
              </Text>
            </SurfaceCard>

            <SurfaceCard
              style={[styles.kpiCard, { borderColor: theme.colors.borderWarm }]}
              tone="cream"
            >
              <Text
                style={[styles.kpiLabel, { color: theme.colors.inkSecondary }]}
              >
                Daily Avg
              </Text>
              <Text
                style={[
                  styles.kpiValue,
                  {
                    color: theme.colors.inkPrimary,
                    fontFamily: theme.fonts.display,
                  },
                ]}
              >
                {summary.avgTasksCompletedPerDay}
              </Text>
              <Text
                style={[styles.kpiSub, { color: theme.colors.inkSecondary }]}
              >
                tasks / day
              </Text>
            </SurfaceCard>

            <SurfaceCard
              style={[styles.kpiCard, { borderColor: theme.colors.borderWarm }]}
              tone="cream"
            >
              <Text
                style={[styles.kpiLabel, { color: theme.colors.inkSecondary }]}
              >
                Habit Logs
              </Text>
              <Text
                style={[
                  styles.kpiValue,
                  {
                    color: theme.colors.inkPrimary,
                    fontFamily: theme.fonts.display,
                  },
                ]}
              >
                {summary.habitCheckInsInWindow}
              </Text>
              <Text
                style={[styles.kpiSub, { color: theme.colors.inkSecondary }]}
              >
                {summary.activeHabitCount > 0
                  ? `${habitPct}% check-in rate`
                  : 'No active habits'}
              </Text>
            </SurfaceCard>
          </View>

          {peakLabel ? (
            <View
              style={[
                styles.peakBanner,
                {
                  backgroundColor: theme.colors.sandPill,
                },
              ]}
            >
              <Flame color={theme.colors.accent} size={16} strokeWidth={2.2} />
              <Text
                style={[styles.peakText, { color: theme.colors.inkPrimary }]}
              >
                {peakLabel}
              </Text>
            </View>
          ) : null}

          <SurfaceCard
            style={[styles.chartCard, { borderColor: theme.colors.borderWarm }]}
            tone="cream"
          >
            <BarChartSvg
              barColor={theme.colors.accent}
              data={taskChartData}
              subtitle={`${summary.totalTasksCompletedInWindow} total`}
              title="Tasks Completed"
            />
          </SurfaceCard>

          <SurfaceCard
            style={[styles.chartCard, { borderColor: theme.colors.borderWarm }]}
            tone="cream"
          >
            <BarChartSvg
              barColor={theme.colors.success}
              data={focusChartData}
              subtitle={`${summary.totalFocusMinutesInWindow}m total`}
              title="Focus Minutes"
              unitLabel="m"
            />
          </SurfaceCard>

          <SurfaceCard
            style={[
              styles.sectionCard,
              { borderColor: theme.colors.borderWarm },
            ]}
            tone="cream"
          >
            <Text
              style={[styles.sectionTitle, { color: theme.colors.inkPrimary }]}
            >
              Project Breakdown
            </Text>

            {summary.projectBreakdown.length === 0 ? (
              <Text
                style={[styles.emptyText, { color: theme.colors.inkSecondary }]}
              >
                No projects yet.
              </Text>
            ) : (
              <View style={styles.projectList}>
                {summary.projectBreakdown.map((project) => {
                  const total = project.completedInWindow + project.openCount;
                  const fillPct = Math.round((total / maxProjectTotal) * 100);
                  return (
                    <View key={project.projectId} style={styles.projectRow}>
                      <View style={styles.projectLabelRow}>
                        <View style={styles.projectNameWrap}>
                          <View
                            style={[
                              styles.projectDot,
                              { backgroundColor: project.color },
                            ]}
                          />
                          <Text
                            numberOfLines={1}
                            style={[
                              styles.projectName,
                              { color: theme.colors.inkPrimary },
                            ]}
                          >
                            {project.name}
                          </Text>
                        </View>
                        <Text
                          style={[
                            styles.projectCounts,
                            { color: theme.colors.inkSecondary },
                          ]}
                        >
                          {project.completedInWindow} done · {project.openCount} open
                        </Text>
                      </View>

                      <View
                        style={[
                          styles.progressTrack,
                          { backgroundColor: theme.colors.sandPill },
                        ]}
                      >
                        <View
                          style={[
                            styles.progressFill,
                            {
                              backgroundColor: project.color,
                              width: total > 0 ? `${Math.max(4, fillPct)}%` : '0%',
                            },
                          ]}
                        />
                      </View>
                    </View>
                  );
                })}
              </View>
            )}
          </SurfaceCard>

          <SurfaceCard
            style={[
              styles.sectionCard,
              { borderColor: theme.colors.borderWarm },
            ]}
            tone="cream"
          >
            <Text
              style={[styles.sectionTitle, { color: theme.colors.inkPrimary }]}
            >
              Open Priority Mix
            </Text>
            <View style={styles.priorityGrid}>
              {[
                {
                  key: 'high',
                  label: 'High',
                  count: summary.priorityBreakdown.high,
                  dotColor: theme.colors.danger,
                },
                {
                  key: 'medium',
                  label: 'Medium',
                  count: summary.priorityBreakdown.medium,
                  dotColor: theme.colors.accent,
                },
                {
                  key: 'low',
                  label: 'Low',
                  count: summary.priorityBreakdown.low,
                  dotColor: theme.colors.success,
                },
                {
                  key: 'none',
                  label: 'None',
                  count: summary.priorityBreakdown.none,
                  dotColor: theme.colors.inkSecondary,
                },
              ].map((item) => (
                <View
                  key={item.key}
                  style={[
                    styles.priorityCell,
                    { backgroundColor: theme.colors.sandPill },
                  ]}
                >
                  <View style={styles.priorityTop}>
                    <View
                      style={[
                        styles.priorityDot,
                        { backgroundColor: item.dotColor },
                      ]}
                    />
                    <Text
                      style={[
                        styles.priorityLabel,
                        { color: theme.colors.inkSecondary },
                      ]}
                    >
                      {item.label}
                    </Text>
                  </View>
                  <Text
                    style={[
                      styles.priorityCount,
                      {
                        color: theme.colors.inkPrimary,
                        fontFamily: theme.fonts.display,
                      },
                    ]}
                  >
                    {item.count}
                  </Text>
                </View>
              ))}
            </View>
          </SurfaceCard>
        </ScrollView>
      </SafeAreaView>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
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
  headerText: {
    flex: 1,
  },
  headerTitle: {
    fontSize: 26,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  headerSubtitle: {
    marginTop: 2,
    fontSize: 13,
    fontWeight: '500',
  },
  content: {
    paddingHorizontal: themeTokens.spacing.screenHorizontal,
    paddingBottom: 48,
    gap: 14,
  },
  segmentRow: {
    flexDirection: 'row',
    gap: 10,
  },
  segmentPill: {
    flex: 1,
    minHeight: 44,
    borderRadius: themeTokens.radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentText: {
    fontSize: 14,
    fontWeight: '700',
  },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  kpiCard: {
    width: '48%',
    flexGrow: 1,
    borderWidth: 1,
    padding: 16,
    gap: 4,
  },
  kpiLabel: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  kpiValue: {
    fontSize: 28,
    fontWeight: '700',
  },
  kpiSub: {
    fontSize: 12,
    fontWeight: '500',
  },
  peakBanner: {
    borderRadius: themeTokens.radius.pill,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  peakText: {
    fontSize: 13,
    fontWeight: '600',
  },
  chartCard: {
    borderWidth: 1,
    padding: 16,
  },
  sectionCard: {
    borderWidth: 1,
    padding: 18,
    gap: 12,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  emptyText: {
    fontSize: 13,
  },
  projectList: {
    gap: 12,
  },
  projectRow: {
    gap: 6,
  },
  projectLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  projectNameWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  projectDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  projectName: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
  },
  projectCounts: {
    fontSize: 12,
    fontWeight: '600',
  },
  progressTrack: {
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
  },
  progressFill: {
    height: 8,
    borderRadius: 4,
  },
  priorityGrid: {
    flexDirection: 'row',
    gap: 8,
  },
  priorityCell: {
    flex: 1,
    borderRadius: themeTokens.radius.tile,
    padding: 12,
    gap: 6,
  },
  priorityTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  priorityDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  priorityLabel: {
    fontSize: 11,
    fontWeight: '700',
  },
  priorityCount: {
    fontSize: 22,
    fontWeight: '700',
  },
});
