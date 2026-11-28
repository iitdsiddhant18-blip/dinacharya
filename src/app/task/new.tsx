import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ChevronLeft } from 'lucide-react-native';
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
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    router.back();
  };

  return (
    <ScreenBackground variant="cream">
      <StatusBar style="dark" />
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
            <Text style={styles.headerTitle}>New Task</Text>
          </View>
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
});
