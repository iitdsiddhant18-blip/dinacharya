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
import { ReorderableTaskList } from '@/components/tasks/ReorderableTaskList';
import { TaskActionSheet } from '@/components/tasks/TaskActionSheet';
import { TaskCard } from '@/components/tasks/TaskCard';
import { ProjectIcon } from '@/components/ui/ProjectIcon';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import { UndoSnackbar } from '@/components/ui/UndoSnackbar';
import type { TaskRecord } from '@/db/types';
import {
  useProjectById,
  useProjects,
  useProjectTasks,
  useTaskBadgesMap,
} from '@/hooks/use-organization';
import { useStatusBarStyle } from '@/hooks/use-status-bar';
import { taskRepo } from '@/repositories';
import { useUiStore } from '@/stores/ui-store';
import { themeTokens } from '@/theme/tokens';

export default function ProjectDetailScreen() {
  useStatusBarStyle('dark');

  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [reorderMode, setReorderMode] = useState(false);
  const [actionTask, setActionTask] = useState<TaskRecord | null>(null);

  const showUndoDelete = useUiStore((s) => s.showUndoDelete);
  const project = useProjectById(id);
  const { active: activeProjects } = useProjects();
  const { pinned, unpinned, completed } = useProjectTasks(id);
  const badgesMap = useTaskBadgesMap();

  useFocusEffect(
    useCallback(() => {
      setNowMs(Date.now());
    }, [])
  );

  const handleOpenTask = (task: TaskRecord) => {
    router.push({ pathname: '/task/[id]', params: { id: task.id } });
  };

  const handleToggleDone = (task: TaskRecord) => {
    taskRepo.toggleDone(task.id);
    setNowMs(Date.now());
  };

  const handleTogglePin = (task: TaskRecord) => {
    taskRepo.togglePin(task.id);
    setNowMs(Date.now());
  };

  const handleMoveProject = (task: TaskRecord, targetProjectId: string) => {
    taskRepo.update(task.id, { projectId: targetProjectId });
    setNowMs(Date.now());
  };

  const handleDelete = (task: TaskRecord) => {
    taskRepo.softDelete(task.id);
    showUndoDelete(task.id, task.title);
    setNowMs(Date.now());
  };

  const handleReorder = (orderedIds: string[], fromIndex: number, toIndex: number) => {
    taskRepo.reorderInList(orderedIds, fromIndex, toIndex);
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
              style={styles.backBtn}
            >
              <ChevronLeft color={themeTokens.colors.inkPrimary} size={22} strokeWidth={2} />
            </TouchableOpacity>
            {project ? (
              <View style={styles.titleGroup}>
                <View style={[styles.projDot, { backgroundColor: project.color }]}>
                  <ProjectIcon color={themeTokens.colors.inkOnDark} name={project.icon} size={15} />
                </View>
                <View style={styles.titleTextWrap}>
                  <Text numberOfLines={1} style={styles.headerTitle}>
                    {project.name}
                  </Text>
                  <Text style={styles.headerSub}>
                    {totalOpen} open · {completed.length} completed
                  </Text>
                </View>
              </View>
            ) : (
              <Text style={styles.headerTitle}>Project</Text>
            )}
          </View>

          {unpinned.length > 1 ? (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={reorderMode ? 'Finish reordering' : 'Reorder tasks'}
              activeOpacity={0.82}
              onPress={() => setReorderMode((prev) => !prev)}
              style={[styles.reorderBtn, reorderMode && styles.reorderBtnActive]}
            >
              {reorderMode ? (
                <Check color={themeTokens.colors.inkPrimary} size={16} strokeWidth={2.5} />
              ) : (
                <ArrowUpDown color={themeTokens.colors.inkPrimary} size={16} strokeWidth={2} />
              )}
              <Text style={styles.reorderText}>{reorderMode ? 'Done' : 'Order'}</Text>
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
                  <Pin color={themeTokens.colors.inkSecondary} size={13} strokeWidth={2.2} />
                  <Text style={styles.sectionLabel}>Pinned</Text>
                </View>
                {pinned.map((task) => (
                  <TaskCard
                    key={task.id}
                    task={task}
                    referenceMs={nowMs}
                    badges={badgesMap.get(task.id)}
                    hideProjectBadge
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
                  <Text style={styles.sectionLabel}>Tasks</Text>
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
                <View style={styles.emptyIconCircle}>
                  <Inbox color={themeTokens.colors.inkPrimary} size={22} strokeWidth={1.9} />
                </View>
                <Text style={styles.emptyTitle}>No open tasks in {project.name}</Text>
                <Text style={styles.emptySubtitle}>
                  Tap + below to add a task directly to this project.
                </Text>
              </SurfaceCard>
            ) : null}

            {completed.length > 0 ? (
              <View style={styles.sectionBlock}>
                <Text style={styles.sectionLabel}>Completed ({completed.length})</Text>
                {completed.map((task) => (
                  <TaskCard
                    key={task.id}
                    task={task}
                    referenceMs={nowMs}
                    badges={badgesMap.get(task.id)}
                    hideProjectBadge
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

        {project ? (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={`Add task to ${project.name}`}
            activeOpacity={0.85}
            onPress={() =>
              router.push({ pathname: '/task/new', params: { projectId: project.id } })
            }
            style={[styles.fab, { bottom: fabBottom }]}
          >
            <Plus color={themeTokens.colors.inkPrimary} size={26} strokeWidth={2.5} />
          </TouchableOpacity>
        ) : null}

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
    borderColor: themeTokens.colors.inkPrimary,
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
    color: themeTokens.colors.inkPrimary,
    fontSize: 20,
    fontWeight: '700',
  },
  headerSub: {
    color: themeTokens.colors.inkSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  reorderBtn: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: themeTokens.colors.sandPill,
    borderRadius: themeTokens.radius.pill,
    paddingHorizontal: 14,
  },
  reorderBtnActive: {
    backgroundColor: themeTokens.colors.accentOrange,
  },
  reorderText: {
    color: themeTokens.colors.inkPrimary,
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
    color: themeTokens.colors.inkSecondary,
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
    backgroundColor: themeTokens.colors.sandPill,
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
