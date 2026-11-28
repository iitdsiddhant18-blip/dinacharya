import * as Haptics from 'expo-haptics';
import {
  CheckCircle2,
  CheckSquare,
  FolderInput,
  Pencil,
  Pin,
  PinOff,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react-native';
import React from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { ProjectIcon } from '@/components/ui/ProjectIcon';
import type { ProjectRecord, TaskRecord } from '@/db/types';
import { useAppTheme } from '@/hooks/use-app-theme';
import { themeTokens } from '@/theme/tokens';

interface TaskActionSheetProps {
  task: TaskRecord | null;
  projects: ProjectRecord[];
  onClose: () => void;
  onTogglePin: (task: TaskRecord) => void;
  onToggleDone: (task: TaskRecord) => void;
  onMoveProject: (task: TaskRecord, projectId: string) => void;
  onEdit: (task: TaskRecord) => void;
  onDelete: (task: TaskRecord) => void;
  onSelectMultiple?: (task: TaskRecord) => void;
}

export function TaskActionSheet({
  task,
  projects,
  onClose,
  onTogglePin,
  onToggleDone,
  onMoveProject,
  onEdit,
  onDelete,
  onSelectMultiple,
}: TaskActionSheetProps) {
  const theme = useAppTheme();

  if (!task) {
    return null;
  }

  const isDone = task.status === 'done';

  const runAction = (fn: () => void) => {
    Haptics.selectionAsync().catch(() => {});
    onClose();
    fn();
  };

  return (
    <Modal animationType="fade" onRequestClose={onClose} transparent visible>
      <View style={styles.backdrop}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close quick actions"
          onPress={onClose}
          style={styles.backdropDismiss}
        />
        <View style={[styles.sheet, { backgroundColor: theme.colors.canvasPrimary }]}>
          <View style={styles.sheetHeader}>
            <Text numberOfLines={2} style={[styles.sheetTitle, { color: theme.colors.inkPrimary }]}>
              {task.title}
            </Text>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Close menu"
              activeOpacity={0.8}
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: theme.colors.sandPill }]}
            >
              <X color={theme.colors.inkPrimary} size={18} strokeWidth={2.2} />
            </TouchableOpacity>
          </View>

          <View style={styles.actionsList}>
            {onSelectMultiple ? (
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Select multiple tasks"
                activeOpacity={0.82}
                onPress={() => runAction(() => onSelectMultiple(task))}
                style={[
                  styles.actionRow,
                  {
                    backgroundColor: theme.colors.cardCream,
                    borderColor: theme.colors.borderWarm,
                  },
                ]}
              >
                <CheckSquare color={theme.colors.inkPrimary} size={18} strokeWidth={2} />
                <Text style={[styles.actionText, { color: theme.colors.inkPrimary }]}>
                  Select multiple
                </Text>
              </TouchableOpacity>
            ) : null}

            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={task.isPinned ? 'Unpin task' : 'Pin task'}
              activeOpacity={0.82}
              onPress={() => runAction(() => onTogglePin(task))}
              style={[
                styles.actionRow,
                {
                  backgroundColor: theme.colors.cardCream,
                  borderColor: theme.colors.borderWarm,
                },
              ]}
            >
              {task.isPinned ? (
                <PinOff color={theme.colors.inkPrimary} size={18} strokeWidth={2} />
              ) : (
                <Pin color={theme.colors.inkPrimary} size={18} strokeWidth={2} />
              )}
              <Text style={[styles.actionText, { color: theme.colors.inkPrimary }]}>
                {task.isPinned ? 'Unpin from top' : 'Pin to top'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={isDone ? 'Reopen task' : 'Mark task as done'}
              activeOpacity={0.82}
              onPress={() => runAction(() => onToggleDone(task))}
              style={[
                styles.actionRow,
                {
                  backgroundColor: theme.colors.cardCream,
                  borderColor: theme.colors.borderWarm,
                },
              ]}
            >
              {isDone ? (
                <RotateCcw color={theme.colors.inkPrimary} size={18} strokeWidth={2} />
              ) : (
                <CheckCircle2 color={theme.colors.inkPrimary} size={18} strokeWidth={2} />
              )}
              <Text style={[styles.actionText, { color: theme.colors.inkPrimary }]}>
                {isDone ? 'Reopen task' : 'Mark as completed'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Edit task details"
              activeOpacity={0.82}
              onPress={() => runAction(() => onEdit(task))}
              style={[
                styles.actionRow,
                {
                  backgroundColor: theme.colors.cardCream,
                  borderColor: theme.colors.borderWarm,
                },
              ]}
            >
              <Pencil color={theme.colors.inkPrimary} size={18} strokeWidth={2} />
              <Text style={[styles.actionText, { color: theme.colors.inkPrimary }]}>
                Edit details & subtasks
              </Text>
            </TouchableOpacity>
          </View>

          {projects.length > 1 ? (
            <View style={styles.moveSection}>
              <View style={styles.moveHeader}>
                <FolderInput color={theme.colors.inkSecondary} size={14} strokeWidth={2} />
                <Text style={[styles.moveLabel, { color: theme.colors.inkSecondary }]}>
                  Move to project
                </Text>
              </View>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.projectRow}
              >
                {projects.map((proj) => {
                  const selected = proj.id === task.projectId;
                  return (
                    <TouchableOpacity
                      key={proj.id}
                      accessibilityRole="button"
                      accessibilityLabel={`Move to ${proj.name}`}
                      activeOpacity={0.82}
                      onPress={() => runAction(() => onMoveProject(task, proj.id))}
                      style={[
                        styles.projectPill,
                        {
                          backgroundColor: selected
                            ? theme.colors.olivePillDark
                            : theme.colors.sandPill,
                        },
                      ]}
                    >
                      <ProjectIcon
                        name={proj.icon}
                        color={selected ? theme.colors.inkOnDark : proj.color}
                        size={14}
                      />
                      <Text
                        style={[
                          styles.projectPillText,
                          {
                            color: selected
                              ? theme.colors.inkOnDark
                              : theme.colors.inkPrimary,
                          },
                        ]}
                      >
                        {proj.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          ) : null}

          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Move task to Trash"
            activeOpacity={0.82}
            onPress={() => runAction(() => onDelete(task))}
            style={[
              styles.deleteRow,
              {
                backgroundColor: theme.colors.cardCream,
                borderColor: theme.colors.borderWarm,
              },
            ]}
          >
            <Trash2 color={theme.colors.danger} size={18} strokeWidth={2} />
            <Text style={[styles.deleteText, { color: theme.colors.danger }]}>
              Move to Trash
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(18, 21, 16, 0.55)',
    justifyContent: 'flex-end',
  },
  backdropDismiss: {
    flex: 1,
  },
  sheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 32,
    gap: 16,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  sheetTitle: {
    flex: 1,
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
  actionsList: {
    gap: 8,
  },
  actionRow: {
    minHeight: themeTokens.touchTargetMin,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderRadius: themeTokens.radius.tile,
    paddingHorizontal: 16,
  },
  actionText: {
    fontSize: 15,
    fontWeight: '600',
  },
  moveSection: {
    gap: 8,
  },
  moveHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  moveLabel: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  projectRow: {
    flexDirection: 'row',
    gap: 8,
  },
  projectPill: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: themeTokens.radius.pill,
    paddingHorizontal: 14,
  },
  projectPillText: {
    fontSize: 13,
    fontWeight: '700',
  },
  deleteRow: {
    minHeight: themeTokens.touchTargetMin,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: themeTokens.radius.pill,
  },
  deleteText: {
    fontSize: 14,
    fontWeight: '700',
  },
});
