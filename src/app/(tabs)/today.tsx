import { BulkActionBar } from '@/components/tasks/BulkActionBar';
import { QuickAddBar } from '@/components/tasks/QuickAddBar';
import { ReorderableTaskList } from '@/components/tasks/ReorderableTaskList';
import { TaskActionSheet } from '@/components/tasks/TaskActionSheet';
import { TaskCard } from '@/components/tasks/TaskCard';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import { UndoSnackbar } from '@/components/ui/UndoSnackbar';
import type { TaskRecord } from '@/db/types';
import { useAlarms } from '@/hooks/use-alarms';
import { useAppTheme } from '@/hooks/use-app-theme';
import { useProjects, useTags, useTaskBadgesMap } from '@/hooks/use-organization';
import { useStatusBarStyle } from '@/hooks/use-status-bar';
import { useTaskViews } from '@/hooks/use-tasks';
import { taskRepo } from '@/repositories';
import { notificationRuntime } from '@/services/notification-runtime';
import { widgetRuntime } from '@/services/widget-runtime';
import { type TaskFilterScope, useUiStore } from '@/stores/ui-store';
import { useAuthStore } from '@/stores/auth-store';
import { getFirstName } from '@/utils/auth-helpers';
import { themeTokens } from '@/theme/tokens';
import { splitPinnedTasks } from '@/utils/task-sections';
import { FlashList } from '@shopify/flash-list';
import { format } from 'date-fns';
import { router, useFocusEffect } from 'expo-router';
import {
  AlarmClock,
  ArrowUpDown,
  Check,
  CheckCircle2,
  Clock3,
  Inbox,
  Pin,
  Plus,
  Search,
} from 'lucide-react-native';
import { useCallback, useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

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
  const theme = useAppTheme();
  useStatusBarStyle(theme.statusBarPrimary);

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [reorderMode, setReorderMode] = useState(false);
  const [actionTask, setActionTask] = useState<TaskRecord | null>(null);
  const insets = useSafeAreaInsets();
  const activeScope = useUiStore((s) => s.activeScope);
  const setActiveScope = useUiStore((s) => s.setActiveScope);
  const showUndoDelete = useUiStore((s) => s.showUndoDelete);

  const selectionMode = useUiStore((s) => s.selectionMode);
  const selectedTaskIds = useUiStore((s) => s.selectedTaskIds);
  const enterSelectionMode = useUiStore((s) => s.enterSelectionMode);
  const toggleTaskSelection = useUiStore((s) => s.toggleTaskSelection);
  const clearSelection = useUiStore((s) => s.clearSelection);

  useFocusEffect(
    useCallback(() => {
      setNowMs(Date.now());
      return () => {
        clearSelection();
      };
    }, [clearSelection])
  );

  const { today, overdue, completed, counts } = useTaskViews(nowMs);
  const { nextAlarm } = useAlarms();
  const { active: activeProjects } = useProjects();
  const tags = useTags();
  const badgesMap = useTaskBadgesMap();
  const authUser = useAuthStore((s) => s.user);
  const firstName = getFirstName(authUser?.fullName);
  const nowDate = new Date(nowMs);

  const { pinned: pinnedToday, unpinned: unpinnedToday } = useMemo(
    () => splitPinnedTasks(today),
    [today]
  );

  const visibleTasks =
    activeScope === 'today'
      ? unpinnedToday
      : activeScope === 'overdue'
        ? overdue
        : completed;

  const canReorder = activeScope === 'today' && unpinnedToday.length > 1;
  const effectiveReorderMode = canReorder && reorderMode;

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

  const handleMoveProject = (task: TaskRecord, projectId: string) => {
    taskRepo.update(task.id, { projectId });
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

  const fabBottom = Math.max(insets.bottom, 12) + 86;

  const listHeader = (
    <View style={styles.headerBlock}>
      <View style={styles.topGreetingRow}>
        <View style={styles.greetingCol}>
          <Text style={[styles.greeting, { color: theme.colors.inkPrimary }]}>
            {firstName ? `${getTimeGreeting(nowDate)}, ${firstName}` : getTimeGreeting(nowDate)}
          </Text>
          <Text style={[styles.dateSubtitle, { color: theme.colors.inkSecondary }]}>
            {format(nowDate, 'EEEE, dd MMMM yyyy')}
          </Text>
        </View>
        <View style={styles.headerActionsRow}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={
              nextAlarm
                ? `Open Alarms. Next alarm at ${nextAlarm.timeLabel}`
                : 'Open Alarms and Wake-Up tracker'
            }
            activeOpacity={0.82}
            onPress={() => router.push('/alarms')}
            style={[
              styles.alarmShortcutPill,
              {
                backgroundColor: nextAlarm
                  ? theme.colors.olivePillDark
                  : theme.colors.sandPill,
              },
            ]}
          >
            <AlarmClock
              color={nextAlarm ? theme.colors.accent : theme.colors.inkPrimary}
              size={15}
              strokeWidth={2.2}
            />
            <Text
              style={[
                styles.alarmShortcutText,
                {
                  color: nextAlarm
                    ? theme.colors.inkOnDark
                    : theme.colors.inkPrimary,
                },
              ]}
            >
              {nextAlarm ? nextAlarm.timeLabel : 'Alarms'}
            </Text>
          </TouchableOpacity>
          {canReorder ? (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={effectiveReorderMode ? 'Finish reordering' : 'Reorder today tasks'}
              activeOpacity={0.82}
              onPress={() => {
                clearSelection();
                setReorderMode((prev) => !prev);
              }}
              style={[
                styles.reorderBtn,
                {
                  backgroundColor: effectiveReorderMode
                    ? theme.colors.accent
                    : theme.colors.sandPill,
                },
              ]}
            >
              {effectiveReorderMode ? (
                <Check color={theme.colors.inkOnAccent} size={15} strokeWidth={2.5} />
              ) : (
                <ArrowUpDown color={theme.colors.inkPrimary} size={15} strokeWidth={2} />
              )}
              <Text
                style={[
                  styles.reorderBtnText,
                  {
                    color: effectiveReorderMode
                      ? theme.colors.inkOnAccent
                      : theme.colors.inkPrimary,
                  },
                ]}
              >
                {effectiveReorderMode ? 'Done' : 'Order'}
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>

      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel="Search tasks, tags, and smart lists"
        activeOpacity={0.85}
        onPress={() => router.push('/search')}
        style={[
          styles.searchPill,
          {
            backgroundColor: theme.colors.cardCream,
            borderColor: theme.colors.borderWarm,
          },
        ]}
      >
        <Search color={theme.colors.inkSecondary} size={18} strokeWidth={2} />
        <Text style={[styles.searchPillText, { color: theme.colors.inkSecondary }]}>
          Search tasks, tags & smart lists...
        </Text>
      </TouchableOpacity>

      <QuickAddBar
        projects={activeProjects}
        tags={tags}
        referenceMs={nowMs}
        onTaskCreated={() => {
          void notificationRuntime.syncSummaries();
          void widgetRuntime.refreshTodayWidget();
          setNowMs(Date.now());
        }}
      />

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
              onPress={() => {
                clearSelection();
                setReorderMode(false);
                setActiveScope(scope.key);
              }}
              style={[
                styles.scopePill,
                {
                  backgroundColor: active
                    ? theme.colors.accent
                    : theme.colors.sandPill,
                },
              ]}
            >
              <Text
                style={[
                  styles.scopeText,
                  {
                    color: active
                      ? theme.colors.inkOnAccent
                      : theme.colors.inkPrimary,
                  },
                ]}
              >
                {scope.label} ({badgeCount})
              </Text>
            </Pressable>
          );
        })}
      </View>

      {activeScope === 'today' && pinnedToday.length > 0 ? (
        <View style={styles.pinnedSection}>
          <View style={styles.sectionLabelRow}>
            <Pin color={themeTokens.colors.inkSecondary} size={13} strokeWidth={2.2} />
            <Text style={styles.sectionLabel}>Pinned</Text>
          </View>
          {pinnedToday.map((task) => (
            <TaskCard
              key={task.id}
              task={task}
              referenceMs={nowMs}
              badges={badgesMap.get(task.id)}
              selectionMode={selectionMode}
              isSelected={selectedTaskIds.includes(task.id)}
              onToggleSelect={(t) => toggleTaskSelection(t.id)}
              onPress={handleOpenTask}
              onLongPress={setActionTask}
              onToggleDone={handleToggleDone}
              onDelete={handleDelete}
            />
          ))}
          {unpinnedToday.length > 0 ? (
            <Text style={styles.sectionLabel}>Today</Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );

  const showEmptyToday =
    activeScope === 'today' && pinnedToday.length === 0 && unpinnedToday.length === 0;
  const showEmptyOther = activeScope !== 'today' && visibleTasks.length === 0;

  const emptyState =
    showEmptyToday || showEmptyOther ? (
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
            ? 'Tap Add Task below to capture your next item. Long-press any task for quick actions.'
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
            style={[styles.emptyCta, { backgroundColor: theme.colors.accent }]}
          >
            <Plus color={theme.colors.inkOnAccent} size={18} strokeWidth={2.4} />
            <Text style={[styles.emptyCtaText, { color: theme.colors.inkOnAccent }]}>Add Task</Text>
          </TouchableOpacity>
        ) : null}
      </SurfaceCard>
    ) : null;

  return (
    <ScreenBackground variant="cream">
      <SafeAreaView edges={['top']} style={styles.safe}>
        {effectiveReorderMode ? (
          <ScrollView contentContainerStyle={styles.listContent} showsVerticalScrollIndicator={false}>
            {listHeader}
            <ReorderableTaskList tasks={unpinnedToday} referenceMs={nowMs} onReorder={handleReorder} />
          </ScrollView>
        ) : (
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
                badges={badgesMap.get(item.id)}
                selectionMode={selectionMode}
                isSelected={selectedTaskIds.includes(item.id)}
                onToggleSelect={(t) => toggleTaskSelection(t.id)}
                onPress={handleOpenTask}
                onLongPress={setActionTask}
                onToggleDone={handleToggleDone}
                onDelete={handleDelete}
              />
            )}
          />
        )}

        <UndoSnackbar />

        {!selectionMode ? (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Create task"
            activeOpacity={0.85}
            onPress={() => router.push('/task/new')}
            style={[styles.fab, { bottom: fabBottom, backgroundColor: theme.colors.accent }]}
          >
            <Plus color={theme.colors.inkOnAccent} size={28} strokeWidth={2.5} />
          </TouchableOpacity>
        ) : null}

        <BulkActionBar
          visibleTaskIds={today.map((t) => t.id)}
          projects={activeProjects}
          tags={tags}
          bottomOffset={Math.max(insets.bottom, 12) + 82}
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
  listContent: {
    paddingHorizontal: themeTokens.spacing.screenHorizontal,
    paddingTop: themeTokens.spacing.lg,
    paddingBottom: themeTokens.spacing.dockClearance,
  },
  headerBlock: {
    gap: themeTokens.spacing.lg,
    marginBottom: themeTokens.spacing.sm,
  },
  topGreetingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  greetingCol: {
    flex: 1,
  },
  searchPill: {
    minHeight: 48,
    borderRadius: themeTokens.radius.pill,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    marginVertical: 4,
  },
  searchPillText: {
    fontSize: 14,
    fontWeight: '500',
  },
  greeting: {
    fontFamily: themeTokens.fonts.display,
    fontSize: 30,
    fontWeight: '700',
    letterSpacing: -0.5,
  },
  dateSubtitle: {
    marginTop: 4,
    fontSize: 14,
    fontWeight: '500',
  },
  reorderBtn: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: themeTokens.radius.pill,
    paddingHorizontal: 14,
  },
  headerActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  alarmShortcutPill: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: themeTokens.radius.pill,
    paddingHorizontal: 12,
  },
  alarmShortcutText: {
    fontSize: 12,
    fontWeight: '700',
  },
  reorderBtnActive: {
    backgroundColor: themeTokens.colors.accentOrange,
  },
  reorderBtnText: {
    fontSize: 12,
    fontWeight: '700',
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
    alignItems: 'center',
    justifyContent: 'center',
  },
  scopePillActive: {
    backgroundColor: themeTokens.colors.accentOrange,
  },
  scopeText: {
    fontSize: 13,
    fontWeight: '700',
  },
  pinnedSection: {
    gap: 6,
  },
  sectionLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  sectionLabel: {
    color: themeTokens.colors.inkSecondary,
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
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
    borderRadius: themeTokens.radius.pill,
    paddingHorizontal: 22,
  },
  emptyCtaText: {
    fontSize: 14,
    fontWeight: '700',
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
