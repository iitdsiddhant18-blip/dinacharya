import { FlashList } from '@shopify/flash-list';
import { format } from 'date-fns';
import { router, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { CheckCircle2, Clock3, Inbox, Plus } from 'lucide-react-native';
import React, { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { TaskCard } from '@/components/tasks/TaskCard';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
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
    activeScope === 'today'
      ? today
      : activeScope === 'overdue'
        ? overdue
        : completed;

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
        <Text style={styles.dateSubtitle}>
          {format(nowDate, 'EEEE, dd MMMM yyyy')}
        </Text>
      </View>

      <View style={styles.statsRow}>
        <SurfaceCard style={styles.statCard} tone="mint">
          <View style={styles.statTop}>
            <Text style={styles.statLabelLight}>Today</Text>
            <CheckCircle2 color={themeTokens.colors.inkPrimary} size={18} strokeWidth={2} />
          </View>
          <Text style={styles.statValueLight}>{counts.today}</Text>
          <Text style={styles.statHintLight}>Open tasks</Text>
        </SurfaceCard>

        <SurfaceCard style={styles.statCard} tone="taupe">
          <View style={styles.statTop}>
            <Text style={styles.statLabelDark}>Overdue</Text>
            <Clock3
              color={
                counts.overdue > 0
                  ? themeTokens.colors.accentOrange
                  : themeTokens.colors.inkOnDark
              }
              size={18}
              strokeWidth={2}
            />
          </View>
          <Text style={styles.statValueDark}>{counts.overdue}</Text>
          <Text style={styles.statHintDark}>Needs attention</Text>
        </SurfaceCard>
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
              <Text style={styles.scopeText}>
                {scope.label} ({badgeCount})
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );

  const emptyState = (
    <SurfaceCard style={styles.emptyCard} tone="cream">
      <View style={styles.emptyIconCircle}>
        <Inbox color={themeTokens.colors.inkPrimary} size={22} strokeWidth={1.9} />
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
          ? 'Tap Add Task below to capture your next item. Swipe right to complete, left to delete.'
          : activeScope === 'overdue'
            ? 'Everything past due is cleared.'
            : 'Completed tasks appear here as you finish them.'}
      </Text>
      {activeScope === 'today' ? (
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Add your first task"
          activeOpacity={0.85}
          onPress={() => router.push('/task/new')}
          style={styles.emptyCta}
        >
          <Plus color={themeTokens.colors.inkPrimary} size={18} strokeWidth={2.4} />
          <Text style={styles.emptyCtaText}>Add Task</Text>
        </TouchableOpacity>
      ) : null}
    </SurfaceCard>
  );

  return (
    <ScreenBackground variant="cream">
      <StatusBar style="dark" />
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

        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Create new task"
          activeOpacity={0.85}
          onPress={() => router.push('/task/new')}
          style={[styles.fab, { bottom: fabBottom }]}
        >
          <Plus color={themeTokens.colors.inkPrimary} size={26} strokeWidth={2.5} />
        </TouchableOpacity>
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
  greeting: {
    fontFamily: themeTokens.fonts.display,
    color: themeTokens.colors.inkPrimary,
    fontSize: 30,
    fontWeight: '700',
    letterSpacing: -0.5,
  },
  dateSubtitle: {
    marginTop: 4,
    color: themeTokens.colors.inkSecondary,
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
  statLabelLight: {
    color: themeTokens.colors.inkPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
  statValueLight: {
    fontFamily: themeTokens.fonts.display,
    marginTop: 10,
    color: themeTokens.colors.inkPrimary,
    fontSize: 28,
    fontWeight: '700',
  },
  statHintLight: {
    marginTop: 2,
    color: themeTokens.colors.inkPrimary,
    fontSize: 12,
    opacity: 0.78,
  },
  statLabelDark: {
    color: themeTokens.colors.inkOnDark,
    fontSize: 13,
    fontWeight: '700',
  },
  statValueDark: {
    fontFamily: themeTokens.fonts.display,
    marginTop: 10,
    color: themeTokens.colors.inkOnDark,
    fontSize: 28,
    fontWeight: '700',
  },
  statHintDark: {
    marginTop: 2,
    color: themeTokens.colors.inkOnDarkMuted,
    fontSize: 12,
  },
  scopeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  scopePill: {
    minHeight: 42,
    paddingHorizontal: 15,
    borderRadius: themeTokens.radius.pill,
    backgroundColor: themeTokens.colors.sandPill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scopePillActive: {
    backgroundColor: themeTokens.colors.accentOrange,
  },
  scopeText: {
    color: themeTokens.colors.inkPrimary,
    fontSize: 13,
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
