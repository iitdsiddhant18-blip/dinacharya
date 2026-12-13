import { QuickAddBar } from '@/components/tasks/QuickAddBar';
import { TaskActionSheet } from '@/components/tasks/TaskActionSheet';
import { TaskCard } from '@/components/tasks/TaskCard';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import { UndoSnackbar } from '@/components/ui/UndoSnackbar';
import type { TaskRecord } from '@/db/types';
import { useAppTheme } from '@/hooks/use-app-theme';
import { useProjects, useTags, useTaskBadgesMap } from '@/hooks/use-organization';
import { useStatusBarStyle } from '@/hooks/use-status-bar';
import { useTaskViews } from '@/hooks/use-tasks';
import { taskRepo } from '@/repositories';
import { notificationRuntime } from '@/services/notification-runtime';
import { widgetRuntime } from '@/services/widget-runtime';
import { type UpcomingWindowDays, useUiStore } from '@/stores/ui-store';
import { themeTokens } from '@/theme/tokens';
import { groupUpcomingTasks } from '@/utils/task-grouping';
import { router, useFocusEffect } from 'expo-router';
import { CalendarRange, Plus } from 'lucide-react-native';
import { useCallback, useMemo, useState } from 'react';
import {
  Pressable,
  SectionList,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

const WINDOWS: UpcomingWindowDays[] = [7, 30];

export default function UpcomingScreen() {
  const theme = useAppTheme();
  useStatusBarStyle(theme.statusBarPrimary);

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [actionTask, setActionTask] = useState<TaskRecord | null>(null);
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
  const { active: activeProjects } = useProjects();
  const tags = useTags();
  const badgesMap = useTaskBadgesMap();

  const sections = useMemo(
    () => groupUpcomingTasks(upcoming, nowMs),
    [upcoming, nowMs]
  );

  const handleOpenTask = (task: TaskRecord) => {
    router.push({ pathname: '/task/[id]', params: { id: task.id } });
  };

  const handleToggleDone = (task: TaskRecord) => {
    taskRepo.toggleDone(task.id);
    void notificationRuntime.syncTasksAfterBulkChange();
    void widgetRuntime.refreshTodayWidget();
    setNowMs(Date.now());
  };

  const handleTogglePin = (task: TaskRecord) => {
    taskRepo.togglePin(task.id);
    void widgetRuntime.refreshTodayWidget();
    setNowMs(Date.now());
  };

  const handleMoveProject = (task: TaskRecord, projectId: string) => {
    taskRepo.update(task.id, { projectId });
    void widgetRuntime.refreshTodayWidget();
    setNowMs(Date.now());
  };

  const handleDelete = (task: TaskRecord) => {
    void notificationRuntime.cancelTask(task.id);
    taskRepo.softDelete(task.id);
    void widgetRuntime.refreshTodayWidget();
    showUndoDelete(task.id, task.title);
    setNowMs(Date.now());
  };

  const fabBottom = Math.max(insets.bottom, 12) + 86;

  return (
    <ScreenBackground variant="cream">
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
                <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>Upcoming</Text>
                <Text style={[styles.subtitle, { color: theme.colors.inkSecondary }]}>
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
                      style={[
                        styles.windowPill,
                        {
                          backgroundColor: active
                            ? theme.colors.accent
                            : theme.colors.sandPill,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.windowText,
                          {
                            color: active
                              ? theme.colors.inkOnAccent
                              : theme.colors.inkPrimary,
                          },
                        ]}
                      >
                        Next {days} days
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <QuickAddBar
                projects={activeProjects}
                tags={tags}
                referenceMs={nowMs}
                onTaskCreated={() => {
                  void notificationRuntime.syncSummaries();
                  void widgetRuntime.refreshTodayWidget();
                  setNowMs(Date.now());
                }}
              />
            </View>
          }
          renderSectionHeader={({ section }) => (
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionHeaderText}>{section.title}</Text>
              <View style={styles.countPill}>
                <Text style={styles.sectionCount}>{section.data.length}</Text>
              </View>
            </View>
          )}
          renderItem={({ item }) => (
            <TaskCard
              task={item}
              referenceMs={nowMs}
              badges={badgesMap.get(item.id)}
              onPress={handleOpenTask}
              onLongPress={setActionTask}
              onToggleDone={handleToggleDone}
              onDelete={handleDelete}
            />
          )}
          ListEmptyComponent={
            <SurfaceCard style={styles.emptyCard} tone="cream">
              <View style={styles.emptyIconCircle}>
                <CalendarRange color={themeTokens.colors.inkPrimary} size={22} strokeWidth={1.9} />
              </View>
              <Text style={styles.emptyTitle}>Nothing scheduled ahead</Text>
              <Text style={styles.emptySubtitle}>
                Tasks with a future due date appear here grouped by calendar day.
              </Text>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Schedule a new task"
                activeOpacity={0.85}
                onPress={() => router.push('/task/new')}
                style={[styles.emptyCta, { backgroundColor: theme.colors.accent }]}
              >
                <Plus color={theme.colors.inkOnAccent} size={18} strokeWidth={2.4} />
                <Text style={[styles.emptyCtaText, { color: theme.colors.inkOnAccent }]}>
                  Schedule Task
                </Text>
              </TouchableOpacity>
            </SurfaceCard>
          }
        />

        <UndoSnackbar />

        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Schedule new task"
          activeOpacity={0.85}
          onPress={() => router.push('/task/new')}
          style={[styles.fab, { bottom: fabBottom, backgroundColor: theme.colors.accent }]}
        >
          <Plus color={theme.colors.inkOnAccent} size={26} strokeWidth={2.5} />
        </TouchableOpacity>

        <TaskActionSheet
          task={actionTask}
          projects={activeProjects}
          onClose={() => setActionTask(null)}
          onTogglePin={handleTogglePin}
          onToggleDone={handleToggleDone}
          onMoveProject={handleMoveProject}
          onEdit={handleOpenTask}
          onDelete={handleDelete}
        />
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
    paddingBottom: themeTokens.spacing.dockClearance,
  },
  headerBlock: {
    gap: themeTokens.spacing.lg,
    marginBottom: themeTokens.spacing.lg,
  },
  title: {
    fontFamily: themeTokens.fonts.display,
    color: themeTokens.colors.inkPrimary,
    fontSize: 30,
    fontWeight: '700',
    letterSpacing: -0.5,
  },
  subtitle: {
    marginTop: 4,
    color: themeTokens.colors.inkSecondary,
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
    backgroundColor: themeTokens.colors.sandPill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  windowPillActive: {
    backgroundColor: themeTokens.colors.accentOrange,
  },
  windowText: {
    color: themeTokens.colors.inkPrimary,
    fontSize: 13,
    fontWeight: '700',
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
    fontFamily: themeTokens.fonts.display,
    color: themeTokens.colors.inkPrimary,
    fontSize: 17,
    fontWeight: '700',
  },
  countPill: {
    backgroundColor: themeTokens.colors.sandPill,
    borderRadius: themeTokens.radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  sectionCount: {
    color: themeTokens.colors.inkPrimary,
    fontSize: 12,
    fontWeight: '700',
  },
  emptyCard: {
    alignItems: 'center',
    paddingVertical: 28,
    borderWidth: 1,
    borderColor: themeTokens.colors.borderWarm,
    gap: 8,
  },
  emptyIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: themeTokens.colors.sandPill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    marginTop: 6,
    fontFamily: themeTokens.fonts.display,
    color: themeTokens.colors.inkPrimary,
    fontSize: 18,
    fontWeight: '700',
  },
  emptySubtitle: {
    color: themeTokens.colors.inkSecondary,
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
    backgroundColor: themeTokens.colors.accentOrange,
    borderRadius: themeTokens.radius.pill,
    paddingHorizontal: 22,
  },
  emptyCtaText: {
    color: themeTokens.colors.inkPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  fab: {
    position: 'absolute',
    right: themeTokens.spacing.screenHorizontal,
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: themeTokens.colors.accentOrange,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#121510',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.25,
    shadowRadius: 12,
    elevation: 10,
  },
});
