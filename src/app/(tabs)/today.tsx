import { useFocusEffect } from '@react-navigation/native';
import { FlashList } from '@shopify/flash-list';
import { format } from 'date-fns';
import { router } from 'expo-router';
import { CheckCircle2, Clock3, Inbox, Plus } from 'lucide-react-native';
import React, { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { TaskCard } from '@/components/tasks/TaskCard';
import { GlassCard } from '@/components/ui/GlassCard';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { UndoSnackbar } from '@/components/ui/UndoSnackbar';
import type { TaskRecord } from '@/db/types';
import { useTaskViews } from '@/hooks/use-tasks';
import { taskRepo } from '@/repositories';
import { type TaskFilterScope, useUiStore } from '@/stores/ui-store';
import { themeTokens } from '@/theme/tokens';

function getTimeGreeting(date: Date): string {
  const hour = date.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

const SCOPES: { key: TaskFilterScope; label: string }[] = [
  { key: 'today', label: 'Today' },
  { key: 'overdue', label: 'Overdue' },
  { key: 'completed', label: 'Completed' },
];

export default function TodayScreen() {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const insets = useSafeAreaInsets();
  const activeScope = useUiStore((s) => s.activeScope);
  const setActiveScope = useUiStore((s) => s.setActiveScope);
  const showUndoDelete = useUiStore((s) => s.showUndoDelete);

  useFocusEffect(
    useCallback(() => {
      setNowMs(Date.now());
    }, [])
  );

  const { today, overdue, completed, counts } = useTaskViews(nowMs);
  const nowDate = new Date(nowMs);

  const visibleTasks =
    activeScope === 'today' ? today : activeScope === 'overdue' ? overdue : completed;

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

  const listHeader = (
    <View style={styles.headerBlock}>
      <View>
        <Text style={styles.greeting}>{getTimeGreeting(nowDate)}</Text>
        <Text style={styles.dateSubtitle}>Today is {format(nowDate, 'dd MMMM yyyy')}</Text>
      </View>

      <View style={styles.statsRow}>
        <GlassCard style={styles.statCard}>
          <View style={styles.statTop}>
            <Text style={styles.statLabel}>Today</Text>
            <CheckCircle2 size={18} color={themeTokens.colors.accentPrimary} strokeWidth={1.9} />
          </View>
          <Text style={styles.statValue}>{counts.today}</Text>
          <Text style={styles.statHint}>Open tasks</Text>
        </GlassCard>

        <GlassCard style={styles.statCard}>
          <View style={styles.statTop}>
            <Text style={styles.statLabel}>Overdue</Text>
            <Clock3
              size={18}
              strokeWidth={1.9}
              color={
                counts.overdue > 0
                  ? themeTokens.colors.accentCoral
                  : themeTokens.colors.accentPrimary
              }
            />
          </View>
          <Text style={styles.statValue}>{counts.overdue}</Text>
          <Text style={styles.statHint}>Needs attention</Text>
        </GlassCard>
      </View>

      <View style={styles.scopeRow}>
        {SCOPES.map((scope) => {
          const active = activeScope === scope.key;
          const badgeCount =
            scope.key === 'today'
              ? counts.today
              : scope.key === 'overdue'
                ? counts.overdue
                : counts.completed;
          return (
            <Pressable
              key={scope.key}
              accessibilityRole="tab"
              accessibilityLabel={`Show ${scope.label} tasks`}
              accessibilityState={{ selected: active }}
              onPress={() => setActiveScope(scope.key)}
              style={[styles.scopePill, active && styles.scopePillActive]}
            >
              <Text style={[styles.scopeText, active && styles.scopeTextActive]}>
                {scope.label} ({badgeCount})
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );

  const emptyState = (
    <GlassCard style={styles.emptyCard}>
      <View style={styles.emptyIconCircle}>
        <Inbox size={22} color={themeTokens.colors.accentPrimary} strokeWidth={1.8} />
      </View>
      <Text style={styles.emptyTitle}>
        {activeScope === 'today'
          ? 'No tasks scheduled for today'
          : activeScope === 'overdue'
            ? 'No overdue tasks'
            : 'No completed tasks yet'}
      </Text>
      <Text style={styles.emptySubtitle}>
        {activeScope === 'today'
          ? 'Tap the button below to add your next task. Swipe right to complete, left to delete.'
          : activeScope === 'overdue'
            ? 'Everything past due is cleared.'
            : 'Completed tasks appear here as you finish them.'}
      </Text>
      {activeScope === 'today' ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add your first task"
          onPress={() => router.push('/task/new')}
          style={({ pressed }) => [styles.emptyCta, pressed && styles.pressed]}
        >
          <Plus size={18} color={themeTokens.colors.textOnDark} strokeWidth={2.2} />
          <Text style={styles.emptyCtaText}>Add Task</Text>
        </Pressable>
      ) : null}
    </GlassCard>
  );

  return (
    <ScreenBackground>
      <SafeAreaView edges={['top']} style={styles.safe}>
        <FlashList
          data={visibleTasks}
          keyExtractor={(item) => item.id}
          ListHeaderComponent={listHeader}
          ListEmptyComponent={emptyState}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.listContent}
          renderItem={({ item }) => (
            <TaskCard
              task={item}
              referenceMs={nowMs}
              onPress={handleOpenTask}
              onToggleDone={handleToggleDone}
              onDelete={handleDelete}
            />
          )}
        />

        <UndoSnackbar />

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Create new task"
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
  greeting: {
    color: themeTokens.colors.textOnDark,
    fontSize: 26,
    fontWeight: '600',
    letterSpacing: -0.4,
  },
  dateSubtitle: {
    marginTop: 4,
    color: themeTokens.colors.textOnDarkMuted,
    fontSize: 14,
    fontWeight: '500',
  },
  statsRow: {
    flexDirection: 'row',
    gap: 12,
  },
  statCard: {
    flex: 1,
    padding: themeTokens.spacing.lg,
  },
  statTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  statLabel: {
    color: themeTokens.colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  statValue: {
    marginTop: 10,
    color: themeTokens.colors.textPrimary,
    fontSize: 24,
    fontWeight: '700',
  },
  statHint: {
    marginTop: 2,
    color: themeTokens.colors.textSecondary,
    fontSize: 12,
  },
  scopeRow: {
    flexDirection: 'row',
    gap: 8,
  },
  scopePill: {
    minHeight: 42,
    paddingHorizontal: 14,
    borderRadius: themeTokens.radius.pill,
    backgroundColor: themeTokens.colors.surfaceGlassSubtle,
    borderWidth: 1,
    borderColor: themeTokens.colors.glassBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scopePillActive: {
    backgroundColor: themeTokens.colors.surfacePure,
  },
  scopeText: {
    color: themeTokens.colors.textOnDark,
    fontSize: 13,
    fontWeight: '600',
  },
  scopeTextActive: {
    color: themeTokens.colors.accentPrimary,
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
