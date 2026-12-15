import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TaskForm, type TaskFormRelations } from '@/components/tasks/TaskForm';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { DEFAULT_INBOX_PROJECT_ID } from '@/db/seed';
import { useLocations } from '@/hooks/use-locations';
import { useProjects, useTags } from '@/hooks/use-organization';
import { useStatusBarStyle } from '@/hooks/use-status-bar';
import { locationRepo, tagRepo, taskRepo } from '@/repositories';
import { geofenceRuntime } from '@/services/geofence-runtime';
import { isValidDateKey, parseLocalDateKey } from '@/services/habit-service';
import { notificationRuntime } from '@/services/notification-runtime';
import { widgetRuntime } from '@/services/widget-runtime';
import { themeTokens } from '@/theme/tokens';
import { buildDueTimestamp, type TaskFormValues } from '@/utils/task-form';

export default function NewTaskScreen() {
  useStatusBarStyle('dark');

  const { projectId, dueDateKey } = useLocalSearchParams<{
    projectId?: string;
    dueDateKey?: string;
  }>();
  const { active: projects } = useProjects();
  const tags = useTags();
  const locations = useLocations();

  const initialProjectId =
    typeof projectId === 'string' && projectId.length > 0
      ? projectId
      : DEFAULT_INBOX_PROJECT_ID;

  const initialDueAt =
    typeof dueDateKey === 'string' && isValidDateKey(dueDateKey)
      ? buildDueTimestamp(parseLocalDateKey(dueDateKey), null, false)
      : undefined;

  const handleCreate = (values: TaskFormValues, relations: TaskFormRelations) => {
    const created = taskRepo.create({
      title: values.title,
      notes: values.notes.trim() ? values.notes.trim() : null,
      projectId: relations.projectId,
      priority: values.priority,
      dueAt: values.dueAt,
      hasTime: values.hasTime,
      isPinned: values.isPinned,
      repeatRule: relations.repeatRule,
      repeatEndAt: relations.repeatEndAt,
      reminderOffsetMin: relations.reminderOffsetMin,
    });
    if (relations.tagIds.length > 0) {
      tagRepo.setTaskTags(created.id, relations.tagIds);
    }
    if (relations.locationId !== null) {
      locationRepo.setTaskLocation(created.id, relations.locationId);
      void geofenceRuntime.syncGeofences();
    }
    if (relations.reminderOffsetMin !== null && values.dueAt !== null) {
      void (async () => {
        const granted =
          await notificationRuntime.ensurePermissionForInteractiveFeature();
        if (granted) {
          await notificationRuntime.syncTask(created.id);
        } else {
          await notificationRuntime.syncSummaries();
        }
      })();
    } else {
      void notificationRuntime.syncSummaries();
    }
    void widgetRuntime.refreshTodayWidget();
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    router.back();
  };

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
            <Text style={styles.headerTitle}>New Task</Text>
          </View>
        </View>

        <TaskForm
          mode="create"
          initialProjectId={initialProjectId}
          initialValues={
            initialDueAt !== undefined
              ? { dueAt: initialDueAt, hasTime: false }
              : undefined
          }
          projects={projects}
          tags={tags}
          locations={locations}
          onSubmit={handleCreate}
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
