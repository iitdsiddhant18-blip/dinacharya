import { Check, X } from 'lucide-react-native';
import React, { useState } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { ProjectIcon } from '@/components/ui/ProjectIcon';
import type { ProjectRecord } from '@/db/types';
import { themeTokens } from '@/theme/tokens';
import {
  MAX_PROJECT_NAME_LENGTH,
  ORGANIZATION_COLOR_SWATCHES,
  PROJECT_ICON_NAMES,
  projectFormSchema,
  type ProjectFormValues,
} from '@/utils/organization';

interface ProjectEditorModalProps {
  visible: boolean;
  editingProject: ProjectRecord | null;
  onClose: () => void;
  onSave: (values: ProjectFormValues) => void;
}

export function ProjectEditorModal({
  visible,
  editingProject,
  onClose,
  onSave,
}: ProjectEditorModalProps) {
  const [name, setName] = useState(editingProject?.name ?? '');
  const [color, setColor] = useState<string>(
    editingProject?.color ?? ORGANIZATION_COLOR_SWATCHES[0]
  );
  const [icon, setIcon] = useState<string>(editingProject?.icon ?? 'folder');
  const [error, setError] = useState<string | null>(null);

  const handleSave = () => {
    const parsed = projectFormSchema.safeParse({ name, color, icon });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Invalid project details');
      return;
    }
    setError(null);
    onSave(parsed.data);
  };

  return (
    <Modal animationType="fade" onRequestClose={onClose} transparent visible={visible}>
      <View style={styles.backdrop}>
        <Pressable onPress={onClose} style={styles.dismiss} />
        <View style={styles.card}>
          <View style={styles.header}>
            <Text style={styles.title}>
              {editingProject ? 'Edit Project' : 'New Project'}
            </Text>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Close project editor"
              activeOpacity={0.8}
              onPress={onClose}
              style={styles.closeBtn}
            >
              <X color={themeTokens.colors.inkPrimary} size={18} strokeWidth={2.2} />
            </TouchableOpacity>
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Project name</Text>
            <TextInput
              accessibilityLabel="Project name"
              maxLength={MAX_PROJECT_NAME_LENGTH}
              onChangeText={setName}
              placeholder="e.g. College, Fitness, Personal"
              placeholderTextColor={themeTokens.colors.inkSecondary}
              style={styles.input}
              value={name}
            />
            {error ? <Text style={styles.errorText}>{error}</Text> : null}
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Color</Text>
            <View style={styles.swatchRow}>
              {ORGANIZATION_COLOR_SWATCHES.map((swatch) => {
                const selected = swatch === color;
                return (
                  <TouchableOpacity
                    key={swatch}
                    accessibilityRole="radio"
                    accessibilityLabel={`Color ${swatch}`}
                    accessibilityState={{ selected }}
                    activeOpacity={0.85}
                    onPress={() => setColor(swatch)}
                    style={[
                      styles.swatch,
                      { backgroundColor: swatch },
                      selected && styles.swatchSelected,
                    ]}
                  >
                    {selected ? (
                      <Check color={themeTokens.colors.inkOnDark} size={16} strokeWidth={2.8} />
                    ) : null}
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Icon</Text>
            <View style={styles.iconGrid}>
              {PROJECT_ICON_NAMES.map((iconName) => {
                const selected = iconName === icon;
                return (
                  <TouchableOpacity
                    key={iconName}
                    accessibilityRole="radio"
                    accessibilityLabel={`Icon ${iconName}`}
                    accessibilityState={{ selected }}
                    activeOpacity={0.85}
                    onPress={() => setIcon(iconName)}
                    style={[
                      styles.iconOption,
                      selected && { backgroundColor: color },
                    ]}
                  >
                    <ProjectIcon
                      name={iconName}
                      color={selected ? themeTokens.colors.inkOnDark : themeTokens.colors.inkPrimary}
                      size={18}
                    />
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={editingProject ? 'Save project changes' : 'Create project'}
            activeOpacity={0.85}
            onPress={handleSave}
            style={styles.saveBtn}
          >
            <Text style={styles.saveBtnText}>
              {editingProject ? 'Save Project' : 'Create Project'}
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
    backgroundColor: 'rgba(18, 21, 16, 0.58)',
    justifyContent: 'flex-end',
  },
  dismiss: {
    flex: 1,
  },
  card: {
    backgroundColor: themeTokens.colors.canvasCream,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 32,
    gap: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    fontFamily: themeTokens.fonts.display,
    color: themeTokens.colors.inkPrimary,
    fontSize: 22,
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
  field: {
    gap: 8,
  },
  label: {
    color: themeTokens.colors.inkSecondary,
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  input: {
    minHeight: 50,
    backgroundColor: themeTokens.colors.cardCream,
    borderWidth: 1,
    borderColor: themeTokens.colors.borderWarm,
    borderRadius: themeTokens.radius.tile,
    paddingHorizontal: 14,
    color: themeTokens.colors.inkPrimary,
    fontSize: 16,
    fontWeight: '600',
  },
  errorText: {
    color: themeTokens.colors.danger,
    fontSize: 12,
    fontWeight: '600',
  },
  swatchRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  swatch: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  swatchSelected: {
    borderWidth: 3,
    borderColor: themeTokens.colors.inkPrimary,
  },
  iconGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  iconOption: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: themeTokens.colors.sandPill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtn: {
    minHeight: 54,
    borderRadius: themeTokens.radius.pill,
    backgroundColor: themeTokens.colors.accentOrange,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  saveBtnText: {
    color: themeTokens.colors.inkPrimary,
    fontSize: 16,
    fontWeight: '700',
  },
});
