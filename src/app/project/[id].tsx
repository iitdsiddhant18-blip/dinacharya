import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import {
  ArrowUpDown,
  Check,
  ChevronLeft,
  Inbox,
  Pin,
  Plus,
} from 'lucide-react-native';
import React, { useCallback, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { BulkActionBar } from '@/components/tasks/BulkActionBar';
import { ReorderableTaskList } from '@/components/tasks/ReorderableTaskList';
import { TaskActionSheet } from '@/components/tasks/TaskActionSheet';
import { TaskCard } from '@/components/tasks/TaskCard';
import { ProjectIcon } from '@/components/ui/ProjectIcon';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import { UndoSnackbar } from '@/components/ui/UndoSnackbar';
import type { TaskRecord } from '@/db/types';
import { useAppTheme } from '@/hooks/use-app-theme';
import {
  useProjectById,
  useProjects,
  useProjectTasks,
  useTags,
  useTaskBadgesMap,
} from '@/hooks/use-organization';
import { useStatusBarStyle } from '@/hooks/use-status-bar';
import { taskRepo } from '@/repositories';
import { notificationRuntime } from '@/services/notification-runtime';
import { widgetRuntime } from '@/services/widget-runtime';
import { useUiStore } from '@/stores/ui-store';
import { themeTokens } from '@/theme/tokens';

export default function ProjectDetailScreen() {
  const theme = useAppTheme();
  useStatusBarStyle(theme.statusBarPrimary);

  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [reorderMode, setReorderMode] = useState(false);
  const [actionTask, setActionTask] = useState<TaskRecord | null>(null);

  const showUndoDelete = useUiStore((s) => s.showUndoDelete);
  const selectionMode = useUiStore((s) => s.selectionMode);
  const selectedTaskIds = useUiStore((s) => s.selectedTaskIds);
  const enterSelectionMode = useUiStore((s) => s.enterSelectionMode);
  const toggleTaskSelection = useUiStore((s) => s.toggleTaskSelection);
  const clearSelection = useUiStore((s) => s.clearSelection);

  const project = useProjectById(id);
  const { active: activeProjects } = useProjects();
  const tags = useTags();
  const { pinned, unpinned, completed } = useProjectTasks(id);
  const badgesMap = useTaskBadgesMap();

  useFocusEffect(
    useCallback(() => {
      setNowMs(Date.now());
      return () => {
        clearSelection();
      };
    }, [clearSelection])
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

  const handleMoveProject = (task: TaskRecord, targetProjectId: string) => {
    taskRepo.update(task.id, { projectId: targetProjectId });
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

  const handleReorder = (orderedIds: string[], fromIndex: number, toIndex: number) => {
    taskRepo.reorderInList(orderedIds, fromIndex, toIndex);
    void widgetRuntime.refreshTodayWidget();
    setNowMs(Date.now());
  };

  const fabBottom = Math.max(insets.bottom, 16) + 12;
  const totalOpen = pinned.length + unpinned.length;

  return (
    <ScreenBackground variant="cream">
      <SafeAreaView edges={['top']} style={styles.safe}>
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Go back"
              activeOpacity={0.8}
              onPress={() => router.back()}
              style={[
                styles.backBtn,
                {
                  borderColor: theme.colors.inkPrimary,
                  backgroundColor: theme.colors.cardCream,
                },
              ]}
            >
              <ChevronLeft color={theme.colors.inkPrimary} size={22} strokeWidth={2} />
            </TouchableOpacity>
            {project ? (
              <View style={styles.titleGroup}>
                <View style={[styles.projDot, { backgroundColor: project.color }]}>
                  <ProjectIcon color={themeTokens.colors.inkOnDark} name={project.icon} size={15} />
                </View>
                <View style={styles.titleTextWrap}>
                  <Text
                    numberOfLines={1}
                    style={[styles.headerTitle, { color: theme.colors.inkPrimary }]}
                  >
                    {project.name}
                  </Text>
                  <Text style={[styles.headerSub, { color: theme.colors.inkSecondary }]}>
                    {totalOpen} open · {completed.length} completed
                  </Text>
                </View>
              </View>
            ) : (
              <Text style={[styles.headerTitle, { color: theme.colors.inkPrimary }]}>
                Project
              </Text>
            )}
          </View>

          {unpinned.length > 1 ? (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={reorderMode ? 'Finish reordering' : 'Reorder tasks'}
              activeOpacity={0.82}
              onPress={() => {
                clearSelection();
                setReorderMode((prev) => !prev);
              }}
              style={[
                styles.reorderBtn,
                {
                  backgroundColor: reorderMode
                    ? theme.colors.accent
                    : theme.colors.sandPill,
                },
              ]}
            >
              {reorderMode ? (
                <Check color={theme.colors.inkOnAccent} size={16} strokeWidth={2.5} />
              ) : (
                <ArrowUpDown color={theme.colors.inkPrimary} size={16} strokeWidth={2} />
              )}
              <Text
                style={[
                  styles.reorderText,
                  {
                    color: reorderMode
                      ? theme.colors.inkOnAccent
                      : theme.colors.inkPrimary,
                  },
                ]}
              >
                {reorderMode ? 'Done' : 'Order'}
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>

        {!project ? (
          <View style={styles.missingWrap}>
            <SurfaceCard style={styles.emptyCard} tone="cream">
              <Text style={styles.emptyTitle}>Project not found</Text>
              <Text style={styles.emptySubtitle}>
                This project may have been deleted.
              </Text>
            </SurfaceCard>
          </View>
        ) : (
          <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
            {pinned.length > 0 ? (
              <View style={styles.sectionBlock}>
                <View style={styles.sectionLabelRow}>
                  <Pin color={theme.colors.inkSecondary} size={13} strokeWidth={2.2} />
                  <Text style={[styles.sectionLabel, { color: theme.colors.inkSecondary }]}>
                    Pinned
                  </Text>
                </View>
                {pinned.map((task) => (
                  <TaskCard
                    key={task.id}
                    task={task}
                    referenceMs={nowMs}
                    badges={badgesMap.get(task.id)}
                    hideProjectBadge
                    selectionMode={selectionMode}
                    isSelected={selectedTaskIds.includes(task.id)}
                    onToggleSelect={(t) => toggleTaskSelection(t.id)}
                    onPress={handleOpenTask}
                    onLongPress={setActionTask}
                    onToggleDone={handleToggleDone}
                    onDelete={handleDelete}
                  />
                ))}
              </View>
            ) : null}

            {unpinned.length > 0 ? (
              <View style={styles.sectionBlock}>
                {pinned.length > 0 ? (
                  <Text style={[styles.sectionLabel, { color: theme.colors.inkSecondary }]}>
                    Tasks
                  </Text>
                ) : null}
                {reorderMode ? (
                  <ReorderableTaskList tasks={unpinned} referenceMs={nowMs} onReorder={handleReorder} />
                ) : (
                  unpinned.map((task) => (
                    <TaskCard
                      key={task.id}
                      task={task}
                      referenceMs={nowMs}
                      badges={badgesMap.get(task.id)}
                      hideProjectBadge
                      selectionMode={selectionMode}
                      isSelected={selectedTaskIds.includes(task.id)}
                      onToggleSelect={(t) => toggleTaskSelection(t.id)}
                      onPress={handleOpenTask}
                      onLongPress={setActionTask}
                      onToggleDone={handleToggleDone}
                      onDelete={handleDelete}
                    />
                  ))
                )}
              </View>
            ) : null}

            {totalOpen === 0 ? (
              <SurfaceCard style={styles.emptyCard} tone="cream">
                <View style={[styles.emptyIconCircle, { backgroundColor: theme.colors.sandPill }]}>
                  <Inbox color={theme.colors.inkPrimary} size={22} strokeWidth={1.9} />
                </View>
                <Text style={styles.emptyTitle}>No open tasks in {project.name}</Text>
                <Text style={styles.emptySubtitle}>
                  Tap + below to add a task directly to this project.
                </Text>
              </SurfaceCard>
            ) : null}

            {completed.length > 0 ? (
              <View style={styles.sectionBlock}>
                <Text style={[styles.sectionLabel, { color: theme.colors.inkSecondary }]}>
                  Completed ({completed.length})
                </Text>
                {completed.map((task) => (
                  <TaskCard
                    key={task.id}
                    task={task}
                    referenceMs={nowMs}
                    badges={badgesMap.get(task.id)}
                    hideProjectBadge
                    selectionMode={selectionMode}
                    isSelected={selectedTaskIds.includes(task.id)}
                    onToggleSelect={(t) => toggleTaskSelection(t.id)}
                    onPress={handleOpenTask}
                    onLongPress={setActionTask}
                    onToggleDone={handleToggleDone}
                    onDelete={handleDelete}
                  />
                ))}
              </View>
            ) : null}
          </ScrollView>
        )}

        <UndoSnackbar />

        {project && !selectionMode ? (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={`Add task to ${project.name}`}
            activeOpacity={0.85}
            onPress={() =>
              router.push({ pathname: '/task/new', params: { projectId: project.id } })
            }
            style={[styles.fab, { bottom: fabBottom, backgroundColor: theme.colors.accent }]}
          >
            <Plus color={theme.colors.inkOnAccent} size={26} strokeWidth={2.5} />
          </TouchableOpacity>
        ) : null}

        <BulkActionBar
          visibleTaskIds={[...pinned, ...unpinned].map((t) => t.id)}
          projects={activeProjects}
          tags={tags}
          bottomOffset={Math.max(insets.bottom, 16) + 8}
          onActionCompleted={() => {
            void notificationRuntime.syncTasksAfterBulkChange();
            void widgetRuntime.refreshTodayWidget();
            setNowMs(Date.now());
          }}
        />

        <TaskActionSheet
          task={actionTask}
          projects={activeProjects}
          onClose={() => setActionTask(null)}
          onTogglePin={handleTogglePin}
          onToggleDone={handleToggleDone}
          onMoveProject={handleMoveProject}
          onEdit={handleOpenTask}
          onDelete={handleDelete}
          onSelectMultiple={(t) => enterSelectionMode(t.id)}
        />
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
    justifyContent: 'space-between',
    paddingHorizontal: themeTokens.spacing.screenHorizontal,
    paddingVertical: themeTokens.spacing.md,
    gap: 10,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  backBtn: {
    width: themeTokens.touchTargetMin,
    height: themeTokens.touchTargetMin,
    borderRadius: themeTokens.radius.pill,
    borderWidth: 1.2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  projDot: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleTextWrap: {
    flex: 1,
  },
  headerTitle: {
    fontFamily: themeTokens.fonts.display,
    fontSize: 20,
    fontWeight: '700',
  },
  headerSub: {
    fontSize: 12,
    fontWeight: '600',
  },
  reorderBtn: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: themeTokens.radius.pill,
    paddingHorizontal: 14,
  },
  reorderText: {
    fontSize: 12,
    fontWeight: '700',
  },
  scrollContent: {
    paddingHorizontal: themeTokens.spacing.screenHorizontal,
    paddingTop: 8,
    paddingBottom: 120,
    gap: 16,
  },
  sectionBlock: {
    gap: 8,
  },
  sectionLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 4,
  },
  missingWrap: {
    paddingHorizontal: themeTokens.spacing.screenHorizontal,
    paddingTop: 20,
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
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    fontFamily: themeTokens.fonts.display,
    color: themeTokens.colors.inkPrimary,
    fontSize: 18,
    fontWeight: '700',
  },
  emptySubtitle: {
    color: themeTokens.colors.inkSecondary,
    fontSize: 14,
    textAlign: 'center',
  },
  fab: {
    position: 'absolute',
    right: themeTokens.spacing.screenHorizontal,
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#121510',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.25,
    shadowRadius: 12,
    elevation: 10,
  },
});
