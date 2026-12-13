import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useShareIntentContext } from 'expo-share-intent';
import {
  Calendar,
  ChevronLeft,
  Flag,
  Folder,
  Link2,
  Repeat,
  Share2,
  Tag,
  X,
} from 'lucide-react-native';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BackHandler,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import { DEFAULT_INBOX_PROJECT_ID } from '@/db/seed';
import { useAppTheme } from '@/hooks/use-app-theme';
import { useProjects, useTags } from '@/hooks/use-organization';
import { useStatusBarStyle } from '@/hooks/use-status-bar';
import { tagRepo, taskRepo } from '@/repositories';
import { MAX_TASK_TITLE_LENGTH } from '@/repositories/task-repo';
import { notificationRuntime } from '@/services/notification-runtime';
import { parseSharedContent } from '@/services/voice-share-service';
import { widgetRuntime } from '@/services/widget-runtime';
import { themeTokens } from '@/theme/tokens';
import { normalizeExpoShareIntent } from '@/utils/share-widget-helpers';
import {
  formatTaskDueLabel,
  MAX_TASK_NOTES_LENGTH,
  PRIORITY_OPTIONS,
} from '@/utils/task-form';

export default function ShareIntakeScreen() {
  const theme = useAppTheme();
  useStatusBarStyle(theme.statusBarPrimary);

  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntentContext();
  const params = useLocalSearchParams<{
    text?: string | string[];
    subject?: string | string[];
    url?: string | string[];
  }>();
  const paramText = params.text;
  const paramSubject = params.subject;
  const paramUrl = params.url;

  const { active: projects } = useProjects();
  const tags = useTags();
  const [referenceMs] = useState(() => Date.now());

  const resetIntentRef = useRef(resetShareIntent);
  useEffect(() => {
    resetIntentRef.current = resetShareIntent;
  });

  const normalized = useMemo(
    () =>
      normalizeExpoShareIntent(hasShareIntent ? shareIntent : null, {
        text: paramText,
        subject: paramSubject,
        url: paramUrl,
      }),
    [hasShareIntent, shareIntent, paramText, paramSubject, paramUrl]
  );

  const parsedDraft = useMemo(
    () =>
      parseSharedContent(normalized, {
        referenceMs,
        projects,
        tags,
      }),
    [normalized, referenceMs, projects, tags]
  );

  const sourceSignature = `${normalized.text}|||${normalized.subject}|||${normalized.url}`;
  const lastAppliedSigRef = useRef<string>('');

  const [title, setTitle] = useState(() => parsedDraft.title);
  const [notes, setNotes] = useState(() => parsedDraft.notes);
  const [priority, setPriority] = useState<number>(() => parsedDraft.priority);
  const [projectId, setProjectId] = useState<string>(
    () => parsedDraft.matchedProjectId ?? DEFAULT_INBOX_PROJECT_ID
  );
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>(
    () => parsedDraft.matchedTagIds
  );
  const [dueAt, setDueAt] = useState<number | null>(() => parsedDraft.dueAt);
  const [hasTime, setHasTime] = useState<boolean>(() => parsedDraft.hasTime);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!sourceSignature || sourceSignature === '||||||' || sourceSignature === lastAppliedSigRef.current) {
      return;
    }
    lastAppliedSigRef.current = sourceSignature;
    setTitle(parsedDraft.title);
    setNotes(parsedDraft.notes);
    setPriority(parsedDraft.priority);
    setProjectId(parsedDraft.matchedProjectId ?? DEFAULT_INBOX_PROJECT_ID);
    setSelectedTagIds(parsedDraft.matchedTagIds);
    setDueAt(parsedDraft.dueAt);
    setHasTime(parsedDraft.hasTime);
    setErrorMsg(null);
  }, [sourceSignature, parsedDraft]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      resetIntentRef.current(true);
      return false;
    });
    return () => {
      sub.remove();
    };
  }, []);

  const exitShareScreen = () => {
    resetIntentRef.current(true);
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)/today');
    }
  };

  const toggleTag = (tagId: string) => {
    setSelectedTagIds((prev) =>
      prev.includes(tagId) ? prev.filter((id) => id !== tagId) : [...prev, tagId]
    );
  };

  const handleSave = () => {
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setErrorMsg('Enter a task title before saving.');
      return;
    }
    if (cleanTitle.length > MAX_TASK_TITLE_LENGTH) {
      setErrorMsg(`Task title cannot exceed ${MAX_TASK_TITLE_LENGTH} characters.`);
      return;
    }

    try {
      setErrorMsg(null);
      const validProjectId = projects.some((p) => p.id === projectId)
        ? projectId
        : DEFAULT_INBOX_PROJECT_ID;
      const created = taskRepo.create({
        title: cleanTitle,
        notes: notes.trim() ? notes.trim().slice(0, MAX_TASK_NOTES_LENGTH) : null,
        projectId: validProjectId,
        priority,
        dueAt,
        hasTime,
        repeatRule: parsedDraft.repeatRule,
      });

      if (selectedTagIds.length > 0) {
        tagRepo.setTaskTags(created.id, selectedTagIds);
      }

      void notificationRuntime.syncSummaries();
      void widgetRuntime.refreshTodayWidget();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      exitShareScreen();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save shared task.');
    }
  };

  const dueInfo = formatTaskDueLabel(dueAt, hasTime, referenceMs);
  const hasAnyIncomingContent =
    normalized.text.length > 0 || normalized.subject.length > 0 || normalized.url.length > 0;

  return (
    <ScreenBackground variant="cream">
      <SafeAreaView edges={['top']} style={styles.safe}>
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Cancel share intake"
              activeOpacity={0.8}
              onPress={exitShareScreen}
              style={[
                styles.backBtn,
                {
                  borderColor: theme.colors.inkPrimary,
                  backgroundColor: theme.colors.cardCream,
                },
              ]}
            >
              <ChevronLeft color={theme.colors.inkPrimary} size={22} strokeWidth={2} />
            </TouchableOpacity>
            <View>
              <Text style={[styles.headerTitle, { color: theme.colors.inkPrimary }]}>
                Save Shared Content
              </Text>
              <Text style={[styles.headerSub, { color: theme.colors.inkSecondary }]}>
                Android Share Sheet Intake
              </Text>
            </View>
          </View>
        </View>

        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <SurfaceCard
            tone="cream"
            style={[styles.card, { borderColor: theme.colors.borderWarm }]}
          >
            <View style={styles.cardHeader}>
              <Share2 color={theme.colors.accent} size={18} strokeWidth={2.2} />
              <Text style={[styles.cardTitle, { color: theme.colors.inkPrimary }]}>
                {hasAnyIncomingContent ? 'Parsed Task Draft' : 'Quick Share Draft'}
              </Text>
            </View>

            {!hasAnyIncomingContent ? (
              <Text style={[styles.hintText, { color: theme.colors.inkSecondary }]}>
                No external shared text was attached yet. You can still type a task below or share a link/selection from another Android app to Dinacharya.
              </Text>
            ) : null}

            {parsedDraft.extractedUrl ? (
              <View
                style={[
                  styles.urlBanner,
                  {
                    backgroundColor: theme.colors.sandPill,
                    borderColor: theme.colors.borderWarm,
                  },
                ]}
              >
                <Link2 color={theme.colors.inkPrimary} size={15} strokeWidth={2.2} />
                <Text
                  numberOfLines={1}
                  style={[styles.urlBannerText, { color: theme.colors.inkPrimary }]}
                >
                  {parsedDraft.extractedUrl}
                </Text>
              </View>
            ) : null}

            <Text style={[styles.fieldLabel, { color: theme.colors.inkSecondary }]}>
              Task Title
            </Text>
            <TextInput
              accessibilityLabel="Shared task title"
              maxLength={MAX_TASK_TITLE_LENGTH}
              placeholder="What do you want to do with this?"
              placeholderTextColor={theme.colors.inkSecondary}
              value={title}
              onChangeText={(value) => {
                setTitle(value);
                if (errorMsg) setErrorMsg(null);
              }}
              style={[
                styles.titleInput,
                {
                  color: theme.colors.inkPrimary,
                  backgroundColor: theme.colors.canvasPrimary,
                  borderColor: theme.colors.borderWarm,
                },
              ]}
            />

            <Text style={[styles.fieldLabel, { color: theme.colors.inkSecondary }]}>
              Notes & Shared Link
            </Text>
            <TextInput
              accessibilityLabel="Shared task notes"
              maxLength={MAX_TASK_NOTES_LENGTH}
              multiline
              numberOfLines={4}
              placeholder="Optional notes, quotes, or URLs..."
              placeholderTextColor={theme.colors.inkSecondary}
              textAlignVertical="top"
              value={notes}
              onChangeText={setNotes}
              style={[
                styles.notesInput,
                {
                  color: theme.colors.inkPrimary,
                  backgroundColor: theme.colors.canvasPrimary,
                  borderColor: theme.colors.borderWarm,
                },
              ]}
            />

            {/* Detected Due & Repeat Metadata */}
            {dueInfo || parsedDraft.repeatRule ? (
              <View style={styles.metaRow}>
                {dueInfo ? (
                  <View
                    style={[
                      styles.metaChip,
                      { backgroundColor: theme.colors.cardMint },
                    ]}
                  >
                    <Calendar color={themeTokens.colors.inkPrimary} size={13} strokeWidth={2.2} />
                    <Text style={[styles.metaChipText, { color: themeTokens.colors.inkPrimary }]}>
                      {dueInfo.label}
                    </Text>
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel="Clear detected due date"
                      activeOpacity={0.75}
                      onPress={() => {
                        setDueAt(null);
                        setHasTime(false);
                      }}
                    >
                      <X color={themeTokens.colors.inkPrimary} size={13} strokeWidth={2.4} />
                    </TouchableOpacity>
                  </View>
                ) : null}

                {parsedDraft.repeatRule ? (
                  <View
                    style={[
                      styles.metaChip,
                      { backgroundColor: theme.colors.sandPill },
                    ]}
                  >
                    <Repeat color={theme.colors.inkPrimary} size={13} strokeWidth={2.2} />
                    <Text style={[styles.metaChipText, { color: theme.colors.inkPrimary }]}>
                      Repeating
                    </Text>
                  </View>
                ) : null}
              </View>
            ) : null}

            {/* Priority */}
            <View style={styles.sectionHeaderRow}>
              <Flag color={theme.colors.inkSecondary} size={14} strokeWidth={2.2} />
              <Text style={[styles.fieldLabel, { color: theme.colors.inkSecondary }]}>
                Priority
              </Text>
            </View>
            <View style={styles.chipRow}>
              {PRIORITY_OPTIONS.map((opt) => {
                const active = priority === opt.value;
                return (
                  <Pressable
                    key={opt.value}
                    accessibilityRole="radio"
                    accessibilityLabel={`Priority ${opt.label}`}
                    accessibilityState={{ selected: active }}
                    onPress={() => setPriority(opt.value)}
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
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* Project */}
            <View style={styles.sectionHeaderRow}>
              <Folder color={theme.colors.inkSecondary} size={14} strokeWidth={2.2} />
              <Text style={[styles.fieldLabel, { color: theme.colors.inkSecondary }]}>
                Project
              </Text>
            </View>
            <View style={styles.chipRow}>
              {projects.map((proj) => {
                const active = projectId === proj.id;
                return (
                  <Pressable
                    key={proj.id}
                    accessibilityRole="radio"
                    accessibilityLabel={`Project ${proj.name}`}
                    accessibilityState={{ selected: active }}
                    onPress={() => setProjectId(proj.id)}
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
                      {proj.name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* Tags */}
            {tags.length > 0 ? (
              <>
                <View style={styles.sectionHeaderRow}>
                  <Tag color={theme.colors.inkSecondary} size={14} strokeWidth={2.2} />
                  <Text style={[styles.fieldLabel, { color: theme.colors.inkSecondary }]}>
                    Tags
                  </Text>
                </View>
                <View style={styles.chipRow}>
                  {tags.map((t) => {
                    const active = selectedTagIds.includes(t.id);
                    return (
                      <Pressable
                        key={t.id}
                        accessibilityRole="checkbox"
                        accessibilityLabel={`Tag ${t.name}`}
                        accessibilityState={{ checked: active }}
                        onPress={() => toggleTag(t.id)}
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
                          #{t.name}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </>
            ) : null}

            {errorMsg ? (
              <Text style={[styles.errorText, { color: theme.colors.danger }]}>
                {errorMsg}
              </Text>
            ) : null}

            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Save shared task to Dinacharya"
              activeOpacity={0.85}
              onPress={handleSave}
              style={[styles.primaryBtn, { backgroundColor: theme.colors.accent }]}
            >
              <Text style={[styles.primaryBtnText, { color: theme.colors.inkOnAccent }]}>
                Save to Dinacharya
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Dismiss shared draft"
              activeOpacity={0.82}
              onPress={exitShareScreen}
              style={[styles.secondaryBtn, { backgroundColor: theme.colors.sandPill }]}
            >
              <Text style={[styles.secondaryBtnText, { color: theme.colors.inkPrimary }]}>
                Cancel
              </Text>
            </TouchableOpacity>
          </SurfaceCard>
        </ScrollView>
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
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  backBtn: {
    width: themeTokens.touchTargetMin,
    height: themeTokens.touchTargetMin,
    borderRadius: themeTokens.radius.pill,
    borderWidth: 1.2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontFamily: themeTokens.fonts.display,
    fontSize: 22,
    fontWeight: '700',
  },
  headerSub: {
    fontSize: 12,
    fontWeight: '600',
  },
  content: {
    paddingHorizontal: themeTokens.spacing.screenHorizontal,
    paddingBottom: 40,
  },
  card: {
    padding: 18,
    gap: 10,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  cardTitle: {
    fontFamily: themeTokens.fonts.display,
    fontSize: 18,
    fontWeight: '700',
  },
  hintText: {
    fontSize: 13,
    lineHeight: 19,
  },
  urlBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: themeTokens.radius.tile,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  urlBannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  titleInput: {
    minHeight: 48,
    borderRadius: themeTokens.radius.tile,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 16,
    fontWeight: '600',
  },
  notesInput: {
    minHeight: 92,
    borderRadius: themeTokens.radius.tile,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
    lineHeight: 20,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 2,
  },
  metaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: themeTokens.radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  metaChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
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
    fontSize: 13,
    fontWeight: '700',
  },
  errorText: {
    fontSize: 13,
    fontWeight: '600',
  },
  primaryBtn: {
    minHeight: themeTokens.touchTargetMin,
    borderRadius: themeTokens.radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
  primaryBtnText: {
    fontSize: 15,
    fontWeight: '700',
  },
  secondaryBtn: {
    minHeight: 44,
    borderRadius: themeTokens.radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
});
