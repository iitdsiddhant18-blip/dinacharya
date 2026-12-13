import { format } from 'date-fns';
import {
  AudioModule,
  RecordingPresets,
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import * as DocumentPicker from 'expo-document-picker';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import {
  Camera,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Mic,
  Paperclip,
  Pause,
  Play,
  Square,
  Trash2,
} from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import {
  Alert,
  Image,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import type { AttachmentRecord } from '@/db/types';
import { useAppTheme } from '@/hooks/use-app-theme';
import { useTaskAttachments } from '@/hooks/use-attachments';
import {
  persistTaskAttachment,
  removeTaskAttachment,
  shareOrOpenAttachment,
} from '@/services/attachment-file-service';
import { themeTokens } from '@/theme/tokens';
import {
  formatAudioDuration,
  formatFileSize,
} from '@/utils/phase5-ui-helpers';

interface AttachmentsSectionProps {
  taskId: string;
}

interface AudioAttachmentRowProps {
  item: AttachmentRecord;
  onDelete: (item: AttachmentRecord) => void;
  onOpen: (item: AttachmentRecord) => void;
}

function AudioAttachmentRow({
  item,
  onDelete,
  onOpen,
}: AudioAttachmentRowProps) {
  const theme = useAppTheme();
  const player = useAudioPlayer({ uri: item.localUri });
  const status = useAudioPlayerStatus(player);

  const handleTogglePlay = () => {
    if (status.playing) {
      player.pause();
      return;
    }
    if (status.didJustFinish || (status.duration > 0 && status.currentTime >= status.duration)) {
      void player.seekTo(0).then(() => {
        player.play();
      });
      return;
    }
    player.play();
  };

  const displaySeconds =
    status.playing || status.currentTime > 0
      ? status.currentTime
      : status.duration;

  return (
    <View
      style={[
        styles.attachmentRow,
        {
          backgroundColor: theme.colors.cardCream,
          borderColor: theme.colors.borderWarm,
        },
      ]}
    >
      <TouchableOpacity
        accessibilityLabel={
          status.playing ? `Pause ${item.name}` : `Play ${item.name}`
        }
        accessibilityRole="button"
        activeOpacity={0.82}
        onPress={handleTogglePlay}
        style={[
          styles.audioPlayBtn,
          { backgroundColor: theme.colors.accent },
        ]}
      >
        {status.playing ? (
          <Pause
            color={theme.colors.inkOnAccent}
            size={16}
            strokeWidth={2.4}
          />
        ) : (
          <Play
            color={theme.colors.inkOnAccent}
            size={16}
            strokeWidth={2.4}
          />
        )}
      </TouchableOpacity>

      <TouchableOpacity
        accessibilityLabel={`Share or open ${item.name}`}
        accessibilityRole="button"
        activeOpacity={0.8}
        onPress={() => onOpen(item)}
        style={styles.itemMetaCol}
      >
        <Text
          numberOfLines={1}
          style={[styles.itemName, { color: theme.colors.inkPrimary }]}
        >
          {item.name}
        </Text>
        <Text style={[styles.itemSub, { color: theme.colors.inkSecondary }]}>
          Voice memo · {formatAudioDuration(displaySeconds)} ·{' '}
          {formatFileSize(item.size)}
        </Text>
      </TouchableOpacity>

      <TouchableOpacity
        accessibilityLabel={`Delete ${item.name}`}
        accessibilityRole="button"
        activeOpacity={0.8}
        onPress={() => onDelete(item)}
        style={styles.deleteBtn}
      >
        <Trash2 color={theme.colors.danger} size={17} strokeWidth={2} />
      </TouchableOpacity>
    </View>
  );
}

export function AttachmentsSection({ taskId }: AttachmentsSectionProps) {
  const theme = useAppTheme();
  const attachments = useTaskAttachments(taskId);
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recorderState = useAudioRecorderState(recorder, 250);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    return () => {
      if (recorder.isRecording) {
        void recorder.stop().catch(() => {});
        void setAudioModeAsync({
          allowsRecording: false,
          playsInSilentMode: true,
        }).catch(() => {});
      }
    };
  }, [recorder]);

  const handlePickPhoto = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert(
          'Photos permission needed',
          'Allow photo library access in Settings to attach images.'
        );
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.85,
      });
      if (result.canceled || !result.assets || result.assets.length === 0) {
        return;
      }

      const asset = result.assets[0];
      const fallbackName = `photo-${format(new Date(), 'yyyyMMdd-HHmmss')}.jpg`;
      await persistTaskAttachment({
        taskId,
        type: 'image',
        sourceUri: asset.uri,
        fileName: asset.fileName?.trim() || fallbackName,
        mimeType: asset.mimeType ?? 'image/jpeg',
        sizeBytes: asset.fileSize ?? null,
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => {}
      );
    } catch (err) {
      Alert.alert(
        'Unable to attach photo',
        err instanceof Error ? err.message : 'Photo attachment failed.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleCaptureCamera = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        Alert.alert(
          'Camera permission needed',
          'Allow camera access in Settings to capture task photos.'
        );
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        quality: 0.85,
      });
      if (result.canceled || !result.assets || result.assets.length === 0) {
        return;
      }

      const asset = result.assets[0];
      const fallbackName = `camera-${format(new Date(), 'yyyyMMdd-HHmmss')}.jpg`;
      await persistTaskAttachment({
        taskId,
        type: 'image',
        sourceUri: asset.uri,
        fileName: asset.fileName?.trim() || fallbackName,
        mimeType: asset.mimeType ?? 'image/jpeg',
        sizeBytes: asset.fileSize ?? null,
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => {}
      );
    } catch (err) {
      Alert.alert(
        'Camera capture failed',
        err instanceof Error ? err.message : 'Unable to save captured photo.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handlePickDocument = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled || !result.assets || result.assets.length === 0) {
        return;
      }

      const asset = result.assets[0];
      await persistTaskAttachment({
        taskId,
        type: 'document',
        sourceUri: asset.uri,
        fileName: asset.name,
        mimeType: asset.mimeType ?? null,
        sizeBytes: asset.size ?? null,
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => {}
      );
    } catch (err) {
      Alert.alert(
        'Unable to attach file',
        err instanceof Error ? err.message : 'Document attachment failed.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleToggleVoiceMemo = async () => {
    if (busy) return;

    if (!recorderState.isRecording) {
      setBusy(true);
      try {
        const perm = await AudioModule.requestRecordingPermissionsAsync();
        if (!perm.granted) {
          Alert.alert(
            'Microphone permission needed',
            'Allow microphone access in Settings to record voice memos.'
          );
          return;
        }
        await AudioModule.setAudioModeAsync({
          allowsRecording: true,
          playsInSilentMode: true,
        });
        await recorder.prepareToRecordAsync();
        recorder.record();
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      } catch (err) {
        Alert.alert(
          'Unable to start recording',
          err instanceof Error ? err.message : 'Microphone initialization failed.'
        );
      } finally {
        setBusy(false);
      }
      return;
    }

    setBusy(true);
    try {
      await recorder.stop();
      await AudioModule.setAudioModeAsync({
        allowsRecording: false,
        playsInSilentMode: true,
      });
      const uri = recorder.uri;
      if (!uri) {
        throw new Error('No audio recording was produced');
      }
      await persistTaskAttachment({
        taskId,
        type: 'audio',
        sourceUri: uri,
        fileName: `Voice memo ${format(new Date(), 'MMM d HH-mm-ss')}.m4a`,
        mimeType: 'audio/mp4',
        sizeBytes: recorderState.fileSize > 0 ? recorderState.fileSize : null,
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => {}
      );
    } catch (err) {
      Alert.alert(
        'Unable to save voice memo',
        err instanceof Error ? err.message : 'Audio save failed.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleOpen = async (item: AttachmentRecord) => {
    try {
      const opened = await shareOrOpenAttachment(item);
      if (!opened) {
        Alert.alert(
          'Saved locally',
          `Stored offline at:\n${item.name} (${formatFileSize(item.size)})`
        );
      }
    } catch {
      Alert.alert('Unable to open file', `File: ${item.name}`);
    }
  };

  const handleDelete = (item: AttachmentRecord) => {
    Alert.alert('Remove attachment?', `Delete "${item.name}" from this task?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => {
          removeTaskAttachment(item.id);
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        },
      },
    ]);
  };

  return (
    <SurfaceCard
      style={[styles.card, { borderColor: theme.colors.borderWarm }]}
      tone="cream"
    >
      <View style={styles.headerRow}>
        <View style={styles.titleRow}>
          <Paperclip
            color={theme.colors.inkPrimary}
            size={17}
            strokeWidth={2}
          />
          <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>
            Attachments
          </Text>
        </View>
        <Text style={[styles.countText, { color: theme.colors.inkSecondary }]}>
          {attachments.length} saved · max 25 MB
        </Text>
      </View>

      <View style={styles.actionsGrid}>
        <TouchableOpacity
          accessibilityLabel="Attach photo from gallery"
          accessibilityRole="button"
          activeOpacity={0.82}
          disabled={busy || recorderState.isRecording}
          onPress={() => {
            void handlePickPhoto();
          }}
          style={[
            styles.actionBtn,
            { backgroundColor: theme.colors.sandPill },
          ]}
        >
          <ImageIcon
            color={theme.colors.inkPrimary}
            size={15}
            strokeWidth={2.2}
          />
          <Text
            style={[styles.actionBtnText, { color: theme.colors.inkPrimary }]}
          >
            Photo
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          accessibilityLabel="Capture photo with camera"
          accessibilityRole="button"
          activeOpacity={0.82}
          disabled={busy || recorderState.isRecording}
          onPress={() => {
            void handleCaptureCamera();
          }}
          style={[
            styles.actionBtn,
            { backgroundColor: theme.colors.sandPill },
          ]}
        >
          <Camera color={theme.colors.inkPrimary} size={15} strokeWidth={2.2} />
          <Text
            style={[styles.actionBtnText, { color: theme.colors.inkPrimary }]}
          >
            Camera
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          accessibilityLabel="Attach document or file"
          accessibilityRole="button"
          activeOpacity={0.82}
          disabled={busy || recorderState.isRecording}
          onPress={() => {
            void handlePickDocument();
          }}
          style={[
            styles.actionBtn,
            { backgroundColor: theme.colors.sandPill },
          ]}
        >
          <FileText
            color={theme.colors.inkPrimary}
            size={15}
            strokeWidth={2.2}
          />
          <Text
            style={[styles.actionBtnText, { color: theme.colors.inkPrimary }]}
          >
            File
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          accessibilityLabel={
            recorderState.isRecording
              ? 'Stop voice memo recording'
              : 'Record voice memo attachment'
          }
          accessibilityRole="button"
          activeOpacity={0.82}
          disabled={busy}
          onPress={() => {
            void handleToggleVoiceMemo();
          }}
          style={[
            styles.actionBtn,
            {
              backgroundColor: recorderState.isRecording
                ? theme.colors.danger
                : theme.colors.olivePillDark,
            },
          ]}
        >
          {recorderState.isRecording ? (
            <Square
              color={theme.colors.inkOnDark}
              size={14}
              strokeWidth={2.4}
            />
          ) : (
            <Mic color={theme.colors.inkOnDark} size={15} strokeWidth={2.2} />
          )}
          <Text
            style={[styles.actionBtnText, { color: theme.colors.inkOnDark }]}
          >
            {recorderState.isRecording
              ? `Stop (${formatAudioDuration(recorderState.durationMillis / 1000)})`
              : 'Voice Memo'}
          </Text>
        </TouchableOpacity>
      </View>

      {attachments.length === 0 ? (
        <Text style={[styles.emptyText, { color: theme.colors.inkSecondary }]}>
          No attachments yet. Add photos, PDFs, or quick voice notes stored offline inside Dinacharya.
        </Text>
      ) : (
        <View style={styles.list}>
          {attachments.map((item) => {
            if (item.type === 'audio') {
              return (
                <AudioAttachmentRow
                  key={item.id}
                  item={item}
                  onDelete={handleDelete}
                  onOpen={(record) => {
                    void handleOpen(record);
                  }}
                />
              );
            }

            return (
              <View
                key={item.id}
                style={[
                  styles.attachmentRow,
                  {
                    backgroundColor: theme.colors.cardCream,
                    borderColor: theme.colors.borderWarm,
                  },
                ]}
              >
                {item.type === 'image' ? (
                  <Image
                    source={{ uri: item.localUri }}
                    style={[
                      styles.thumb,
                      { backgroundColor: theme.colors.sandPill },
                    ]}
                  />
                ) : (
                  <View
                    style={[
                      styles.fileBadge,
                      { backgroundColor: theme.colors.sandPill },
                    ]}
                  >
                    <FileText
                      color={theme.colors.inkPrimary}
                      size={18}
                      strokeWidth={2}
                    />
                  </View>
                )}

                <TouchableOpacity
                  accessibilityLabel={`Open attachment ${item.name}`}
                  accessibilityRole="button"
                  activeOpacity={0.8}
                  onPress={() => {
                    void handleOpen(item);
                  }}
                  style={styles.itemMetaCol}
                >
                  <Text
                    numberOfLines={1}
                    style={[styles.itemName, { color: theme.colors.inkPrimary }]}
                  >
                    {item.name}
                  </Text>
                  <View style={styles.subMetaRow}>
                    <Text
                      style={[
                        styles.itemSub,
                        { color: theme.colors.inkSecondary },
                      ]}
                    >
                      {item.type === 'image' ? 'Image' : 'Document'} ·{' '}
                      {formatFileSize(item.size)}
                    </Text>
                    <ExternalLink
                      color={theme.colors.inkSecondary}
                      size={12}
                      strokeWidth={2}
                    />
                  </View>
                </TouchableOpacity>

                <TouchableOpacity
                  accessibilityLabel={`Delete ${item.name}`}
                  accessibilityRole="button"
                  activeOpacity={0.8}
                  onPress={() => handleDelete(item)}
                  style={styles.deleteBtn}
                >
                  <Trash2
                    color={theme.colors.danger}
                    size={17}
                    strokeWidth={2}
                  />
                </TouchableOpacity>
              </View>
            );
          })}
        </View>
      )}
    </SurfaceCard>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    padding: 18,
    gap: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 8,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    fontFamily: themeTokens.fonts.display,
    fontSize: 18,
    fontWeight: '700',
  },
  countText: {
    fontSize: 12,
    fontWeight: '600',
  },
  actionsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  actionBtn: {
    minHeight: 42,
    borderRadius: themeTokens.radius.pill,
    paddingHorizontal: 13,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  actionBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  emptyText: {
    fontSize: 13,
    lineHeight: 19,
  },
  list: {
    gap: 8,
  },
  attachmentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: themeTokens.radius.tile,
    padding: 10,
    gap: 10,
  },
  thumb: {
    width: 44,
    height: 44,
    borderRadius: 10,
  },
  fileBadge: {
    width: 44,
    height: 44,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  audioPlayBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemMetaCol: {
    flex: 1,
    gap: 2,
  },
  itemName: {
    fontSize: 14,
    fontWeight: '600',
  },
  subMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  itemSub: {
    fontSize: 12,
    fontWeight: '500',
  },
  deleteBtn: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
