import * as Haptics from 'expo-haptics';
import {
  CheckCircle2,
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
}: TaskActionSheetProps) {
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
        <View style={styles.sheet}>
          <View style={styles.sheetHeader}>
            <Text numberOfLines={2} style={styles.sheetTitle}>
              {task.title}
            </Text>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Close menu"
              activeOpacity={0.8}
              onPress={onClose}
              style={styles.closeBtn}
            >
              <X color={themeTokens.colors.inkPrimary} size={18} strokeWidth={2.2} />
            </TouchableOpacity>
          </View>

          <View style={styles.actionsList}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={task.isPinned ? 'Unpin task' : 'Pin task'}
              activeOpacity={0.82}
              onPress={() => runAction(() => onTogglePin(task))}
              style={styles.actionRow}
            >
              {task.isPinned ? (
                <PinOff color={themeTokens.colors.inkPrimary} size={18} strokeWidth={2} />
              ) : (
                <Pin color={themeTokens.colors.inkPrimary} size={18} strokeWidth={2} />
              )}
              <Text style={styles.actionText}>
                {task.isPinned ? 'Unpin from top' : 'Pin to top'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={isDone ? 'Reopen task' : 'Mark task as done'}
              activeOpacity={0.82}
              onPress={() => runAction(() => onToggleDone(task))}
              style={styles.actionRow}
            >
              {isDone ? (
                <RotateCcw color={themeTokens.colors.inkPrimary} size={18} strokeWidth={2} />
              ) : (
                <CheckCircle2 color={themeTokens.colors.inkPrimary} size={18} strokeWidth={2} />
              )}
              <Text style={styles.actionText}>
                {isDone ? 'Reopen task' : 'Mark as completed'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Edit task details"
              activeOpacity={0.82}
              onPress={() => runAction(() => onEdit(task))}
              style={styles.actionRow}
            >
              <Pencil color={themeTokens.colors.inkPrimary} size={18} strokeWidth={2} />
              <Text style={styles.actionText}>Edit details & subtasks</Text>
            </TouchableOpacity>
          </View>

          {projects.length > 1 ? (
            <View style={styles.moveSection}>
              <View style={styles.moveHeader}>
                <FolderInput color={themeTokens.colors.inkSecondary} size={14} strokeWidth={2} />
                <Text style={styles.moveLabel}>Move to project</Text>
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
                        selected && styles.projectPillSelected,
                      ]}
                    >
                      <ProjectIcon
                        name={proj.icon}
                        color={selected ? themeTokens.colors.inkOnDark : proj.color}
                        size={14}
                      />
                      <Text
                        style={[
                          styles.projectPillText,
                          selected && styles.projectPillTextSelected,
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
            style={styles.deleteRow}
          >
            <Trash2 color={themeTokens.colors.danger} size={18} strokeWidth={2} />
            <Text style={styles.deleteText}>Move to Trash</Text>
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
    backgroundColor: themeTokens.colors.canvasCream,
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
    color: themeTokens.colors.inkPrimary,
    fontSize: 20,
    fontWeight: '700',
  },
  closeBtn: {
    width: themeTokens.touchTargetMin,
    height: themeTokens.touchTargetMin,
    borderRadius: themeTokens.radius.pill,
    backgroundColor: themeTokens.colors.sandPill,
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
    backgroundColor: themeTokens.colors.cardCream,
    borderWidth: 1,
    borderColor: themeTokens.colors.borderWarm,
    borderRadius: themeTokens.radius.tile,
    paddingHorizontal: 16,
  },
  actionText: {
    color: themeTokens.colors.inkPrimary,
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
    color: themeTokens.colors.inkSecondary,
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
    backgroundColor: themeTokens.colors.sandPill,
    borderRadius: themeTokens.radius.pill,
    paddingHorizontal: 14,
  },
  projectPillSelected: {
    backgroundColor: themeTokens.colors.olivePillDark,
  },
  projectPillText: {
    color: themeTokens.colors.inkPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
  projectPillTextSelected: {
    color: themeTokens.colors.inkOnDark,
  },
  deleteRow: {
    minHeight: themeTokens.touchTargetMin,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: themeTokens.colors.cardCream,
    borderWidth: 1,
    borderColor: themeTokens.colors.borderWarm,
    borderRadius: themeTokens.radius.pill,
  },
  deleteText: {
    color: themeTokens.colors.danger,
    fontSize: 14,
    fontWeight: '700',
  },
});
