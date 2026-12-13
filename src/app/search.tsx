import * as Haptics from 'expo-haptics';
import { router, useFocusEffect } from 'expo-router';
import {
  Bookmark,
  ChevronLeft,
  FilterX,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react-native';
import React, { useCallback, useMemo, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TaskActionSheet } from '@/components/tasks/TaskActionSheet';
import { TaskCard } from '@/components/tasks/TaskCard';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import { UndoSnackbar } from '@/components/ui/UndoSnackbar';
import type { TaskRecord } from '@/db/types';
import { useAppTheme } from '@/hooks/use-app-theme';
import { useProjects, useTags, useTaskBadgesMap } from '@/hooks/use-organization';
import { useStatusBarStyle } from '@/hooks/use-status-bar';
import { searchRepo, settingsRepo, taskRepo } from '@/repositories';
import { notificationRuntime } from '@/services/notification-runtime';
import { widgetRuntime } from '@/services/widget-runtime';
import { useThemeStore } from '@/stores/theme-store';
import { useUiStore } from '@/stores/ui-store';
import { themeTokens } from '@/theme/tokens';
import {
  DEFAULT_TASK_SEARCH_FILTER,
  hasActiveFilterCriteria,
  MAX_SMART_LIST_NAME_LENGTH,
  type DateRangeFilter,
  type SmartListRecord,
  type StatusFilter,
  type TaskSearchFilter,
} from '@/utils/search-filter';

const DATE_CHIPS: { key: DateRangeFilter; label: string }[] = [
  { key: 'any', label: 'Any Date' },
  { key: 'today', label: 'Today' },
  { key: 'overdue', label: 'Overdue' },
  { key: 'upcoming7', label: 'Next 7d' },
  { key: 'upcoming30', label: 'Next 30d' },
  { key: 'nodate', label: 'No Date' },
];

const STATUS_CHIPS: { key: StatusFilter; label: string }[] = [
  { key: 'todo', label: 'Open' },
  { key: 'done', label: 'Completed' },
  { key: 'all', label: 'All' },
];

const PRIORITY_CHIPS = [
  { value: 3, label: 'High' },
  { value: 2, label: 'Medium' },
  { value: 1, label: 'Low' },
  { value: 0, label: 'None' },
] as const;

export default function SearchScreen() {
  const theme = useAppTheme();
  useStatusBarStyle(theme.statusBarPrimary);

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [filter, setFilter] = useState<TaskSearchFilter>({
    ...DEFAULT_TASK_SEARCH_FILTER,
  });
  const [showSaveSmartList, setShowSaveSmartList] = useState(false);
  const [smartListName, setSmartListName] = useState('');
  const [smartListError, setSmartListError] = useState<string | null>(null);
  const [actionTask, setActionTask] = useState<TaskRecord | null>(null);

  const smartLists = useThemeStore((s) => s.smartLists);
  const setSmartLists = useThemeStore((s) => s.setSmartLists);
  const showUndoDelete = useUiStore((s) => s.showUndoDelete);

  const { active: projects } = useProjects();
  const tags = useTags();
  const badgesMap = useTaskBadgesMap();

  useFocusEffect(
    useCallback(() => {
      setNowMs(Date.now());
    }, [])
  );

  // badgesMap updates reactively via useLiveQuery whenever SQLite tasks change
  const searchOutcome = useMemo(
    () => searchRepo.searchTasks(filter, nowMs),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [filter, nowMs, badgesMap]
  );

  const activeFiltersExist = hasActiveFilterCriteria(filter);

  const togglePriority = (p: number) => {
    setFilter((prev) => ({
      ...prev,
      priorities: prev.priorities.includes(p)
        ? prev.priorities.filter((v) => v !== p)
        : [...prev.priorities, p],
    }));
  };

  const toggleTag = (tagId: string) => {
    setFilter((prev) => ({
      ...prev,
      tagIds: prev.tagIds.includes(tagId)
        ? prev.tagIds.filter((id) => id !== tagId)
        : [...prev.tagIds, tagId],
    }));
  };

  const handleResetFilters = () => {
    setFilter({ ...DEFAULT_TASK_SEARCH_FILTER });
    setShowSaveSmartList(false);
    setSmartListError(null);
  };

  const handleSaveSmartList = () => {
    const trimmed = smartListName.trim();
    if (!trimmed) {
      setSmartListError('Enter a name for this Smart List');
      return;
    }
    try {
      setSmartListError(null);
      settingsRepo.saveSmartList({ name: trimmed, filter });
      setSmartLists(settingsRepo.listSmartLists());
      setSmartListName('');
      setShowSaveSmartList(false);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch (err) {
      setSmartListError(err instanceof Error ? err.message : 'Could not save Smart List');
    }
  };

  const handleApplySmartList = (item: SmartListRecord) => {
    setFilter({ ...item.filter });
    Haptics.selectionAsync().catch(() => {});
  };

  const handleDeleteSmartList = (item: SmartListRecord) => {
    Alert.alert(`Delete "${item.name}"?`, 'Remove this saved Smart List?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          settingsRepo.deleteSmartList(item.id);
          setSmartLists(settingsRepo.listSmartLists());
          Haptics.selectionAsync().catch(() => {});
        },
      },
    ]);
  };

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

  return (
    <ScreenBackground variant="cream">
      <SafeAreaView edges={['top']} style={styles.safe}>
        <View style={styles.header}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Go back"
            activeOpacity={0.8}
            onPress={() => router.back()}
            style={[styles.backBtn, { borderColor: theme.colors.inkPrimary }]}
          >
            <ChevronLeft color={theme.colors.inkPrimary} size={22} strokeWidth={2} />
          </TouchableOpacity>

          <View
            style={[
              styles.searchInputBox,
              {
                backgroundColor: theme.colors.cardCream,
                borderColor: theme.colors.borderWarm,
              },
            ]}
          >
            <Search color={theme.colors.inkSecondary} size={18} strokeWidth={2} />
            <TextInput
              accessibilityLabel="Search tasks"
              autoFocus
              placeholder="Search title or notes..."
              placeholderTextColor={theme.colors.inkSecondary}
              returnKeyType="search"
              value={filter.query}
              onChangeText={(text) => setFilter((prev) => ({ ...prev, query: text }))}
              style={[styles.searchInput, { color: theme.colors.inkPrimary }]}
            />
            {filter.query.length > 0 ? (
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Clear search query"
                activeOpacity={0.8}
                onPress={() => setFilter((prev) => ({ ...prev, query: '' }))}
                style={styles.clearBtn}
              >
                <X color={theme.colors.inkSecondary} size={16} strokeWidth={2.2} />
              </TouchableOpacity>
            ) : null}
          </View>
        </View>

        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {smartLists.length > 0 ? (
            <View style={styles.block}>
              <View style={styles.labelRow}>
                <Sparkles color={theme.colors.inkSecondary} size={13} strokeWidth={2.2} />
                <Text style={[styles.sectionLabel, { color: theme.colors.inkSecondary }]}>
                  Smart Lists
                </Text>
              </View>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chipRow}
              >
                {smartLists.map((item) => (
                  <View
                    key={item.id}
                    style={[styles.smartListPill, { backgroundColor: theme.colors.olivePillDark }]}
                  >
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel={`Apply ${item.name} smart list`}
                      activeOpacity={0.82}
                      onPress={() => handleApplySmartList(item)}
                      style={styles.smartListTap}
                    >
                      <Bookmark color={theme.colors.inkOnDark} size={13} strokeWidth={2.2} />
                      <Text style={[styles.smartListText, { color: theme.colors.inkOnDark }]}>
                        {item.name}
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel={`Delete ${item.name} smart list`}
                      activeOpacity={0.8}
                      onPress={() => handleDeleteSmartList(item)}
                      style={styles.smartListDeleteBtn}
                    >
                      <Trash2 color={theme.colors.inkOnDarkMuted} size={13} strokeWidth={2} />
                    </TouchableOpacity>
                  </View>
                ))}
              </ScrollView>
            </View>
          ) : null}

          <View style={styles.block}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipRow}
            >
              {STATUS_CHIPS.map((chip) => {
                const active = filter.status === chip.key;
                return (
                  <Pressable
                    key={chip.key}
                    accessibilityRole="radio"
                    accessibilityLabel={`Status ${chip.label}`}
                    accessibilityState={{ selected: active }}
                    onPress={() => setFilter((prev) => ({ ...prev, status: chip.key }))}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active
                          ? theme.colors.accent
                          : theme.colors.sandPill,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        {
                          color: active
                            ? theme.colors.inkOnAccent
                            : theme.colors.inkPrimary,
                        },
                      ]}
                    >
                      {chip.label}
                    </Text>
                  </Pressable>
                );
              })}

              {DATE_CHIPS.map((chip) => {
                const active = filter.dateRange === chip.key;
                return (
                  <Pressable
                    key={chip.key}
                    accessibilityRole="radio"
                    accessibilityLabel={`Date filter ${chip.label}`}
                    accessibilityState={{ selected: active }}
                    onPress={() => setFilter((prev) => ({ ...prev, dateRange: chip.key }))}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active
                          ? theme.colors.olivePillDark
                          : theme.colors.sandPill,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        {
                          color: active
                            ? theme.colors.inkOnDark
                            : theme.colors.inkPrimary,
                        },
                      ]}
                    >
                      {chip.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipRow}
            >
              {PRIORITY_CHIPS.map((chip) => {
                const active = filter.priorities.includes(chip.value);
                return (
                  <Pressable
                    key={chip.value}
                    accessibilityRole="checkbox"
                    accessibilityLabel={`Priority P${chip.value} ${chip.label}`}
                    accessibilityState={{ checked: active }}
                    onPress={() => togglePriority(chip.value)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active
                          ? theme.colors.accent
                          : theme.colors.sandPill,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        {
                          color: active
                            ? theme.colors.inkOnAccent
                            : theme.colors.inkPrimary,
                        },
                      ]}
                    >
                      P{chip.value} · {chip.label}
                    </Text>
                  </Pressable>
                );
              })}

              <Pressable
                accessibilityRole="checkbox"
                accessibilityLabel="Has reminder filter"
                accessibilityState={{ checked: filter.hasReminder === true }}
                onPress={() =>
                  setFilter((prev) => ({
                    ...prev,
                    hasReminder: prev.hasReminder === true ? null : true,
                  }))
                }
                style={[
                  styles.chip,
                  {
                    backgroundColor:
                      filter.hasReminder === true
                        ? theme.colors.olivePillDark
                        : theme.colors.sandPill,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.chipText,
                    {
                      color:
                        filter.hasReminder === true
                          ? theme.colors.inkOnDark
                          : theme.colors.inkPrimary,
                    },
                  ]}
                >
                  Has Reminder
                </Text>
              </Pressable>
            </ScrollView>

            {projects.length > 0 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chipRow}
              >
                {projects.map((proj) => {
                  const active = filter.projectId === proj.id;
                  return (
                    <Pressable
                      key={proj.id}
                      accessibilityRole="checkbox"
                      accessibilityLabel={`Project ${proj.name}`}
                      accessibilityState={{ checked: active }}
                      onPress={() =>
                        setFilter((prev) => ({
                          ...prev,
                          projectId: prev.projectId === proj.id ? null : proj.id,
                        }))
                      }
                      style={[
                        styles.chip,
                        {
                          backgroundColor: active
                            ? theme.colors.olivePillDark
                            : theme.colors.sandPill,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          {
                            color: active
                              ? theme.colors.inkOnDark
                              : theme.colors.inkPrimary,
                          },
                        ]}
                      >
                        #{proj.name}
                      </Text>
                    </Pressable>
                  );
                })}

                {tags.map((tag) => {
                  const active = filter.tagIds.includes(tag.id);
                  return (
                    <Pressable
                      key={tag.id}
                      accessibilityRole="checkbox"
                      accessibilityLabel={`Tag ${tag.name}`}
                      accessibilityState={{ checked: active }}
                      onPress={() => toggleTag(tag.id)}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: active
                            ? theme.colors.olivePillDark
                            : theme.colors.sandPill,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          {
                            color: active
                              ? theme.colors.inkOnDark
                              : theme.colors.inkPrimary,
                        },
                      ]}
                    >
                      @{tag.name}
                    </Text>
                  </Pressable>
                );
              })}
              </ScrollView>
            ) : null}

            {activeFiltersExist ? (
              <View style={styles.filterActionsRow}>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Save current filter as Smart List"
                  activeOpacity={0.82}
                  onPress={() => setShowSaveSmartList((v) => !v)}
                  style={[styles.actionChip, { backgroundColor: theme.colors.accent }]}
                >
                  <Bookmark color={theme.colors.inkOnAccent} size={14} strokeWidth={2.2} />
                  <Text style={[styles.chipText, { color: theme.colors.inkOnAccent }]}>
                    Save Smart List
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Clear all filters"
                  activeOpacity={0.82}
                  onPress={handleResetFilters}
                  style={[styles.actionChip, { backgroundColor: theme.colors.sandPill }]}
                >
                  <FilterX color={theme.colors.inkPrimary} size={14} strokeWidth={2.2} />
                  <Text style={[styles.chipText, { color: theme.colors.inkPrimary }]}>
                    Reset
                  </Text>
                </TouchableOpacity>
              </View>
            ) : null}

            {showSaveSmartList ? (
              <SurfaceCard
                tone="cream"
                style={[styles.saveBox, { borderColor: theme.colors.borderWarm }]}
              >
                <TextInput
                  accessibilityLabel="Smart List name"
                  placeholder="Smart List name (e.g. Exam Urgent)"
                  placeholderTextColor={theme.colors.inkSecondary}
                  value={smartListName}
                  onChangeText={setSmartListName}
                  onSubmitEditing={handleSaveSmartList}
                  maxLength={MAX_SMART_LIST_NAME_LENGTH}
                  style={[
                    styles.saveInput,
                    {
                      backgroundColor: theme.colors.canvasPrimary,
                      borderColor: theme.colors.borderWarm,
                      color: theme.colors.inkPrimary,
                    },
                  ]}
                />
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Confirm save Smart List"
                  activeOpacity={0.85}
                  onPress={handleSaveSmartList}
                  style={[styles.saveConfirmBtn, { backgroundColor: theme.colors.accent }]}
                >
                  <Text style={[styles.chipText, { color: theme.colors.inkOnAccent }]}>
                    Save
                  </Text>
                </TouchableOpacity>
              </SurfaceCard>
            ) : null}
            {smartListError ? (
              <Text style={[styles.errorText, { color: theme.colors.danger }]}>
                {smartListError}
              </Text>
            ) : null}
          </View>

          <View style={styles.resultsHeader}>
            <Text style={[styles.sectionLabel, { color: theme.colors.inkSecondary }]}>
              {searchOutcome.tasks.length}{' '}
              {searchOutcome.tasks.length === 1 ? 'result' : 'results'}
              {searchOutcome.usedFts5 ? ' · FTS5' : ''}
            </Text>
          </View>

          {searchOutcome.tasks.length === 0 ? (
            <SurfaceCard
              tone="cream"
              style={[styles.emptyCard, { borderColor: theme.colors.borderWarm }]}
            >
              <Text style={[styles.emptyTitle, { color: theme.colors.inkPrimary }]}>
                No matching tasks
              </Text>
              <Text style={[styles.emptySub, { color: theme.colors.inkSecondary }]}>
                Try another keyword or clear one of the active filter chips above.
              </Text>
            </SurfaceCard>
          ) : (
            searchOutcome.tasks.map((task) => (
              <TaskCard
                key={task.id}
                task={task}
                referenceMs={nowMs}
                badges={badgesMap.get(task.id)}
                onPress={handleOpenTask}
                onLongPress={setActionTask}
                onToggleDone={handleToggleDone}
                onDelete={handleDelete}
              />
            ))
          )}
        </ScrollView>

        <UndoSnackbar />

        <TaskActionSheet
          task={actionTask}
          projects={projects}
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
    gap: 10,
    paddingHorizontal: themeTokens.spacing.screenHorizontal,
    paddingVertical: themeTokens.spacing.md,
  },
  backBtn: {
    width: themeTokens.touchTargetMin,
    height: themeTokens.touchTargetMin,
    borderRadius: themeTokens.radius.pill,
    borderWidth: 1.2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchInputBox: {
    flex: 1,
    minHeight: themeTokens.touchTargetMin,
    borderRadius: themeTokens.radius.pill,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 14,
    paddingRight: 8,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    fontWeight: '500',
    paddingVertical: 10,
  },
  clearBtn: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    paddingHorizontal: themeTokens.spacing.screenHorizontal,
    paddingBottom: 96,
    gap: 14,
  },
  block: {
    gap: 10,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  chipRow: {
    flexDirection: 'row',
    gap: 8,
  },
  chip: {
    minHeight: 38,
    borderRadius: themeTokens.radius.pill,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  smartListPill: {
    minHeight: 40,
    borderRadius: themeTokens.radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 12,
    paddingRight: 6,
    gap: 6,
  },
  smartListTap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 8,
  },
  smartListText: {
    fontSize: 12,
    fontWeight: '700',
  },
  smartListDeleteBtn: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterActionsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  actionChip: {
    minHeight: 40,
    borderRadius: themeTokens.radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
  },
  saveBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderWidth: 1,
  },
  saveInput: {
    flex: 1,
    minHeight: 44,
    borderRadius: themeTokens.radius.pill,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 14,
  },
  saveConfirmBtn: {
    minHeight: 44,
    borderRadius: themeTokens.radius.pill,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorText: {
    fontSize: 12,
    fontWeight: '600',
  },
  resultsHeader: {
    marginTop: 4,
  },
  emptyCard: {
    alignItems: 'center',
    borderWidth: 1,
    paddingVertical: 28,
    gap: 6,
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
});
