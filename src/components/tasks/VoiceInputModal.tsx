import * as Haptics from 'expo-haptics';
import {
  ExpoSpeechRecognitionModule,
  useSpeechRecognitionEvent,
} from 'expo-speech-recognition';
import {
  Calendar,
  Flag,
  Folder,
  Mic,
  MicOff,
  Plus,
  Repeat,
  Tag,
  X,
} from 'lucide-react-native';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { DEFAULT_INBOX_PROJECT_ID } from '@/db/seed';
import type { ProjectRecord, TagRecord } from '@/db/types';
import { useAppTheme } from '@/hooks/use-app-theme';
import { tagRepo, taskRepo } from '@/repositories';
import { notificationRuntime } from '@/services/notification-runtime';
import { parseVoiceTaskTranscript } from '@/services/voice-share-service';
import { themeTokens } from '@/theme/tokens';
import {
  buildQuickAddPreviewChips,
  resolveQuickAddCreatePayload,
  type QuickAddChipKind,
} from '@/utils/quick-add-helpers';

interface VoiceInputModalProps {
  visible: boolean;
  projects: ProjectRecord[];
  tags: TagRecord[];
  fallbackProjectId?: string;
  onClose: () => void;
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

export function VoiceInputModal({
  visible,
  projects,
  tags,
  fallbackProjectId = DEFAULT_INBOX_PROJECT_ID,
  onClose,
  onTaskCreated,
}: VoiceInputModalProps) {
  const theme = useAppTheme();
  const [transcript, setTranscript] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [referenceMs, setReferenceMs] = useState(() => Date.now());

  useSpeechRecognitionEvent('start', () => {
    setIsListening(true);
    setStatusMessage('Listening... speak your task naturally.');
  });

  useSpeechRecognitionEvent('end', () => {
    setIsListening(false);
  });

  useSpeechRecognitionEvent('result', (event) => {
    const nextText = event.results[0]?.transcript;
    if (typeof nextText === 'string' && nextText.trim().length > 0) {
      setTranscript(nextText);
      setStatusMessage(event.isFinal ? 'Review or edit before saving.' : 'Listening...');
    }
  });

  useSpeechRecognitionEvent('error', (event) => {
    setIsListening(false);
    setStatusMessage(
      event.message
        ? `${event.message} You can type or use keyboard dictation below.`
        : 'Speech recognition unavailable — type or dictate into the box below.'
    );
  });

  const stopListening = useCallback(() => {
    try {
      ExpoSpeechRecognitionModule.stop();
    } catch {
      // Ignore stop failures when idle
    }
    setIsListening(false);
  }, []);

  const startListening = useCallback(async () => {
    if (Platform.OS === 'web') {
      setStatusMessage(
        'Native speech recognition runs on Android. Type or dictate into the text box below.'
      );
      return;
    }

    try {
      const available = ExpoSpeechRecognitionModule.isRecognitionAvailable();
      if (!available) {
        setStatusMessage(
          'Speech recognition service is not available on this device. Type or use keyboard dictation below.'
        );
        return;
      }

      const perm = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
      if (!perm.granted) {
        setStatusMessage(
          'Microphone permission denied. Enable it in Settings or type your task below.'
        );
        return;
      }

      setStatusMessage('Starting microphone...');
      ExpoSpeechRecognitionModule.start({
        lang: 'en-IN',
        interimResults: true,
        continuous: false,
      });
    } catch {
      setIsListening(false);
      setStatusMessage(
        'Could not start voice capture. You can type or use keyboard dictation below.'
      );
    }
  }, []);

  useEffect(() => {
    if (!visible) {
      stopListening();
      return;
    }
    setReferenceMs(Date.now());
    setTranscript('');
    setStatusMessage(null);
    void startListening();

    return () => {
      stopListening();
    };
  }, [visible, startListening, stopListening]);

  const parsed = useMemo(() => {
    if (!transcript.trim()) return null;
    return parseVoiceTaskTranscript(transcript, {
      referenceMs,
      projects,
      tags,
    });
  }, [transcript, referenceMs, projects, tags]);

  const previewChips = useMemo(() => {
    if (!parsed) return [];
    return buildQuickAddPreviewChips(parsed, referenceMs);
  }, [parsed, referenceMs]);

  const canSave = Boolean(parsed?.isValid);

  const handleSaveTask = () => {
    if (!parsed || !parsed.isValid) return;

    stopListening();
    const payload = resolveQuickAddCreatePayload(parsed, fallbackProjectId);
    const created = taskRepo.create(payload.taskInput);
    if (payload.tagIds.length > 0) {
      tagRepo.setTaskTags(created.id, payload.tagIds);
    }
    void notificationRuntime.syncSummaries();
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
      () => {}
    );
    setTranscript('');
    onTaskCreated?.();
    onClose();
  };

  return (
    <Modal
      animationType="slide"
      onRequestClose={() => {
        stopListening();
        onClose();
      }}
      transparent
      visible={visible}
    >
      <View style={styles.backdrop}>
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: theme.colors.cardCream,
              borderColor: theme.colors.borderWarm,
            },
          ]}
        >
          <View style={styles.headerRow}>
            <Text
              style={[
                styles.title,
                {
                  color: theme.colors.inkPrimary,
                  fontFamily: theme.fonts.display,
                },
              ]}
            >
              Voice Task Capture
            </Text>
            <TouchableOpacity
              accessibilityLabel="Close voice input"
              accessibilityRole="button"
              activeOpacity={0.8}
              onPress={() => {
                stopListening();
                onClose();
              }}
              style={styles.closeBtn}
            >
              <X color={theme.colors.inkPrimary} size={20} strokeWidth={2} />
            </TouchableOpacity>
          </View>

          <Text style={[styles.hint, { color: theme.colors.inkSecondary }]}>
            Try: “Remind me to submit lab report tomorrow at 5pm !high #Study”
          </Text>

          <TouchableOpacity
            accessibilityLabel={
              isListening ? 'Stop listening' : 'Tap to speak task'
            }
            accessibilityRole="button"
            activeOpacity={0.85}
            onPress={() => {
              if (isListening) {
                stopListening();
              } else {
                void startListening();
              }
            }}
            style={[
              styles.micHeroBtn,
              {
                backgroundColor: isListening
                  ? theme.colors.danger
                  : theme.colors.accent,
              },
            ]}
          >
            {isListening ? (
              <MicOff
                color={theme.colors.inkOnDark}
                size={24}
                strokeWidth={2.2}
              />
            ) : (
              <Mic
                color={theme.colors.inkOnAccent}
                size={24}
                strokeWidth={2.2}
              />
            )}
            <Text
              style={[
                styles.micHeroText,
                {
                  color: isListening
                    ? theme.colors.inkOnDark
                    : theme.colors.inkOnAccent,
                },
              ]}
            >
              {isListening ? 'Listening... Tap to Stop' : 'Tap to Speak'}
            </Text>
          </TouchableOpacity>

          {statusMessage ? (
            <Text
              style={[styles.statusText, { color: theme.colors.inkSecondary }]}
            >
              {statusMessage}
            </Text>
          ) : null}

          <TextInput
            accessibilityLabel="Voice task transcript"
            multiline
            onChangeText={setTranscript}
            placeholder="Your spoken or dictated task appears here..."
            placeholderTextColor={theme.colors.inkSecondary}
            style={[
              styles.transcriptInput,
              {
                backgroundColor: theme.colors.sandPill,
                color: theme.colors.inkPrimary,
                borderColor: theme.colors.borderWarm,
              },
            ]}
            textAlignVertical="top"
            value={transcript}
          />

          {parsed && parsed.isValid ? (
            <View style={styles.previewBox}>
              <Text
                numberOfLines={2}
                style={[styles.parsedTitle, { color: theme.colors.inkPrimary }]}
              >
                Title: “{parsed.title}”
              </Text>
              {previewChips.length > 0 ? (
                <View style={styles.chipsRow}>
                  {previewChips.map((chip) => {
                    const isAccent =
                      chip.kind === 'priority' || chip.kind === 'repeat';
                    return (
                      <View
                        key={chip.key}
                        style={[
                          styles.chip,
                          {
                            backgroundColor: isAccent
                              ? theme.colors.accent
                              : theme.colors.olivePillDark,
                          },
                        ]}
                      >
                        {renderChipIcon(
                          chip.kind,
                          isAccent
                            ? theme.colors.inkOnAccent
                            : theme.colors.inkOnDark
                        )}
                        <Text
                          style={[
                            styles.chipText,
                            {
                              color: isAccent
                                ? theme.colors.inkOnAccent
                                : theme.colors.inkOnDark,
                            },
                          ]}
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

          <TouchableOpacity
            accessibilityLabel="Save voice task"
            accessibilityRole="button"
            accessibilityState={{ disabled: !canSave }}
            activeOpacity={0.85}
            disabled={!canSave}
            onPress={handleSaveTask}
            style={[
              styles.saveBtn,
              {
                backgroundColor: canSave
                  ? theme.colors.olivePillDark
                  : theme.colors.sandPill,
              },
            ]}
          >
            <Plus
              color={
                canSave ? theme.colors.inkOnDark : theme.colors.inkSecondary
              }
              size={18}
              strokeWidth={2.4}
            />
            <Text
              style={[
                styles.saveBtnText,
                {
                  color: canSave
                    ? theme.colors.inkOnDark
                    : theme.colors.inkSecondary,
                },
              ]}
            >
              Add Task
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
    backgroundColor: 'rgba(18, 22, 16, 0.56)',
    justifyContent: 'flex-end',
    padding: 16,
  },
  sheet: {
    borderRadius: themeTokens.radius.card,
    borderWidth: 1,
    padding: 20,
    gap: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
  },
  closeBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hint: {
    fontSize: 12,
    lineHeight: 18,
  },
  micHeroBtn: {
    minHeight: 54,
    borderRadius: themeTokens.radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  micHeroText: {
    fontSize: 15,
    fontWeight: '700',
  },
  statusText: {
    fontSize: 12,
    fontWeight: '500',
  },
  transcriptInput: {
    minHeight: 84,
    borderRadius: themeTokens.radius.tile,
    borderWidth: 1,
    padding: 14,
    fontSize: 15,
    lineHeight: 22,
  },
  previewBox: {
    gap: 8,
  },
  parsedTitle: {
    fontSize: 13,
    fontWeight: '700',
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
    paddingVertical: 5,
  },
  chipText: {
    fontSize: 11,
    fontWeight: '700',
  },
  saveBtn: {
    marginTop: 4,
    minHeight: themeTokens.touchTargetMin,
    borderRadius: themeTokens.radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  saveBtnText: {
    fontSize: 15,
    fontWeight: '700',
  },
});
