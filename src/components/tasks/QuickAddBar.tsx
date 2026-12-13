import * as Haptics from 'expo-haptics';
import {
  Calendar,
  Flag,
  Folder,
  Mic,
  Plus,
  Repeat,
  Tag,
  Zap,
} from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { VoiceInputModal } from '@/components/tasks/VoiceInputModal';
import { DEFAULT_INBOX_PROJECT_ID } from '@/db/seed';
import type { ProjectRecord, TagRecord } from '@/db/types';
import { useAppTheme } from '@/hooks/use-app-theme';
import { tagRepo, taskRepo } from '@/repositories';
import { ParserService } from '@/services/parser-service';
import { themeTokens } from '@/theme/tokens';
import {
  buildQuickAddPreviewChips,
  resolveQuickAddCreatePayload,
  type QuickAddChipKind,
} from '@/utils/quick-add-helpers';

interface QuickAddBarProps {
  projects: ProjectRecord[];
  tags: TagRecord[];
  referenceMs: number;
  fallbackProjectId?: string;
  onTaskCreated?: () => void;
}

function renderChipIcon(kind: QuickAddChipKind, color: string) {
  switch (kind) {
    case 'date':
      return <Calendar color={color} size={11} strokeWidth={2.2} />;
    case 'priority':
      return <Flag color={color} size={11} strokeWidth={2.2} />;
    case 'project':
      return <Folder color={color} size={11} strokeWidth={2.2} />;
    case 'tag':
      return <Tag color={color} size={11} strokeWidth={2.2} />;
    case 'repeat':
      return <Repeat color={color} size={11} strokeWidth={2.2} />;
  }
}

export function QuickAddBar({
  projects,
  tags,
  referenceMs,
  fallbackProjectId = DEFAULT_INBOX_PROJECT_ID,
  onTaskCreated,
}: QuickAddBarProps) {
  const theme = useAppTheme();
  const [text, setText] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [voiceModalVisible, setVoiceModalVisible] = useState(false);

  const parsed = useMemo(() => {
    if (!text.trim()) return null;
    return ParserService.parse(text, {
      referenceMs,
      projects,
      tags,
    });
  }, [text, referenceMs, projects, tags]);

  const previewChips = useMemo(() => {
    if (!parsed) return [];
    return buildQuickAddPreviewChips(parsed, referenceMs);
  }, [parsed, referenceMs]);

  const canSubmit = Boolean(parsed?.isValid);

  const handleAdd = () => {
    if (!parsed || !parsed.isValid) {
      if (text.trim().length > 0) {
        setErrorMsg('Add a task title alongside your dates/tags');
      }
      return;
    }

    try {
      setErrorMsg(null);
      const payload = resolveQuickAddCreatePayload(parsed, fallbackProjectId);
      const created = taskRepo.create(payload.taskInput);
      if (payload.tagIds.length > 0) {
        tagRepo.setTaskTags(created.id, payload.tagIds);
      }
      setText('');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      onTaskCreated?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not add task');
    }
  };

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: theme.colors.cardCream,
          borderColor: theme.colors.borderWarm,
        },
      ]}
    >
      <View style={styles.inputRow}>
        <Zap color={theme.colors.accent} size={17} strokeWidth={2.2} />
        <TextInput
          accessibilityLabel="Quick add task with natural language"
          onChangeText={(next) => {
            setText(next);
            if (errorMsg) setErrorMsg(null);
          }}
          onSubmitEditing={handleAdd}
          placeholder="Quick add: Pay rent tomorrow 6pm !high #bills"
          placeholderTextColor={theme.colors.inkSecondary}
          returnKeyType="done"
          style={[styles.input, { color: theme.colors.inkPrimary }]}
          value={text}
        />
        <TouchableOpacity
          accessibilityLabel="Voice task dictation"
          accessibilityRole="button"
          activeOpacity={0.85}
          onPress={() => setVoiceModalVisible(true)}
          style={[
            styles.micBtn,
            { backgroundColor: theme.colors.sandPill },
          ]}
        >
          <Mic
            color={theme.colors.inkPrimary}
            size={18}
            strokeWidth={2.2}
          />
        </TouchableOpacity>
        <TouchableOpacity
          accessibilityLabel="Add quick task"
          accessibilityRole="button"
          activeOpacity={0.85}
          disabled={!canSubmit}
          onPress={handleAdd}
          style={[
            styles.addBtn,
            {
              backgroundColor: canSubmit
                ? theme.colors.accent
                : theme.colors.sandPill,
            },
          ]}
        >
          <Plus
            color={
              canSubmit
                ? theme.colors.inkOnAccent
                : theme.colors.inkSecondary
            }
            size={18}
            strokeWidth={2.5}
          />
        </TouchableOpacity>
      </View>

      {parsed && (previewChips.length > 0 || !parsed.isValid) ? (
        <View style={styles.previewArea}>
          {parsed.isValid ? (
            <Text
              numberOfLines={1}
              style={[styles.titlePreview, { color: theme.colors.inkSecondary }]}
            >
              Title: “{parsed.title}”
            </Text>
          ) : null}

          {previewChips.length > 0 ? (
            <View style={styles.chipsRow}>
              {previewChips.map((chip) => {
                const isAccent = chip.kind === 'priority' || chip.kind === 'repeat';
                const chipBg = isAccent
                  ? theme.colors.accent
                  : chip.matched
                    ? theme.colors.olivePillDark
                    : theme.colors.sandPill;
                const chipInk = isAccent
                  ? theme.colors.inkOnAccent
                  : chip.matched
                    ? theme.colors.inkOnDark
                    : theme.colors.inkSecondary;

                return (
                  <View
                    key={chip.key}
                    style={[styles.chip, { backgroundColor: chipBg }]}
                  >
                    {renderChipIcon(chip.kind, chipInk)}
                    <Text
                      numberOfLines={1}
                      style={[styles.chipText, { color: chipInk }]}
                    >
                      {chip.label}
                    </Text>
                  </View>
                );
              })}
            </View>
          ) : null}
        </View>
      ) : null}

      {errorMsg ? (
        <Text style={[styles.errorText, { color: theme.colors.danger }]}>
          {errorMsg}
        </Text>
      ) : null}

      <VoiceInputModal
        fallbackProjectId={fallbackProjectId}
        onClose={() => setVoiceModalVisible(false)}
        onTaskCreated={onTaskCreated}
        projects={projects}
        tags={tags}
        visible={voiceModalVisible}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderRadius: themeTokens.radius.tile,
    borderWidth: 1,
    paddingLeft: 14,
    paddingRight: 8,
    paddingVertical: 8,
    gap: 8,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 44,
  },
  input: {
    flex: 1,
    fontSize: 14,
    fontWeight: '500',
    paddingVertical: 6,
  },
  addBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  micBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewArea: {
    gap: 6,
    paddingBottom: 4,
    paddingRight: 6,
  },
  titlePreview: {
    fontSize: 12,
    fontWeight: '600',
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: themeTokens.radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  chipText: {
    fontSize: 11,
    fontWeight: '700',
  },
  errorText: {
    fontSize: 12,
    fontWeight: '600',
    paddingBottom: 2,
  },
});
