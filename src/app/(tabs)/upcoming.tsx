import { useFocusEffect } from '@react-navigation/native';
import { router } from 'expo-router';
import { CalendarRange, Plus } from 'lucide-react-native';
import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, SectionList, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { TaskCard } from '@/components/tasks/TaskCard';
import { GlassCard } from '@/components/ui/GlassCard';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { UndoSnackbar } from '@/components/ui/UndoSnackbar';
import type { TaskRecord } from '@/db/types';
import { useTaskViews } from '@/hooks/use-tasks';
import { taskRepo } from '@/repositories';
import { type UpcomingWindowDays, useUiStore } from '@/stores/ui-store';
import { themeTokens } from '@/theme/tokens';
import { groupUpcomingTasks } from '@/utils/task-grouping';

const WINDOWS: UpcomingWindowDays[] = [7, 30];

export default function UpcomingScreen() {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const insets = useSafeAreaInsets();
  const upcomingDays = useUiStore((s) => s.upcomingDays);
  const setUpcomingDays = useUiStore((s) => s.setUpcomingDays);
  const showUndoDelete = useUiStore((s) => s.showUndoDelete);

  useFocusEffect(
    useCallback(() => {
      setNowMs(Date.now());
    }, [])
  );

  const { upcoming } = useTaskViews(nowMs, upcomingDays);

  const sections = useMemo(
    () => groupUpcomingTasks(upcoming, nowMs),
    [upcoming, nowMs]
  );

  const handleOpenTask = (task: TaskRecord) => {
    router.push({ pathname: '/task/[id]', params: { id: task.id } });
  };

  const handleToggleDone = (task: TaskRecord) => {
    taskRepo.toggleDone(task.id);
    setNowMs(Date.now());
  };

  const handleDelete = (task: TaskRecord) => {
    taskRepo.softDelete(task.id);
    showUndoDelete(task.id, task.title);
    setNowMs(Date.now());
  };

  const fabBottom = Math.max(insets.bottom, 12) + 86;

  return (
    <ScreenBackground>
      <SafeAreaView edges={['top']} style={styles.safe}>
        <SectionList
          sections={sections}
          keyExtractor={(item) => item.id}
          stickySectionHeadersEnabled={false}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.listContent}
          ListHeaderComponent={
            <View style={styles.headerBlock}>
              <View>
                <Text style={styles.title}>Upcoming</Text>
                <Text style={styles.subtitle}>
                  {upcoming.length} scheduled in the next {upcomingDays} days
                </Text>
              </View>

              <View style={styles.windowRow}>
                {WINDOWS.map((days) => {
                  const active = upcomingDays === days;
                  return (
                    <Pressable
                      key={days}
                      accessibilityRole="tab"
                      accessibilityLabel={`Show next ${days} days`}
                      accessibilityState={{ selected: active }}
                      onPress={() => setUpcomingDays(days)}
                      style={[styles.windowPill, active && styles.windowPillActive]}
                    >
                      <Text style={[styles.windowText, active && styles.windowTextActive]}>
                        Next {days} days
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          }
          renderSectionHeader={({ section }) => (
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionHeaderText}>{section.title}</Text>
              <Text style={styles.sectionCount}>{section.data.length}</Text>
            </View>
          )}
          renderItem={({ item }) => (
            <TaskCard
              task={item}
              referenceMs={nowMs}
              onPress={handleOpenTask}
              onToggleDone={handleToggleDone}
              onDelete={handleDelete}
            />
          )}
          ListEmptyComponent={
            <GlassCard style={styles.emptyCard}>
              <View style={styles.emptyIconCircle}>
                <CalendarRange size={22} color={themeTokens.colors.accentPrimary} strokeWidth={1.8} />
              </View>
              <Text style={styles.emptyTitle}>Nothing scheduled ahead</Text>
              <Text style={styles.emptySubtitle}>
                Tasks with a future due date appear here grouped by calendar day.
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Schedule a new task"
                onPress={() => router.push('/task/new')}
                style={({ pressed }) => [styles.emptyCta, pressed && styles.pressed]}
              >
                <Plus size={18} color={themeTokens.colors.textOnDark} strokeWidth={2.2} />
                <Text style={styles.emptyCtaText}>Schedule Task</Text>
              </Pressable>
            </GlassCard>
          }
        />

        <UndoSnackbar />

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Schedule new task"
          onPress={() => router.push('/task/new')}
          style={({ pressed }) => [
            styles.fab,
            { bottom: fabBottom },
            pressed && styles.pressed,
          ]}
        >
          <Plus size={24} color={themeTokens.colors.textOnDark} strokeWidth={2.4} />
        </Pressable>
      </SafeAreaView>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  listContent: {
    paddingHorizontal: themeTokens.spacing.screenHorizontal,
    paddingTop: themeTokens.spacing.lg,
    paddingBottom: 176,
  },
  headerBlock: {
    gap: themeTokens.spacing.lg,
    marginBottom: themeTokens.spacing.lg,
  },
  title: {
    color: themeTokens.colors.textOnDark,
    fontSize: 26,
    fontWeight: '600',
    letterSpacing: -0.4,
  },
  subtitle: {
    marginTop: 4,
    color: themeTokens.colors.textOnDarkMuted,
    fontSize: 14,
    fontWeight: '500',
  },
  windowRow: {
    flexDirection: 'row',
    gap: 8,
  },
  windowPill: {
    minHeight: 42,
    paddingHorizontal: 16,
    borderRadius: themeTokens.radius.pill,
    backgroundColor: themeTokens.colors.surfaceGlassSubtle,
    borderWidth: 1,
    borderColor: themeTokens.colors.glassBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  windowPillActive: {
    backgroundColor: themeTokens.colors.surfacePure,
  },
  windowText: {
    color: themeTokens.colors.textOnDark,
    fontSize: 13,
    fontWeight: '600',
  },
  windowTextActive: {
    color: themeTokens.colors.accentPrimary,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
    marginBottom: 10,
    paddingHorizontal: 4,
  },
  sectionHeaderText: {
    color: themeTokens.colors.textOnDark,
    fontSize: 15,
    fontWeight: '600',
  },
  sectionCount: {
    color: themeTokens.colors.textOnDarkMuted,
    fontSize: 13,
    fontWeight: '600',
  },
  emptyCard: {
    alignItems: 'center',
    paddingVertical: 28,
    gap: 8,
  },
  emptyIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: themeTokens.colors.surfacePure,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    marginTop: 6,
    color: themeTokens.colors.textPrimary,
    fontSize: 16,
    fontWeight: '600',
  },
  emptySubtitle: {
    color: themeTokens.colors.textSecondary,
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  emptyCta: {
    marginTop: 10,
    minHeight: themeTokens.touchTargetMin,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: themeTokens.colors.accentPrimary,
    borderRadius: themeTokens.radius.pill,
    paddingHorizontal: 20,
  },
  emptyCtaText: {
    color: themeTokens.colors.textOnDark,
    fontSize: 14,
    fontWeight: '600',
  },
  fab: {
    position: 'absolute',
    right: themeTokens.spacing.screenHorizontal,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: themeTokens.colors.accentPrimary,
    borderWidth: 1,
    borderColor: themeTokens.colors.glassBorder,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#051A18',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.3,
    shadowRadius: 14,
    elevation: 10,
  },
  pressed: {
    opacity: 0.85,
  },
});
