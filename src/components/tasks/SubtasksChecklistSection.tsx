import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import {
  Check,
  CheckSquare,
  ChevronRight,
  GitBranch,
  Plus,
  Trash2,
} from 'lucide-react-native';
import React, { useState } from 'react';
import {
  Alert,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import type { ChecklistItemRecord, TaskRecord } from '@/db/types';
import { checklistRepo, taskRepo } from '@/repositories';
import { themeTokens } from '@/theme/tokens';
import { MAX_CHECKLIST_ITEM_LENGTH } from '@/utils/organization';
import { shouldPromptParentCompletion } from '@/utils/task-sections';

interface SubtasksChecklistSectionProps {
  task: TaskRecord;
  subtasks: TaskRecord[];
  checklist: ChecklistItemRecord[];
  subtaskProgress: { done: number; total: number };
  checklistProgress: { done: number; total: number };
}

export function SubtasksChecklistSection({
  task,
  subtasks,
  checklist,
  subtaskProgress,
  checklistProgress,
}: SubtasksChecklistSectionProps) {
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');
  const [newChecklistText, setNewChecklistText] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isSubtask = task.parentId !== null;

  const handleAddSubtask = () => {
    const trimmed = newSubtaskTitle.trim();
    if (!trimmed) return;
    try {
      setErrorMsg(null);
      taskRepo.create({
        title: trimmed,
        parentId: task.id,
        projectId: task.projectId,
      });
      setNewSubtaskTitle('');
      Haptics.selectionAsync().catch(() => {});
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not add subtask');
    }
  };

  const handleToggleSubtask = (subtask: TaskRecord) => {
    const updated = taskRepo.toggleDone(subtask.id);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});

    if (updated.status === 'done') {
      const progress = taskRepo.getSubtaskProgress(task.id);
      if (shouldPromptParentCompletion(task.status, progress.done, progress.total)) {
        Alert.alert(
          'All subtasks complete',
          `Mark "${task.title}" as completed too?`,
          [
            { text: 'Keep Open', style: 'cancel' },
            {
              text: 'Complete Task',
              onPress: () => {
                taskRepo.toggleDone(task.id);
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
              },
            },
          ]
        );
      }
    }
  };

  const handleDeleteSubtask = (subtask: TaskRecord) => {
    taskRepo.softDelete(subtask.id);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
  };

  const handleAddChecklistItem = () => {
    const trimmed = newChecklistText.trim();
    if (!trimmed) return;
    try {
      setErrorMsg(null);
      checklistRepo.create({
        taskId: task.id,
        text: trimmed,
      });
      setNewChecklistText('');
      Haptics.selectionAsync().catch(() => {});
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not add checklist item');
    }
  };

  const handleToggleChecklist = (item: ChecklistItemRecord) => {
    checklistRepo.toggleDone(item.id);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  };

  const handleDeleteChecklist = (item: ChecklistItemRecord) => {
    checklistRepo.softDelete(item.id);
    Haptics.selectionAsync().catch(() => {});
  };

  return (
    <View style={styles.container}>
      {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

      {!isSubtask ? (
        <SurfaceCard style={styles.card} tone="cream">
          <View style={styles.headerRow}>
            <View style={styles.headerLeft}>
              <GitBranch color={themeTokens.colors.inkPrimary} size={16} strokeWidth={2.2} />
              <Text style={styles.sectionTitle}>Subtasks</Text>
            </View>
            <View style={styles.progressPill}>
              <Text style={styles.progressText}>
                {subtaskProgress.done}/{subtaskProgress.total}
              </Text>
            </View>
          </View>

          {subtasks.length > 0 ? (
            <View style={styles.itemsList}>
              {subtasks.map((sub) => {
                const subDone = sub.status === 'done';
                return (
                  <View key={sub.id} style={styles.itemRow}>
                    <Pressable
                      accessibilityRole="checkbox"
                      accessibilityLabel={`Toggle subtask ${sub.title}`}
                      accessibilityState={{ checked: subDone }}
                      onPress={() => handleToggleSubtask(sub)}
                      style={styles.checkHit}
                    >
                      <View style={[styles.checkCircle, subDone && styles.checkCircleDone]}>
                        {subDone ? (
                          <Check color={themeTokens.colors.inkOnDark} size={12} strokeWidth={2.6} />
                        ) : null}
                      </View>
                    </Pressable>

                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel={`Open subtask ${sub.title}`}
                      activeOpacity={0.8}
                      onPress={() => router.push({ pathname: '/task/[id]', params: { id: sub.id } })}
                      style={styles.itemTextBtn}
                    >
                      <Text
                        numberOfLines={2}
                        style={[styles.itemText, subDone && styles.itemTextDone]}
                      >
                        {sub.title}
                      </Text>
                      <ChevronRight color={themeTokens.colors.inkSecondary} size={16} />
                    </TouchableOpacity>

                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel={`Delete subtask ${sub.title}`}
                      activeOpacity={0.8}
                      onPress={() => handleDeleteSubtask(sub)}
                      style={styles.iconActionBtn}
                    >
                      <Trash2 color={themeTokens.colors.danger} size={15} strokeWidth={2} />
                    </TouchableOpacity>
                  </View>
                );
              })}
            </View>
          ) : (
            <Text style={styles.emptyHint}>
              Break this task into smaller tracked subtasks (up to 2 levels).
            </Text>
          )}

          <View style={styles.inputRow}>
            <TextInput
              accessibilityLabel="New subtask title"
              placeholder="Add a subtask..."
              placeholderTextColor={themeTokens.colors.inkSecondary}
              value={newSubtaskTitle}
              onChangeText={setNewSubtaskTitle}
              onSubmitEditing={handleAddSubtask}
              returnKeyType="done"
              style={styles.inlineInput}
            />
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Add subtask"
              activeOpacity={0.85}
              onPress={handleAddSubtask}
              style={styles.addBtn}
            >
              <Plus color={themeTokens.colors.inkPrimary} size={18} strokeWidth={2.4} />
            </TouchableOpacity>
          </View>
        </SurfaceCard>
      ) : (
        <View style={styles.subtaskNotice}>
          <Text style={styles.subtaskNoticeText}>
            This is a Level-2 subtask. Further subtask nesting is limited to 2 levels; you can still add checklist items below.
          </Text>
        </View>
      )}

      <SurfaceCard style={styles.card} tone="cream">
        <View style={styles.headerRow}>
          <View style={styles.headerLeft}>
            <CheckSquare color={themeTokens.colors.inkPrimary} size={16} strokeWidth={2.2} />
            <Text style={styles.sectionTitle}>Checklist</Text>
          </View>
          <View style={styles.progressPill}>
            <Text style={styles.progressText}>
              {checklistProgress.done}/{checklistProgress.total}
            </Text>
          </View>
        </View>

        {checklist.length > 0 ? (
          <View style={styles.itemsList}>
            {checklist.map((item) => (
              <View key={item.id} style={styles.itemRow}>
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityLabel={`Toggle checklist item ${item.text}`}
                  accessibilityState={{ checked: item.isDone }}
                  onPress={() => handleToggleChecklist(item)}
                  style={styles.checkHit}
                >
                  <View style={[styles.checkSquare, item.isDone && styles.checkCircleDone]}>
                    {item.isDone ? (
                      <Check color={themeTokens.colors.inkOnDark} size={12} strokeWidth={2.6} />
                    ) : null}
                  </View>
                </Pressable>

                <Text
                  numberOfLines={2}
                  style={[styles.checklistText, item.isDone && styles.itemTextDone]}
                >
                  {item.text}
                </Text>

                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={`Delete checklist item ${item.text}`}
                  activeOpacity={0.8}
                  onPress={() => handleDeleteChecklist(item)}
                  style={styles.iconActionBtn}
                >
                  <Trash2 color={themeTokens.colors.danger} size={15} strokeWidth={2} />
                </TouchableOpacity>
              </View>
            ))}
          </View>
        ) : (
          <Text style={styles.emptyHint}>Add quick check-off steps inside this task.</Text>
        )}

        <View style={styles.inputRow}>
          <TextInput
            accessibilityLabel="New checklist item"
            placeholder="Add checklist item..."
            placeholderTextColor={themeTokens.colors.inkSecondary}
            maxLength={MAX_CHECKLIST_ITEM_LENGTH}
            value={newChecklistText}
            onChangeText={setNewChecklistText}
            onSubmitEditing={handleAddChecklistItem}
            returnKeyType="done"
            style={styles.inlineInput}
          />
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Add checklist item"
            activeOpacity={0.85}
            onPress={handleAddChecklistItem}
            style={styles.addBtn}
          >
            <Plus color={themeTokens.colors.inkPrimary} size={18} strokeWidth={2.4} />
          </TouchableOpacity>
        </View>
      </SurfaceCard>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: themeTokens.spacing.screenHorizontal,
    paddingBottom: 40,
    gap: 16,
  },
  errorText: {
    color: themeTokens.colors.danger,
    fontSize: 12,
    fontWeight: '600',
  },
  card: {
    borderWidth: 1,
    borderColor: themeTokens.colors.borderWarm,
    padding: 16,
    gap: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sectionTitle: {
    fontFamily: themeTokens.fonts.display,
    color: themeTokens.colors.inkPrimary,
    fontSize: 17,
    fontWeight: '700',
  },
  progressPill: {
    backgroundColor: themeTokens.colors.sandPill,
    borderRadius: themeTokens.radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  progressText: {
    color: themeTokens.colors.inkPrimary,
    fontSize: 12,
    fontWeight: '700',
  },
  itemsList: {
    gap: 4,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 46,
    gap: 6,
  },
  checkHit: {
    width: 40,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: themeTokens.colors.canvasDeep,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkSquare: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: themeTokens.colors.canvasDeep,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkCircleDone: {
    backgroundColor: themeTokens.colors.canvasDeep,
    borderColor: themeTokens.colors.canvasDeep,
  },
  itemTextBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
    gap: 8,
  },
  itemText: {
    flex: 1,
    color: themeTokens.colors.inkPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  checklistText: {
    flex: 1,
    color: themeTokens.colors.inkPrimary,
    fontSize: 14,
    fontWeight: '500',
  },
  itemTextDone: {
    textDecorationLine: 'line-through',
    color: themeTokens.colors.inkSecondary,
  },
  iconActionBtn: {
    width: 40,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyHint: {
    color: themeTokens.colors.inkSecondary,
    fontSize: 13,
    lineHeight: 19,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  inlineInput: {
    flex: 1,
    minHeight: 46,
    backgroundColor: themeTokens.colors.canvasCream,
    borderWidth: 1,
    borderColor: themeTokens.colors.borderWarm,
    borderRadius: themeTokens.radius.pill,
    paddingHorizontal: 14,
    color: themeTokens.colors.inkPrimary,
    fontSize: 14,
  },
  addBtn: {
    width: 46,
    height: 46,
    borderRadius: themeTokens.radius.pill,
    backgroundColor: themeTokens.colors.accentOrange,
    alignItems: 'center',
    justifyContent: 'center',
  },
  subtaskNotice: {
    backgroundColor: themeTokens.colors.sandPill,
    borderRadius: themeTokens.radius.tile,
    padding: 12,
  },
  subtaskNoticeText: {
    color: themeTokens.colors.inkSecondary,
    fontSize: 12,
    lineHeight: 18,
  },
});
