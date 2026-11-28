import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import {
  Archive,
  ArchiveRestore,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Plus,
  Tag,
  Trash2,
} from 'lucide-react-native';
import React, { useState } from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ProjectEditorModal } from '@/components/organization/ProjectEditorModal';
import { ProjectIcon } from '@/components/ui/ProjectIcon';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import { DEFAULT_INBOX_PROJECT_ID } from '@/db/seed';
import type { ProjectRecord, TagRecord } from '@/db/types';
import { useAppTheme } from '@/hooks/use-app-theme';
import { useProjects, useTags } from '@/hooks/use-organization';
import { useStatusBarStyle } from '@/hooks/use-status-bar';
import { projectRepo, tagRepo } from '@/repositories';
import { themeTokens } from '@/theme/tokens';
import {
  MAX_TAG_NAME_LENGTH,
  ORGANIZATION_COLOR_SWATCHES,
  type ProjectFormValues,
} from '@/utils/organization';

export default function ProjectsHubScreen() {
  const theme = useAppTheme();
  useStatusBarStyle(theme.statusBarSecondary);

  const { active, archived, openCountByProject } = useProjects();
  const tags = useTags();

  const [modalVisible, setModalVisible] = useState(false);
  const [editingProject, setEditingProject] = useState<ProjectRecord | null>(null);
  const [newTagName, setNewTagName] = useState('');
  const [newTagColor, setNewTagColor] = useState<string>(ORGANIZATION_COLOR_SWATCHES[1]);
  const [tagError, setTagError] = useState<string | null>(null);

  const openCreateModal = () => {
    setEditingProject(null);
    setModalVisible(true);
  };

  const openEditModal = (project: ProjectRecord) => {
    setEditingProject(project);
    setModalVisible(true);
  };

  const handleSaveProject = (values: ProjectFormValues) => {
    if (editingProject) {
      projectRepo.update(editingProject.id, values);
    } else {
      projectRepo.create(values);
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setModalVisible(false);
    setEditingProject(null);
  };

  const handleArchiveProject = (project: ProjectRecord) => {
    projectRepo.archive(project.id);
    Haptics.selectionAsync().catch(() => {});
  };

  const handleUnarchiveProject = (project: ProjectRecord) => {
    projectRepo.unarchive(project.id);
    Haptics.selectionAsync().catch(() => {});
  };

  const handleDeleteProject = (project: ProjectRecord) => {
    Alert.alert(
      `Delete "${project.name}"?`,
      'All active tasks in this project will be moved safely to your Inbox.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            projectRepo.softDelete(project.id);
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
          },
        },
      ]
    );
  };

  const handleCreateTag = () => {
    const trimmed = newTagName.trim();
    if (!trimmed) return;
    try {
      setTagError(null);
      tagRepo.create({ name: trimmed, color: newTagColor });
      setNewTagName('');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch (err) {
      setTagError(err instanceof Error ? err.message : 'Could not create tag');
    }
  };

  const handleDeleteTag = (tag: TagRecord) => {
    Alert.alert(`Delete tag "${tag.name}"?`, 'This removes the tag from all tasks.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          tagRepo.softDelete(tag.id);
          Haptics.selectionAsync().catch(() => {});
        },
      },
    ]);
  };

  return (
    <ScreenBackground variant="oliveDark">
      <SafeAreaView edges={['top']} style={styles.safe}>
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Go back"
              activeOpacity={0.8}
              onPress={() => router.back()}
              style={styles.backBtn}
            >
              <ChevronLeft color={themeTokens.colors.inkOnDark} size={22} strokeWidth={2} />
            </TouchableOpacity>
            <View>
              <Text style={styles.headerTitle}>Projects & Tags</Text>
              <Text style={styles.headerSubtitle}>
                {active.length} active · {tags.length} tags
              </Text>
            </View>
          </View>

          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Create new project"
            activeOpacity={0.85}
            onPress={openCreateModal}
            style={styles.newBtn}
          >
            <Plus color={themeTokens.colors.inkPrimary} size={18} strokeWidth={2.5} />
            <Text style={styles.newBtnText}>Project</Text>
          </TouchableOpacity>
        </View>

        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.section}>
            <Text style={styles.sectionHeading}>Active Projects</Text>
            {active.map((project) => {
              const isInbox = project.id === DEFAULT_INBOX_PROJECT_ID;
              const openCount = openCountByProject.get(project.id) ?? 0;

              return (
                <SurfaceCard key={project.id} style={styles.projectCard} tone="cream">
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel={`Open project ${project.name}`}
                    activeOpacity={0.82}
                    onPress={() =>
                      router.push({ pathname: '/project/[id]', params: { id: project.id } })
                    }
                    style={styles.projectMainTap}
                  >
                    <View style={[styles.projectBadge, { backgroundColor: project.color }]}>
                      <ProjectIcon color={themeTokens.colors.inkOnDark} name={project.icon} size={18} />
                    </View>
                    <View style={styles.projectMeta}>
                      <Text style={styles.projectName}>{project.name}</Text>
                      <Text style={styles.projectCount}>
                        {openCount} open {openCount === 1 ? 'task' : 'tasks'}
                        {isInbox ? ' · Default' : ''}
                      </Text>
                    </View>
                    <ChevronRight color={themeTokens.colors.inkSecondary} size={18} />
                  </TouchableOpacity>

                  {!isInbox ? (
                    <View style={styles.projectActionsRow}>
                      <TouchableOpacity
                        accessibilityRole="button"
                        accessibilityLabel={`Edit ${project.name}`}
                        activeOpacity={0.8}
                        onPress={() => openEditModal(project)}
                        style={styles.smallActionPill}
                      >
                        <Pencil color={themeTokens.colors.inkPrimary} size={13} strokeWidth={2} />
                        <Text style={styles.smallActionText}>Edit</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        accessibilityRole="button"
                        accessibilityLabel={`Archive ${project.name}`}
                        activeOpacity={0.8}
                        onPress={() => handleArchiveProject(project)}
                        style={styles.smallActionPill}
                      >
                        <Archive color={themeTokens.colors.inkPrimary} size={13} strokeWidth={2} />
                        <Text style={styles.smallActionText}>Archive</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        accessibilityRole="button"
                        accessibilityLabel={`Delete ${project.name}`}
                        activeOpacity={0.8}
                        onPress={() => handleDeleteProject(project)}
                        style={styles.smallActionPill}
                      >
                        <Trash2 color={themeTokens.colors.danger} size={13} strokeWidth={2} />
                        <Text style={[styles.smallActionText, styles.dangerText]}>Delete</Text>
                      </TouchableOpacity>
                    </View>
                  ) : null}
                </SurfaceCard>
              );
            })}
          </View>

          {archived.length > 0 ? (
            <View style={styles.section}>
              <Text style={styles.sectionHeading}>Archived Projects</Text>
              {archived.map((project) => (
                <SurfaceCard key={project.id} style={styles.archivedCard} tone="taupe">
                  <View style={styles.archivedLeft}>
                    <ProjectIcon color={themeTokens.colors.inkOnDark} name={project.icon} size={18} />
                    <Text style={styles.archivedName}>{project.name}</Text>
                  </View>
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel={`Restore ${project.name}`}
                    activeOpacity={0.82}
                    onPress={() => handleUnarchiveProject(project)}
                    style={styles.restorePill}
                  >
                    <ArchiveRestore color={themeTokens.colors.inkPrimary} size={14} strokeWidth={2} />
                    <Text style={styles.restoreText}>Restore</Text>
                  </TouchableOpacity>
                </SurfaceCard>
              ))}
            </View>
          ) : null}

          <View style={styles.section}>
            <Text style={styles.sectionHeading}>Tags</Text>
            <SurfaceCard style={styles.tagsCard} tone="cream">
              <View style={styles.tagInputRow}>
                <TextInput
                  accessibilityLabel="New tag name"
                  maxLength={MAX_TAG_NAME_LENGTH}
                  onChangeText={setNewTagName}
                  onSubmitEditing={handleCreateTag}
                  placeholder="Create a tag (e.g. Deep Work)"
                  placeholderTextColor={themeTokens.colors.inkSecondary}
                  style={styles.tagInput}
                  value={newTagName}
                />
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Create tag"
                  activeOpacity={0.85}
                  onPress={handleCreateTag}
                  style={styles.tagAddBtn}
                >
                  <Plus color={themeTokens.colors.inkPrimary} size={18} strokeWidth={2.5} />
                </TouchableOpacity>
              </View>

              <View style={styles.swatchRow}>
                {ORGANIZATION_COLOR_SWATCHES.map((swatch) => (
                  <TouchableOpacity
                    key={swatch}
                    accessibilityRole="radio"
                    accessibilityLabel={`Tag color ${swatch}`}
                    accessibilityState={{ selected: swatch === newTagColor }}
                    activeOpacity={0.85}
                    onPress={() => setNewTagColor(swatch)}
                    style={[
                      styles.colorDot,
                      { backgroundColor: swatch },
                      swatch === newTagColor && styles.colorDotActive,
                    ]}
                  />
                ))}
              </View>

              {tagError ? <Text style={styles.errorText}>{tagError}</Text> : null}

              {tags.length === 0 ? (
                <Text style={styles.emptyTagText}>
                  No tags yet. Create tags above to label tasks across projects.
                </Text>
              ) : (
                <View style={styles.tagChipsWrap}>
                  {tags.map((tag) => (
                    <TouchableOpacity
                      key={tag.id}
                      accessibilityRole="button"
                      accessibilityLabel={`Delete tag ${tag.name}`}
                      activeOpacity={0.8}
                      onLongPress={() => handleDeleteTag(tag)}
                      onPress={() => handleDeleteTag(tag)}
                      style={styles.tagChip}
                    >
                      <Tag color={tag.color} size={13} strokeWidth={2.2} />
                      <Text style={styles.tagChipText}>{tag.name}</Text>
                      <Trash2 color={themeTokens.colors.inkSecondary} size={12} strokeWidth={2} />
                    </TouchableOpacity>
                  ))}
                </View>
              )}
            </SurfaceCard>
          </View>
        </ScrollView>

        {modalVisible ? (
          <ProjectEditorModal
            key={editingProject?.id ?? 'new-project'}
            visible={modalVisible}
            editingProject={editingProject}
            onClose={() => {
              setModalVisible(false);
              setEditingProject(null);
            }}
            onSave={handleSaveProject}
          />
        ) : null}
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
    borderColor: themeTokens.colors.borderOnDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontFamily: themeTokens.fonts.display,
    color: themeTokens.colors.inkOnDark,
    fontSize: 22,
    fontWeight: '700',
  },
  headerSubtitle: {
    color: themeTokens.colors.inkOnDarkMuted,
    fontSize: 12,
    fontWeight: '500',
  },
  newBtn: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: themeTokens.colors.accentOrange,
    borderRadius: themeTokens.radius.pill,
    paddingHorizontal: 14,
  },
  newBtnText: {
    color: themeTokens.colors.inkPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
  content: {
    paddingHorizontal: themeTokens.spacing.screenHorizontal,
    paddingTop: 8,
    paddingBottom: 48,
    gap: 24,
  },
  section: {
    gap: 12,
  },
  sectionHeading: {
    color: themeTokens.colors.inkOnDarkMuted,
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.7,
  },
  projectCard: {
    padding: 14,
    gap: 10,
  },
  projectMainTap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: themeTokens.touchTargetMin,
  },
  projectBadge: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  projectMeta: {
    flex: 1,
    gap: 2,
  },
  projectName: {
    fontFamily: themeTokens.fonts.display,
    color: themeTokens.colors.inkPrimary,
    fontSize: 17,
    fontWeight: '700',
  },
  projectCount: {
    color: themeTokens.colors.inkSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  projectActionsRow: {
    flexDirection: 'row',
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: themeTokens.colors.borderWarm,
    paddingTop: 10,
  },
  smallActionPill: {
    minHeight: 34,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: themeTokens.colors.sandPill,
    borderRadius: themeTokens.radius.pill,
    paddingHorizontal: 12,
  },
  smallActionText: {
    color: themeTokens.colors.inkPrimary,
    fontSize: 12,
    fontWeight: '700',
  },
  dangerText: {
    color: themeTokens.colors.danger,
  },
  archivedCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
  },
  archivedLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  archivedName: {
    color: themeTokens.colors.inkOnDark,
    fontSize: 15,
    fontWeight: '700',
  },
  restorePill: {
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: themeTokens.colors.cardCream,
    borderRadius: themeTokens.radius.pill,
    paddingHorizontal: 12,
  },
  restoreText: {
    color: themeTokens.colors.inkPrimary,
    fontSize: 12,
    fontWeight: '700',
  },
  tagsCard: {
    padding: 16,
    gap: 12,
  },
  tagInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  tagInput: {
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
  tagAddBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: themeTokens.colors.accentOrange,
    alignItems: 'center',
    justifyContent: 'center',
  },
  swatchRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  colorDot: {
    width: 26,
    height: 26,
    borderRadius: 13,
  },
  colorDotActive: {
    borderWidth: 2.5,
    borderColor: themeTokens.colors.inkPrimary,
  },
  errorText: {
    color: themeTokens.colors.danger,
    fontSize: 12,
    fontWeight: '600',
  },
  emptyTagText: {
    color: themeTokens.colors.inkSecondary,
    fontSize: 13,
  },
  tagChipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  tagChip: {
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: themeTokens.colors.sandPill,
    borderRadius: themeTokens.radius.pill,
    paddingHorizontal: 12,
  },
  tagChipText: {
    color: themeTokens.colors.inkPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
});
