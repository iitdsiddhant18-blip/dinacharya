import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { ChevronLeft, RotateCcw, Trash2 } from 'lucide-react-native';
import React, { useState } from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import type { TaskRecord } from '@/db/types';
import { useAppTheme } from '@/hooks/use-app-theme';
import { useStatusBarStyle } from '@/hooks/use-status-bar';
import { useTrashTasks } from '@/hooks/use-trash';
import { taskRepo } from '@/repositories';
import { notificationRuntime } from '@/services/notification-runtime';
import { widgetRuntime } from '@/services/widget-runtime';
import { themeTokens } from '@/theme/tokens';
import { getTrashDaysRemaining } from '@/utils/trash-helpers';

export default function TrashScreen() {
  const theme = useAppTheme();
  useStatusBarStyle(theme.statusBarPrimary);

  const trashedTasks = useTrashTasks();
  const [nowMs] = useState(() => Date.now());

  const handleRestore = (task: TaskRecord) => {
    taskRepo.restore(task.id);
    void notificationRuntime.syncTask(task.id);
    void widgetRuntime.refreshTodayWidget();
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  };

  const handleDeleteForever = (task: TaskRecord) => {
    Alert.alert(
      'Delete forever?',
      `Permanently remove "${task.title}"? This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Forever',
          style: 'destructive',
          onPress: () => {
            taskRepo.hardDelete(task.id);
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
          },
        },
      ]
    );
  };

  const handleEmptyTrash = () => {
    Alert.alert(
      'Empty Trash?',
      `Permanently delete all ${trashedTasks.length} items in Trash? This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Empty Trash',
          style: 'destructive',
          onPress: () => {
            taskRepo.emptyTrash();
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
          },
        },
      ]
    );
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
              style={[styles.backBtn, { borderColor: theme.colors.inkPrimary }]}
            >
              <ChevronLeft color={theme.colors.inkPrimary} size={22} strokeWidth={2} />
            </TouchableOpacity>
            <View>
              <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>
                Trash
              </Text>
              <Text style={[styles.subtitle, { color: theme.colors.inkSecondary }]}>
                Auto-purged after 30 days
              </Text>
            </View>
          </View>

          {trashedTasks.length > 0 ? (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Empty Trash"
              activeOpacity={0.82}
              onPress={handleEmptyTrash}
              style={[styles.emptyBtn, { backgroundColor: theme.colors.sandPill }]}
            >
              <Trash2 color={theme.colors.danger} size={15} strokeWidth={2.2} />
              <Text style={[styles.emptyBtnText, { color: theme.colors.danger }]}>
                Empty
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>

        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          {trashedTasks.length === 0 ? (
            <SurfaceCard
              tone="cream"
              style={[styles.emptyCard, { borderColor: theme.colors.borderWarm }]}
            >
              <View style={[styles.emptyIcon, { backgroundColor: theme.colors.sandPill }]}>
                <Trash2 color={theme.colors.inkPrimary} size={22} strokeWidth={1.9} />
              </View>
              <Text style={[styles.emptyTitle, { color: theme.colors.inkPrimary }]}>
                Trash is empty
              </Text>
              <Text style={[styles.emptySub, { color: theme.colors.inkSecondary }]}>
                Deleted tasks stay here for 30 days so you can restore them anytime.
              </Text>
            </SurfaceCard>
          ) : (
            trashedTasks.map((task) => {
              const daysLeft = getTrashDaysRemaining(task.deletedAt, nowMs);
              return (
                <SurfaceCard
                  key={task.id}
                  tone="cream"
                  style={[styles.itemCard, { borderColor: theme.colors.borderWarm }]}
                >
                  <View style={styles.itemTop}>
                    <Text
                      numberOfLines={2}
                      style={[styles.itemTitle, { color: theme.colors.inkPrimary }]}
                    >
                      {task.title}
                    </Text>
                    <Text style={[styles.itemMeta, { color: theme.colors.inkSecondary }]}>
                      {daysLeft === 0
                        ? 'Scheduled for purge on next launch'
                        : `${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} left before auto-purge`}
                    </Text>
                  </View>

                  <View style={styles.itemActions}>
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel={`Restore ${task.title}`}
                      activeOpacity={0.82}
                      onPress={() => handleRestore(task)}
                      style={[styles.actionBtn, { backgroundColor: theme.colors.accent }]}
                    >
                      <RotateCcw color={theme.colors.inkOnAccent} size={15} strokeWidth={2.2} />
                      <Text style={[styles.actionText, { color: theme.colors.inkOnAccent }]}>
                        Restore
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel={`Permanently delete ${task.title}`}
                      activeOpacity={0.82}
                      onPress={() => handleDeleteForever(task)}
                      style={[styles.actionBtn, { backgroundColor: theme.colors.sandPill }]}
                    >
                      <Trash2 color={theme.colors.danger} size={15} strokeWidth={2.2} />
                      <Text style={[styles.actionText, { color: theme.colors.danger }]}>
                        Delete Forever
                      </Text>
                    </TouchableOpacity>
                  </View>
                </SurfaceCard>
              );
            })
          )}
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
    justifyContent: 'space-between',
    paddingHorizontal: themeTokens.spacing.screenHorizontal,
    paddingVertical: themeTokens.spacing.md,
    gap: 12,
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
  title: {
    fontFamily: themeTokens.fonts.display,
    fontSize: 22,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 12,
    fontWeight: '500',
  },
  emptyBtn: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: themeTokens.radius.pill,
    paddingHorizontal: 14,
  },
  emptyBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  content: {
    paddingHorizontal: themeTokens.spacing.screenHorizontal,
    paddingTop: 8,
    paddingBottom: 48,
    gap: 12,
  },
  emptyCard: {
    alignItems: 'center',
    borderWidth: 1,
    paddingVertical: 30,
    gap: 8,
  },
  emptyIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    fontFamily: themeTokens.fonts.display,
    fontSize: 18,
    fontWeight: '700',
  },
  emptySub: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  itemCard: {
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  itemTop: {
    gap: 4,
  },
  itemTitle: {
    fontFamily: themeTokens.fonts.display,
    fontSize: 17,
    fontWeight: '700',
  },
  itemMeta: {
    fontSize: 12,
    fontWeight: '500',
  },
  itemActions: {
    flexDirection: 'row',
    gap: 10,
  },
  actionBtn: {
    flex: 1,
    minHeight: 42,
    borderRadius: themeTokens.radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  actionText: {
    fontSize: 13,
    fontWeight: '700',
  },
});
