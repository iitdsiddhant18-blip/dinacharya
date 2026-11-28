import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SubtasksChecklistSection } from '@/components/tasks/SubtasksChecklistSection';
import { TaskForm, type TaskFormRelations } from '@/components/tasks/TaskForm';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import {
  useProjects,
  useTags,
  useTaskDetailRelations,
} from '@/hooks/use-organization';
import { useStatusBarStyle } from '@/hooks/use-status-bar';
import { useTaskById } from '@/hooks/use-tasks';
import { tagRepo, taskRepo } from '@/repositories';
import { notificationRuntime } from '@/services/notification-runtime';
import { useUiStore } from '@/stores/ui-store';
import { themeTokens } from '@/theme/tokens';
import type { TaskFormValues } from '@/utils/task-form';

export default function EditTaskScreen() {
  useStatusBarStyle('dark');

  const { id } = useLocalSearchParams<{ id: string }>();
  const task = useTaskById(id);
  const { active: projects } = useProjects();
  const allTags = useTags();
  const {
    subtasks,
    checklist,
    tags: taskTags,
    subtaskProgress,
    checklistProgress,
  } = useTaskDetailRelations(id);
  const showUndoDelete = useUiStore((s) => s.showUndoDelete);

  const handleUpdate = (values: TaskFormValues, relations: TaskFormRelations) => {
    if (!task) return;
    taskRepo.update(task.id, {
      title: values.title,
      notes: values.notes.trim() ? values.notes.trim() : null,
      projectId: task.parentId === null ? relations.projectId : task.projectId,
      priority: values.priority,
      dueAt: values.dueAt,
      hasTime: values.hasTime,
      isPinned: values.isPinned,
      repeatRule: relations.repeatRule,
      repeatEndAt: relations.repeatEndAt,
      reminderOffsetMin: relations.reminderOffsetMin,
    });
    tagRepo.setTaskTags(task.id, relations.tagIds);
    if (relations.reminderOffsetMin !== null && values.dueAt !== null) {
      void notificationRuntime.ensurePermissionAndSyncTask(task.id);
    } else {
      void notificationRuntime.cancelTask(task.id);
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    router.back();
  };

  const handleDelete = () => {
    if (!task) return;
    void notificationRuntime.cancelTask(task.id);
    taskRepo.softDelete(task.id);
    showUndoDelete(task.id, task.title);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    router.back();
  };

  const initialTagKey = taskTags.map((t) => t.id).join(',');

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
            <Text style={styles.headerTitle}>
              {task?.parentId ? 'Subtask Details' : 'Task Details'}
            </Text>
          </View>
        </View>

        {!task ? (
          <View style={styles.missingWrap}>
            <SurfaceCard style={styles.missingCard} tone="cream">
              <Text style={styles.missingTitle}>Task not found</Text>
              <Text style={styles.missingSubtitle}>
                This task may have been moved to Trash or removed.
              </Text>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Return to tasks"
                activeOpacity={0.85}
                onPress={() => router.back()}
                style={styles.returnBtn}
              >
                <Text style={styles.returnBtnText}>Return</Text>
              </TouchableOpacity>
            </SurfaceCard>
          </View>
        ) : (
          <TaskForm
            key={`${task.id}:${initialTagKey}`}
            mode="edit"
            initialProjectId={task.projectId}
            initialTagIds={taskTags.map((t) => t.id)}
            initialRepeatRule={task.repeatRule}
            initialRepeatEndAt={task.repeatEndAt}
            initialReminderOffsetMin={task.reminderOffsetMin}
            projects={projects}
            tags={allTags}
            isSubtask={task.parentId !== null}
            initialValues={{
              title: task.title,
              notes: task.notes ?? '',
              priority: task.priority,
              dueAt: task.dueAt,
              hasTime: task.hasTime,
              isPinned: task.isPinned,
            }}
            onSubmit={handleUpdate}
            onDelete={handleDelete}
            footer={
              <SubtasksChecklistSection
                task={task}
                subtasks={subtasks}
                checklist={checklist}
                subtaskProgress={subtaskProgress}
                checklistProgress={checklistProgress}
              />
            }
          />
        )}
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
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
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
  headerTitle: {
    color: themeTokens.colors.inkPrimary,
    fontSize: 16,
    fontWeight: '600',
  },
  missingWrap: {
    paddingHorizontal: themeTokens.spacing.screenHorizontal,
    paddingTop: 24,
  },
  missingCard: {
    alignItems: 'center',
    borderWidth: 1,
    borderColor: themeTokens.colors.borderWarm,
    gap: 10,
  },
  missingTitle: {
    fontFamily: themeTokens.fonts.display,
    color: themeTokens.colors.inkPrimary,
    fontSize: 18,
    fontWeight: '700',
  },
  missingSubtitle: {
    color: themeTokens.colors.inkSecondary,
    fontSize: 14,
    textAlign: 'center',
  },
  returnBtn: {
    marginTop: 8,
    minHeight: themeTokens.touchTargetMin,
    paddingHorizontal: 24,
    borderRadius: themeTokens.radius.pill,
    backgroundColor: themeTokens.colors.accentOrange,
    alignItems: 'center',
    justifyContent: 'center',
  },
  returnBtnText: {
    color: themeTokens.colors.inkPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
});
