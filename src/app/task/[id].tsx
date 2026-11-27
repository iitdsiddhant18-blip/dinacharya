import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { ArrowLeft } from 'lucide-react-native';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TaskForm } from '@/components/tasks/TaskForm';
import { GlassCard } from '@/components/ui/GlassCard';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { useTaskById } from '@/hooks/use-tasks';
import { taskRepo } from '@/repositories';
import { useUiStore } from '@/stores/ui-store';
import { themeTokens } from '@/theme/tokens';
import type { TaskFormValues } from '@/utils/task-form';

export default function EditTaskScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const task = useTaskById(id);
  const showUndoDelete = useUiStore((s) => s.showUndoDelete);

  const handleUpdate = (values: TaskFormValues) => {
    if (!task) return;
    taskRepo.update(task.id, {
      title: values.title,
      notes: values.notes.trim() ? values.notes.trim() : null,
      priority: values.priority,
      dueAt: values.dueAt,
      hasTime: values.hasTime,
      isPinned: values.isPinned,
    });
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    router.back();
  };

  const handleDelete = () => {
    if (!task) return;
    taskRepo.softDelete(task.id);
    showUndoDelete(task.id, task.title);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    router.back();
  };

  return (
    <ScreenBackground>
      <SafeAreaView edges={['top']} style={styles.safe}>
        <View style={styles.header}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Go back"
            onPress={() => router.back()}
            style={({ pressed }) => [styles.backBtn, pressed && styles.pressed]}
          >
            <ArrowLeft size={20} color={themeTokens.colors.textOnDark} strokeWidth={2} />
          </Pressable>
          <Text style={styles.headerTitle}>Edit Task</Text>
          <View style={styles.spacer} />
        </View>

        {!task ? (
          <View style={styles.missingWrap}>
            <GlassCard style={styles.missingCard}>
              <Text style={styles.missingTitle}>Task not found</Text>
              <Text style={styles.missingSubtitle}>
                This task may have been moved to Trash or removed.
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Return to tasks"
                onPress={() => router.back()}
                style={styles.returnBtn}
              >
                <Text style={styles.returnBtnText}>Return</Text>
              </Pressable>
            </GlassCard>
          </View>
        ) : (
          <TaskForm
            key={task.id}
            mode="edit"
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
  backBtn: {
    width: themeTokens.touchTargetMin,
    height: themeTokens.touchTargetMin,
    borderRadius: themeTokens.radius.pill,
    backgroundColor: themeTokens.colors.surfaceGlassSubtle,
    borderWidth: 1,
    borderColor: themeTokens.colors.glassBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    color: themeTokens.colors.textOnDark,
    fontSize: 18,
    fontWeight: '600',
  },
  spacer: {
    width: themeTokens.touchTargetMin,
  },
  missingWrap: {
    paddingHorizontal: themeTokens.spacing.screenHorizontal,
    paddingTop: 24,
  },
  missingCard: {
    alignItems: 'center',
    gap: 10,
  },
  missingTitle: {
    color: themeTokens.colors.textPrimary,
    fontSize: 16,
    fontWeight: '600',
  },
  missingSubtitle: {
    color: themeTokens.colors.textSecondary,
    fontSize: 14,
    textAlign: 'center',
  },
  returnBtn: {
    marginTop: 8,
    minHeight: themeTokens.touchTargetMin,
    paddingHorizontal: 24,
    borderRadius: themeTokens.radius.pill,
    backgroundColor: themeTokens.colors.accentPrimary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  returnBtnText: {
    color: themeTokens.colors.textOnDark,
    fontSize: 14,
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.8,
  },
});
