import * as Haptics from 'expo-haptics';
import {
  CheckCircle2,
  CheckSquare,
  Flag,
  FolderInput,
  Tag,
  Trash2,
  X,
} from 'lucide-react-native';
import React, { useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { ProjectIcon } from '@/components/ui/ProjectIcon';
import type { ProjectRecord, TagRecord } from '@/db/types';
import { useAppTheme } from '@/hooks/use-app-theme';
import { taskRepo } from '@/repositories';
import { useUiStore } from '@/stores/ui-store';
import { themeTokens } from '@/theme/tokens';
import { PRIORITY_OPTIONS } from '@/utils/task-form';

type PickerSheetType = 'project' | 'priority' | 'tag' | null;

interface BulkActionBarProps {
  visibleTaskIds: string[];
  projects: ProjectRecord[];
  tags: TagRecord[];
  bottomOffset: number;
  onActionCompleted?: () => void;
}

export function BulkActionBar({
  visibleTaskIds,
  projects,
  tags,
  bottomOffset,
  onActionCompleted,
}: BulkActionBarProps) {
  const theme = useAppTheme();
  const selectionMode = useUiStore((s) => s.selectionMode);
  const selectedTaskIds = useUiStore((s) => s.selectedTaskIds);
  const selectAllTasks = useUiStore((s) => s.selectAllTasks);
  const clearSelection = useUiStore((s) => s.clearSelection);

  const [pickerSheet, setPickerSheet] = useState<PickerSheetType>(null);

  if (!selectionMode || selectedTaskIds.length === 0) {
    return null;
  }

  const finishAction = (feedback: 'success' | 'warning' = 'success') => {
    setPickerSheet(null);
    clearSelection();
    Haptics.notificationAsync(
      feedback === 'success'
        ? Haptics.NotificationFeedbackType.Success
        : Haptics.NotificationFeedbackType.Warning
    ).catch(() => {});
    onActionCompleted?.();
  };

  const handleBulkComplete = () => {
    taskRepo.bulkComplete(selectedTaskIds);
    finishAction('success');
  };

  const handleBulkMoveProject = (projectId: string) => {
    taskRepo.bulkMoveProject(selectedTaskIds, projectId);
    finishAction('success');
  };

  const handleBulkPriority = (priority: number) => {
    taskRepo.bulkSetPriority(selectedTaskIds, priority);
    finishAction('success');
  };

  const handleBulkAddTag = (tagId: string) => {
    taskRepo.bulkAddTag(selectedTaskIds, tagId);
    finishAction('success');
  };

  const handleBulkDelete = () => {
    Alert.alert(
      `Move ${selectedTaskIds.length} tasks to Trash?`,
      'You can restore them from Trash within 30 days.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Move to Trash',
          style: 'destructive',
          onPress: () => {
            taskRepo.bulkSoftDelete(selectedTaskIds);
            finishAction('warning');
          },
        },
      ]
    );
  };

  return (
    <>
      <View
        pointerEvents="box-none"
        style={[styles.wrapper, { bottom: bottomOffset }]}
      >
        <View
          style={[
            styles.bar,
            {
              backgroundColor: theme.colors.canvasDeep,
              borderColor: theme.colors.borderOnDark,
            },
          ]}
        >
          <View style={styles.topRow}>
            <Text style={[styles.countText, { color: theme.colors.inkOnDark }]}>
              {selectedTaskIds.length} selected
            </Text>
            <View style={styles.topActions}>
              <TouchableOpacity
                accessibilityLabel="Select all visible tasks"
                accessibilityRole="button"
                activeOpacity={0.8}
                onPress={() => selectAllTasks(visibleTaskIds)}
                style={[styles.smallBtn, { backgroundColor: theme.colors.olivePillDark }]}
              >
                <CheckSquare color={theme.colors.inkOnDark} size={13} strokeWidth={2.2} />
                <Text style={[styles.smallBtnText, { color: theme.colors.inkOnDark }]}>
                  All
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                accessibilityLabel="Cancel multi-select"
                accessibilityRole="button"
                activeOpacity={0.8}
                onPress={clearSelection}
                style={[styles.smallBtn, { backgroundColor: theme.colors.olivePillDark }]}
              >
                <X color={theme.colors.inkOnDark} size={14} strokeWidth={2.4} />
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.actionsRow}>
            <TouchableOpacity
              accessibilityLabel="Bulk complete selected tasks"
              accessibilityRole="button"
              activeOpacity={0.82}
              onPress={handleBulkComplete}
              style={[styles.actionBtn, { backgroundColor: theme.colors.accent }]}
            >
              <CheckCircle2 color={theme.colors.inkOnAccent} size={16} strokeWidth={2.2} />
              <Text style={[styles.actionText, { color: theme.colors.inkOnAccent }]}>
                Done
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              accessibilityLabel="Bulk move to project"
              accessibilityRole="button"
              activeOpacity={0.82}
              onPress={() => setPickerSheet('project')}
              style={[styles.actionBtn, { backgroundColor: theme.colors.olivePillDark }]}
            >
              <FolderInput color={theme.colors.inkOnDark} size={16} strokeWidth={2} />
              <Text style={[styles.actionText, { color: theme.colors.inkOnDark }]}>
                Move
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              accessibilityLabel="Bulk set priority"
              accessibilityRole="button"
              activeOpacity={0.82}
              onPress={() => setPickerSheet('priority')}
              style={[styles.actionBtn, { backgroundColor: theme.colors.olivePillDark }]}
            >
              <Flag color={theme.colors.inkOnDark} size={16} strokeWidth={2} />
              <Text style={[styles.actionText, { color: theme.colors.inkOnDark }]}>
                Priority
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              accessibilityLabel="Bulk add tag"
              accessibilityRole="button"
              activeOpacity={0.82}
              onPress={() => setPickerSheet('tag')}
              style={[styles.actionBtn, { backgroundColor: theme.colors.olivePillDark }]}
            >
              <Tag color={theme.colors.inkOnDark} size={16} strokeWidth={2} />
              <Text style={[styles.actionText, { color: theme.colors.inkOnDark }]}>
                Tag
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              accessibilityLabel="Bulk move to trash"
              accessibilityRole="button"
              activeOpacity={0.82}
              onPress={handleBulkDelete}
              style={[styles.iconDeleteBtn, { backgroundColor: theme.colors.danger }]}
            >
              <Trash2 color={theme.colors.inkOnDark} size={16} strokeWidth={2.2} />
            </TouchableOpacity>
          </View>
        </View>
      </View>

      <Modal
        animationType="fade"
        onRequestClose={() => setPickerSheet(null)}
        transparent
        visible={pickerSheet !== null}
      >
        <View style={styles.modalBackdrop}>
          <Pressable onPress={() => setPickerSheet(null)} style={styles.dismissArea} />
          <View
            style={[
              styles.modalSheet,
              { backgroundColor: theme.colors.canvasPrimary },
            ]}
          >
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: theme.colors.inkPrimary }]}>
                {pickerSheet === 'project'
                  ? 'Move to Project'
                  : pickerSheet === 'priority'
                    ? 'Set Priority'
                    : 'Add Tag'}
              </Text>
              <TouchableOpacity
                accessibilityLabel="Close picker"
                accessibilityRole="button"
                activeOpacity={0.8}
                onPress={() => setPickerSheet(null)}
                style={[styles.closeBtn, { backgroundColor: theme.colors.sandPill }]}
              >
                <X color={theme.colors.inkPrimary} size={18} strokeWidth={2.2} />
              </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={styles.modalOptions}>
              {pickerSheet === 'project'
                ? projects.map((proj) => (
                    <TouchableOpacity
                      accessibilityLabel={`Move to ${proj.name}`}
                      accessibilityRole="button"
                      activeOpacity={0.82}
                      key={proj.id}
                      onPress={() => handleBulkMoveProject(proj.id)}
                      style={[
                        styles.optionRow,
                        {
                          backgroundColor: theme.colors.cardCream,
                          borderColor: theme.colors.borderWarm,
                        },
                      ]}
                    >
                      <ProjectIcon color={proj.color} name={proj.icon} size={18} />
                      <Text style={[styles.optionText, { color: theme.colors.inkPrimary }]}>
                        {proj.name}
                      </Text>
                    </TouchableOpacity>
                  ))
                : null}

              {pickerSheet === 'priority'
                ? PRIORITY_OPTIONS.map((opt) => (
                    <TouchableOpacity
                      accessibilityLabel={`Set priority ${opt.label}`}
                      accessibilityRole="button"
                      activeOpacity={0.82}
                      key={opt.value}
                      onPress={() => handleBulkPriority(opt.value)}
                      style={[
                        styles.optionRow,
                        {
                          backgroundColor: theme.colors.cardCream,
                          borderColor: theme.colors.borderWarm,
                        },
                      ]}
                    >
                      <Flag color={opt.color} size={18} strokeWidth={2.2} />
                      <Text style={[styles.optionText, { color: theme.colors.inkPrimary }]}>
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  ))
                : null}

              {pickerSheet === 'tag' ? (
                tags.length === 0 ? (
                  <Text style={[styles.emptyTags, { color: theme.colors.inkSecondary }]}>
                    No tags created yet. Create tags from Workspace → Projects & Tags.
                  </Text>
                ) : (
                  tags.map((tag) => (
                    <TouchableOpacity
                      accessibilityLabel={`Add tag ${tag.name}`}
                      accessibilityRole="button"
                      activeOpacity={0.82}
                      key={tag.id}
                      onPress={() => handleBulkAddTag(tag.id)}
                      style={[
                        styles.optionRow,
                        {
                          backgroundColor: theme.colors.cardCream,
                          borderColor: theme.colors.borderWarm,
                        },
                      ]}
                    >
                      <Tag color={tag.color} size={18} strokeWidth={2.2} />
                      <Text style={[styles.optionText, { color: theme.colors.inkPrimary }]}>
                        {tag.name}
                      </Text>
                    </TouchableOpacity>
                  ))
                )
              ) : null}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: themeTokens.spacing.screenHorizontal,
    right: themeTokens.spacing.screenHorizontal,
    alignItems: 'center',
    zIndex: 50,
  },
  bar: {
    width: '100%',
    maxWidth: 420,
    borderRadius: themeTokens.radius.card,
    borderWidth: 1,
    padding: 12,
    gap: 10,
    shadowColor: '#121510',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.3,
    shadowRadius: 16,
    elevation: 12,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  countText: {
    fontSize: 13,
    fontWeight: '700',
  },
  topActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  smallBtn: {
    minHeight: 32,
    borderRadius: themeTokens.radius.pill,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  smallBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  actionBtn: {
    flex: 1,
    minHeight: 42,
    borderRadius: themeTokens.radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 6,
  },
  actionText: {
    fontSize: 11,
    fontWeight: '700',
  },
  iconDeleteBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(18, 21, 16, 0.55)',
    justifyContent: 'flex-end',
  },
  dismissArea: {
    flex: 1,
  },
  modalSheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 32,
    maxHeight: '65%',
    gap: 14,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modalTitle: {
    fontFamily: themeTokens.fonts.display,
    fontSize: 20,
    fontWeight: '700',
  },
  closeBtn: {
    width: themeTokens.touchTargetMin,
    height: themeTokens.touchTargetMin,
    borderRadius: themeTokens.radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalOptions: {
    gap: 8,
  },
  optionRow: {
    minHeight: themeTokens.touchTargetMin,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: themeTokens.radius.tile,
    borderWidth: 1,
    paddingHorizontal: 16,
  },
  optionText: {
    fontSize: 15,
    fontWeight: '600',
  },
  emptyTags: {
    fontSize: 13,
    textAlign: 'center',
    paddingVertical: 16,
  },
});
