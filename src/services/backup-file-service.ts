import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import { db } from '@/db/client';
import { projects, tags, tasks, taskTags } from '@/db/schema';
import { settingsRepo } from '@/repositories';
import {
  exportTasksToCsv,
  exportWorkspaceJson,
  restoreWorkspaceJson,
  validateBackupPayload,
  type BackupRestoreSummary,
} from '@/services/backup-service';
import { notificationRuntime } from '@/services/notification-runtime';
import { useThemeStore } from '@/stores/theme-store';
import {
  buildBackupFilename,
  formatBackupSummaryCounts,
} from '@/utils/focus-analytics-ui';

export type PickBackupResult =
  | { canceled: true }
  | { canceled: false; valid: false; errors: string[] }
  | {
      canceled: false;
      valid: true;
      filename: string;
      rawJson: string;
      summaryText: string;
    };

async function writeAndShareTextFile(params: {
  filename: string;
  content: string;
  mimeType: string;
  dialogTitle: string;
  uti: string;
}): Promise<{ filename: string; shared: boolean }> {
  if (Platform.OS === 'web') {
    return { filename: params.filename, shared: false };
  }

  const file = new File(Paths.cache, params.filename);
  file.create({ intermediates: true, overwrite: true });
  await file.write(params.content);

  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) {
    return { filename: params.filename, shared: false };
  }

  await Sharing.shareAsync(file.uri, {
    mimeType: params.mimeType,
    dialogTitle: params.dialogTitle,
    UTI: params.uti,
  });

  return { filename: params.filename, shared: true };
}

export async function exportAndShareJsonBackup(
  appVersion: string
): Promise<{ filename: string; shared: boolean }> {
  const rawJson = exportWorkspaceJson(db, appVersion);
  const filename = buildBackupFilename('json');

  return writeAndShareTextFile({
    filename,
    content: rawJson,
    mimeType: 'application/json',
    dialogTitle: 'Export Dinacharya JSON Backup',
    uti: 'public.json',
  });
}

export async function exportAndShareTasksCsv(): Promise<{
  filename: string;
  shared: boolean;
}> {
  const allTasks = db.select().from(tasks).all();
  const allProjects = db.select().from(projects).all();
  const allTags = db.select().from(tags).all();
  const allTaskTags = db.select().from(taskTags).all();

  const csvContent = exportTasksToCsv({
    tasks: allTasks,
    projects: allProjects,
    tags: allTags,
    taskTags: allTaskTags,
  });
  const filename = buildBackupFilename('csv');

  return writeAndShareTextFile({
    filename,
    content: csvContent,
    mimeType: 'text/csv',
    dialogTitle: 'Export Dinacharya Tasks CSV',
    uti: 'public.comma-separated-values-text',
  });
}

export async function pickAndValidateBackupFile(): Promise<PickBackupResult> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['application/json', 'text/plain', '*/*'],
    copyToCacheDirectory: true,
    multiple: false,
  });

  if (result.canceled || !result.assets || result.assets.length === 0) {
    return { canceled: true };
  }

  const asset = result.assets[0];
  let rawJson: string;
  try {
    if (Platform.OS === 'web' && asset.file) {
      rawJson = await asset.file.text();
    } else {
      rawJson = await new File(asset.uri).text();
    }
  } catch {
    return {
      canceled: false,
      valid: false,
      errors: ['Unable to read the selected backup file.'],
    };
  }

  const validation = validateBackupPayload(rawJson);
  if (!validation.valid) {
    return {
      canceled: false,
      valid: false,
      errors: validation.errors,
    };
  }

  return {
    canceled: false,
    valid: true,
    filename: asset.name,
    rawJson,
    summaryText: formatBackupSummaryCounts(validation.summary),
  };
}

export async function executeWorkspaceRestore(
  rawJson: string
): Promise<BackupRestoreSummary> {
  const summary = restoreWorkspaceJson(db, rawJson);

  useThemeStore
    .getState()
    .hydrate(settingsRepo.getPreferences(), settingsRepo.listSmartLists());

  void notificationRuntime.reconcileOnLaunch(true);

  return summary;
}
