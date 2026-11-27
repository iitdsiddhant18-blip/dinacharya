import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { ArrowLeft } from 'lucide-react-native';
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TaskForm } from '@/components/tasks/TaskForm';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { taskRepo } from '@/repositories';
import { themeTokens } from '@/theme/tokens';
import type { TaskFormValues } from '@/utils/task-form';

export default function NewTaskScreen() {
  const handleCreate = (values: TaskFormValues) => {
    taskRepo.create({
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

  return (
    <ScreenBackground>
      <SafeAreaView edges={['top']} style={styles.safe}>
        <View style={styles.header}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Go back"
            activeOpacity={0.8}
            onPress={() => router.back()}
            style={styles.backBtn}
          >
            <ArrowLeft size={20} color={themeTokens.colors.textOnDark} strokeWidth={2} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>New Task</Text>
          <View style={styles.spacer} />
        </View>

        <TaskForm mode="create" onSubmit={handleCreate} />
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
});
