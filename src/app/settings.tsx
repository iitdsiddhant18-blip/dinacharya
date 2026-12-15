import Constants from 'expo-constants';
import * as Haptics from 'expo-haptics';
import { router, useFocusEffect } from 'expo-router';
import {
  BellCheck,
  BellRing,
  Check,
  ChevronLeft,
  Cloud,
  CloudOff,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Info,
  LayoutGrid,
  LogIn,
  LogOut,
  Palette,
  RefreshCw,
  RotateCcw,
  Share2,
  Shield,
  Upload,
  User,
} from 'lucide-react-native';
import React, { useCallback, useState } from 'react';
import {
  Alert,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import { useAppTheme } from '@/hooks/use-app-theme';
import { useStatusBarStyle } from '@/hooks/use-status-bar';
import { useTaskViews } from '@/hooks/use-tasks';
import { settingsRepo, type AppPreferences } from '@/repositories';
import {
  executeWorkspaceRestore,
  exportAndShareJsonBackup,
  exportAndShareTasksCsv,
  pickAndValidateBackupFile,
} from '@/services/backup-file-service';
import {
  DEFAULT_APP_LOCK_PREFERENCES,
  formatLockGraceLabel,
  LOCK_TIMEOUT_SECONDS_OPTIONS,
  type AppLockPreferences,
} from '@/services/biometric-lock-service';
import { biometricRuntime } from '@/services/biometric-runtime';
import {
  notificationRuntime,
  type NotificationRuntimeStatus,
} from '@/services/notification-runtime';
import { buildTodayWidgetSnapshot } from '@/services/widget-snapshot-service';
import { authService } from '@/services/auth-service';
import { formatLastSyncedLabel } from '@/services/cloud-sync-logic';
import { cloudSyncRuntime } from '@/services/cloud-sync-runtime';
import { widgetRuntime } from '@/services/widget-runtime';
import { useAuthStore } from '@/stores/auth-store';
import { useSyncStore } from '@/stores/sync-store';
import { useThemeStore } from '@/stores/theme-store';
import { getUserInitials } from '@/utils/auth-helpers';
import {
  ACCENT_PRESETS,
  type AccentColorKey,
  type ThemeMode,
} from '@/theme/palettes';
import { themeTokens } from '@/theme/tokens';

const THEME_OPTIONS: { key: ThemeMode; label: string }[] = [
  { key: 'system', label: 'System' },
  { key: 'light', label: 'Light' },
  { key: 'dark', label: 'Dark' },
  { key: 'amoled', label: 'AMOLED' },
];

const REMINDER_OFFSETS = [0, 5, 15, 30, 60] as const;
const SUMMARY_TIMES = ['07:00', '08:00', '09:00'] as const;
const EVENING_TIMES = ['20:00', '21:00', '22:00'] as const;

export default function SettingsScreen() {
  const theme = useAppTheme();
  useStatusBarStyle(theme.statusBarPrimary);

  const preferences = useThemeStore((s) => s.preferences);
  const setPreferences = useThemeStore((s) => s.setPreferences);
  const authStatus = useAuthStore((s) => s.status);
  const authUser = useAuthStore((s) => s.user);
  const syncStatus = useSyncStore((s) => s.status);
  const lastSyncedAtMs = useSyncStore((s) => s.lastSyncedAtMs);
  const syncLastError = useSyncStore((s) => s.lastError);
  const pendingChanges = useSyncStore((s) => s.pendingChanges);
  const appVersion = Constants.expoConfig?.version ?? 'unknown';

  const [authBusy, setAuthBusy] = useState(false);

  const [notifStatus, setNotifStatus] = useState<NotificationRuntimeStatus>({
    permission: 'undetermined',
    scheduledCount: 0,
  });
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupFeedback, setBackupFeedback] = useState<string | null>(null);
  const [lockPrefs, setLockPrefs] = useState<AppLockPreferences>(
    DEFAULT_APP_LOCK_PREFERENCES
  );
  const [lockBusy, setLockBusy] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [widgetFeedback, setWidgetFeedback] = useState<string | null>(null);
  const { today, completed } = useTaskViews(nowMs);
  const widgetSnapshot = buildTodayWidgetSnapshot([...today, ...completed], nowMs);

  const refreshStatus = useCallback(() => {
    setNowMs(Date.now());
    notificationRuntime.getStatus().then(setNotifStatus).catch(() => {});
    biometricRuntime.getPreferences().then(setLockPrefs).catch(() => {});
  }, []);

  useFocusEffect(
    useCallback(() => {
      refreshStatus();
    }, [refreshStatus])
  );

  const applyPatch = (patch: Partial<AppPreferences>) => {
    const updated = settingsRepo.updatePreferences(patch);
    setPreferences(updated);
    Haptics.selectionAsync().catch(() => {});
    if (
      'dailySummaryEnabled' in patch ||
      'dailySummaryTime' in patch ||
      'eveningReviewEnabled' in patch ||
      'eveningReviewTime' in patch
    ) {
      void notificationRuntime.syncSummaries().then(() => refreshStatus());
    }
  };

  const handleSelectTheme = (mode: ThemeMode) => {
    applyPatch({ themeMode: mode });
  };

  const handleSelectAccent = (accentKey: AccentColorKey) => {
    applyPatch({ accentKey });
  };

  const handleOpenAndroidSettings = () => {
    Linking.openSettings().catch(() => {});
  };

  const handleEnableNotifications = async () => {
    const status = await notificationRuntime.requestPermission();
    refreshStatus();
    if (status === 'denied') {
      Alert.alert(
        'Notifications Disabled',
        'Notification permissions are currently disabled for Dinacharya. Open system settings to enable them.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Open Settings', onPress: handleOpenAndroidSettings },
        ]
      );
    }
  };

  const handleSendTestReminder = async () => {
    const success = await notificationRuntime.sendTestReminder(10);
    refreshStatus();
    if (success) {
      Alert.alert(
        'Test Reminder Scheduled',
        'Test reminder scheduled on reminders_v2 — close or background Dinacharya now; it will ring with alert sound in 10 seconds.'
      );
    } else {
      Alert.alert(
        'Permission Required',
        'Please enable notifications first to send a test reminder.'
      );
    }
  };

  const handleExportJson = async () => {
    if (backupBusy) return;
    setBackupBusy(true);
    setBackupFeedback(null);
    try {
      const result = await exportAndShareJsonBackup(appVersion);
      setBackupFeedback(
        result.shared
          ? `Shared backup ${result.filename}`
          : `Saved backup ${result.filename}`
      );
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => {}
      );
    } catch (err) {
      Alert.alert(
        'Export failed',
        err instanceof Error ? err.message : 'Unable to export JSON backup.'
      );
    } finally {
      setBackupBusy(false);
    }
  };

  const handleExportCsv = async () => {
    if (backupBusy) return;
    setBackupBusy(true);
    setBackupFeedback(null);
    try {
      const result = await exportAndShareTasksCsv();
      setBackupFeedback(
        result.shared
          ? `Shared CSV ${result.filename}`
          : `Saved CSV ${result.filename}`
      );
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => {}
      );
    } catch (err) {
      Alert.alert(
        'CSV export failed',
        err instanceof Error ? err.message : 'Unable to export CSV file.'
      );
    } finally {
      setBackupBusy(false);
    }
  };

  const handleRestoreBackup = async () => {
    if (backupBusy) return;
    setBackupBusy(true);
    setBackupFeedback(null);
    try {
      const picked = await pickAndValidateBackupFile();
      if (picked.canceled) {
        return;
      }
      if (!picked.valid) {
        Alert.alert(
          'Invalid backup file',
          picked.errors.slice(0, 5).join('\n')
        );
        return;
      }

      Alert.alert(
        'Restore workspace?',
        `This will replace your current data with "${picked.filename}":\n\n${picked.summaryText}`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Restore',
            style: 'destructive',
            onPress: () => {
              void (async () => {
                setBackupBusy(true);
                try {
                  const summary = await executeWorkspaceRestore(picked.rawJson);
                  void widgetRuntime.refreshTodayWidget();
                  setNowMs(Date.now());
                  setBackupFeedback(
                    `Restored ${summary.counts.tasks} tasks, ${summary.counts.habits} habits & ${summary.counts.focusSessions} sessions.`
                  );
                  Haptics.notificationAsync(
                    Haptics.NotificationFeedbackType.Success
                  ).catch(() => {});
                } catch (err) {
                  Alert.alert(
                    'Restore failed',
                    err instanceof Error
                      ? err.message
                      : 'Failed to restore backup payload.'
                  );
                } finally {
                  setBackupBusy(false);
                }
              })();
            },
          },
        ]
      );
    } catch (err) {
      Alert.alert(
        'Restore failed',
        err instanceof Error ? err.message : 'Could not open backup file.'
      );
    } finally {
      setBackupBusy(false);
    }
  };

  const handleToggleAppLock = async () => {
    if (lockBusy) return;
    setLockBusy(true);
    try {
      if (lockPrefs.enabled) {
        const saved = await biometricRuntime.savePreferences({
          ...lockPrefs,
          enabled: false,
        });
        setLockPrefs(saved);
        Haptics.selectionAsync().catch(() => {});
        return;
      }

      const capability = await biometricRuntime.checkDeviceCapability();
      if (!capability.supported) {
        Alert.alert(
          'Biometric Lock Unavailable',
          capability.reason ??
            'Enroll a fingerprint, face unlock, or screen lock first.'
        );
        return;
      }

      const verified = await biometricRuntime.authenticate(
        'Confirm your identity to enable App Lock'
      );
      if (!verified) {
        return;
      }

      const saved = await biometricRuntime.savePreferences({
        ...lockPrefs,
        enabled: true,
      });
      setLockPrefs(saved);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => {}
      );
    } finally {
      setLockBusy(false);
    }
  };

  const handleSelectGraceSeconds = async (graceSeconds: number) => {
    if (lockBusy) return;
    setLockBusy(true);
    try {
      const saved = await biometricRuntime.savePreferences({
        ...lockPrefs,
        graceSeconds,
      });
      setLockPrefs(saved);
      Haptics.selectionAsync().catch(() => {});
    } finally {
      setLockBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    if (authBusy) return;
    setAuthBusy(true);
    try {
      const outcome = await authService.signInWithGoogle();
      if (outcome.ok) {
        await cloudSyncRuntime.syncOnSignIn();
        setNowMs(Date.now());
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
          () => {}
        );
      } else if (!outcome.canceled) {
        Alert.alert(
          'Sign-In Failed',
          outcome.error ?? 'Unable to sign in with Google right now.'
        );
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSyncNow = async () => {
    if (authBusy || syncStatus === 'syncing') return;
    setAuthBusy(true);
    try {
      const res = await cloudSyncRuntime.syncNow();
      setNowMs(Date.now());
      if (res.ok) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
          () => {}
        );
      } else if (res.error) {
        Alert.alert('Cloud Sync', res.error);
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleRestoreFromCloud = () => {
    if (authBusy || syncStatus === 'syncing') return;
    Alert.alert(
      'Restore from Cloud?',
      'This will replace your current local tasks, habits, and settings with your latest cloud backup.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Restore',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setAuthBusy(true);
              try {
                const res = await cloudSyncRuntime.forceRestoreFromCloud();
                setNowMs(Date.now());
                if (res.ok && res.restored) {
                  Haptics.notificationAsync(
                    Haptics.NotificationFeedbackType.Success
                  ).catch(() => {});
                  Alert.alert(
                    'Cloud Restore Complete',
                    'Your workspace has been restored from your cloud backup.'
                  );
                } else {
                  Alert.alert(
                    'Restore Failed',
                    res.error ?? 'Could not restore workspace from Cloud Sync.'
                  );
                }
              } finally {
                setAuthBusy(false);
              }
            })();
          },
        },
      ]
    );
  };

  const handleSignOut = () => {
    if (authBusy) return;
    Alert.alert(
      'Sign out?',
      'Your local tasks and habits stay safely on this device. Sign out of your Google account?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Sign Out',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setAuthBusy(true);
              try {
                await authService.signOut();
                Haptics.selectionAsync().catch(() => {});
                router.replace('/login');
              } finally {
                setAuthBusy(false);
              }
            })();
          },
        },
      ]
    );
  };

  const statusText =
    notifStatus.permission === 'granted'
      ? `Notifications: Active · ${notifStatus.scheduledCount} scheduled`
      : notifStatus.permission === 'denied'
        ? 'Notifications: Denied'
        : 'Notifications: Not enabled yet';

  const syncStatusLabel =
    syncStatus === 'syncing'
      ? 'Syncing...'
      : syncStatus === 'offline'
        ? 'Offline'
        : syncStatus === 'error'
          ? 'Sync Error'
          : pendingChanges
            ? 'Pending Changes'
            : syncStatus === 'synced'
              ? 'Synced'
              : 'Ready';

  return (
    <ScreenBackground variant="cream">
      <SafeAreaView edges={['top']} style={styles.safe}>
        <View style={styles.header}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Go back"
            activeOpacity={0.8}
            onPress={() => router.back()}
            style={[styles.backBtn, { borderColor: theme.colors.inkPrimary }]}
          >
            <ChevronLeft color={theme.colors.inkPrimary} size={22} strokeWidth={2} />
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: theme.colors.inkPrimary }]}>
            Settings
          </Text>
        </View>

        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <SurfaceCard
            tone="cream"
            style={[styles.card, { borderColor: theme.colors.borderWarm }]}
          >
            <View style={styles.cardHeader}>
              <User color={theme.colors.inkPrimary} size={18} strokeWidth={2} />
              <Text style={[styles.cardTitle, { color: theme.colors.inkPrimary }]}>
                Account
              </Text>
            </View>

            {authStatus === 'signed_in' ? (
              <>
                <View style={styles.accountRow}>
                  <View
                    style={[
                      styles.avatarCircle,
                      { backgroundColor: theme.colors.cardMint },
                    ]}
                  >
                    <Text
                      style={[
                        styles.avatarInitials,
                        { color: themeTokens.colors.inkPrimary },
                      ]}
                    >
                      {getUserInitials(authUser?.fullName, authUser?.email)}
                    </Text>
                  </View>
                  <View style={styles.accountMeta}>
                    <Text
                      numberOfLines={1}
                      style={[styles.accountName, { color: theme.colors.inkPrimary }]}
                    >
                      {authUser?.fullName ?? 'Google Account'}
                    </Text>
                    {authUser?.email ? (
                      <Text
                        numberOfLines={1}
                        style={[styles.accountEmail, { color: theme.colors.inkSecondary }]}
                      >
                        {authUser.email}
                      </Text>
                    ) : null}
                  </View>
                </View>

                <View
                  style={[
                    styles.notifStatusBox,
                    {
                      borderWidth: 1,
                      borderColor: theme.colors.borderWarm,
                    },
                  ]}
                >
                  <View style={styles.notifStatusHeader}>
                    {syncStatus === 'offline' || syncStatus === 'error' ? (
                      <CloudOff
                        color={
                          syncStatus === 'error'
                            ? theme.colors.danger
                            : theme.colors.inkSecondary
                        }
                        size={16}
                        strokeWidth={2}
                      />
                    ) : (
                      <Cloud color={theme.colors.success} size={16} strokeWidth={2} />
                    )}
                    <Text
                      style={[
                        styles.notifStatusText,
                        { color: theme.colors.inkPrimary, flex: 1 },
                      ]}
                    >
                      Cloud Sync · {syncStatusLabel}
                    </Text>
                  </View>

                  <Text style={[styles.bodyText, { color: theme.colors.inkSecondary }]}>
                    {formatLastSyncedLabel(lastSyncedAtMs, nowMs)}
                  </Text>

                  {(syncStatus === 'offline' || syncStatus === 'error') &&
                  syncLastError ? (
                    <Text
                      style={[
                        styles.backupFeedbackText,
                        {
                          color:
                            syncStatus === 'error'
                              ? theme.colors.danger
                              : theme.colors.inkSecondary,
                        },
                      ]}
                    >
                      {syncLastError}
                    </Text>
                  ) : null}

                  <View style={styles.notifActionRow}>
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel="Sync Now"
                      accessibilityState={{
                        disabled: authBusy || syncStatus === 'syncing',
                      }}
                      activeOpacity={0.85}
                      disabled={authBusy || syncStatus === 'syncing'}
                      onPress={() => {
                        void handleSyncNow();
                      }}
                      style={[
                        styles.notifActionBtn,
                        {
                          backgroundColor: theme.colors.accent,
                          opacity: authBusy || syncStatus === 'syncing' ? 0.6 : 1,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.notifActionBtnText,
                          { color: theme.colors.inkOnAccent },
                        ]}
                      >
                        {syncStatus === 'syncing' ? 'Syncing...' : 'Sync Now'}
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel="Restore from Cloud"
                      accessibilityState={{
                        disabled: authBusy || syncStatus === 'syncing',
                      }}
                      activeOpacity={0.85}
                      disabled={authBusy || syncStatus === 'syncing'}
                      onPress={handleRestoreFromCloud}
                      style={[
                        styles.notifActionBtn,
                        {
                          backgroundColor: theme.colors.sandPill,
                          opacity: authBusy || syncStatus === 'syncing' ? 0.6 : 1,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.notifActionBtnText,
                          { color: theme.colors.inkPrimary },
                        ]}
                      >
                        Restore from Cloud
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>

                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Sign Out"
                  accessibilityState={{ disabled: authBusy }}
                  activeOpacity={0.85}
                  disabled={authBusy}
                  onPress={handleSignOut}
                  style={[
                    styles.actionBtn,
                    {
                      backgroundColor: theme.colors.sandPill,
                      opacity: authBusy ? 0.6 : 1,
                    },
                  ]}
                >
                  <LogOut color={theme.colors.inkPrimary} size={16} strokeWidth={2.2} />
                  <Text style={[styles.pillText, { color: theme.colors.inkPrimary }]}>
                    Sign Out
                  </Text>
                </TouchableOpacity>
              </>
            ) : (
              <>
                <View style={styles.accountRow}>
                  <View
                    style={[
                      styles.avatarCircle,
                      { backgroundColor: theme.colors.sandPill },
                    ]}
                  >
                    <Text
                      style={[
                        styles.avatarInitials,
                        { color: theme.colors.inkPrimary },
                      ]}
                    >
                      D
                    </Text>
                  </View>
                  <View style={styles.accountMeta}>
                    <Text style={[styles.accountName, { color: theme.colors.inkPrimary }]}>
                      Offline Guest Mode
                    </Text>
                    <Text style={[styles.accountEmail, { color: theme.colors.inkSecondary }]}>
                      Tasks stay local on your device. Sign in to connect your Google profile.
                    </Text>
                  </View>
                </View>

                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Sign in with Google"
                  accessibilityState={{ disabled: authBusy }}
                  activeOpacity={0.85}
                  disabled={authBusy}
                  onPress={() => {
                    void handleGoogleSignIn();
                  }}
                  style={[
                    styles.actionBtn,
                    {
                      backgroundColor: theme.colors.accent,
                      opacity: authBusy ? 0.6 : 1,
                    },
                  ]}
                >
                  <LogIn color={theme.colors.inkOnAccent} size={16} strokeWidth={2.2} />
                  <Text style={[styles.pillText, { color: theme.colors.inkOnAccent }]}>
                    Sign in with Google
                  </Text>
                </TouchableOpacity>
              </>
            )}
          </SurfaceCard>

          <SurfaceCard
            tone="cream"
            style={[styles.card, { borderColor: theme.colors.borderWarm }]}
          >
            <View style={styles.cardHeader}>
              <Palette color={theme.colors.inkPrimary} size={18} strokeWidth={2} />
              <Text style={[styles.cardTitle, { color: theme.colors.inkPrimary }]}>
                Appearance
              </Text>
            </View>

            <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>
              Theme mode
            </Text>
            <View style={styles.pillRow}>
              {THEME_OPTIONS.map((opt) => {
                const active = preferences.themeMode === opt.key;
                return (
                  <Pressable
                    key={opt.key}
                    accessibilityRole="radio"
                    accessibilityLabel={`Theme mode ${opt.label}`}
                    accessibilityState={{ selected: active }}
                    onPress={() => handleSelectTheme(opt.key)}
                    style={[
                      styles.pill,
                      {
                        backgroundColor: active
                          ? theme.colors.accent
                          : theme.colors.sandPill,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.pillText,
                        {
                          color: active
                            ? theme.colors.inkOnAccent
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

            <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>
              Accent color
            </Text>
            <View style={styles.swatchRow}>
              {ACCENT_PRESETS.map((preset) => {
                const selected = preferences.accentKey === preset.key;
                return (
                  <TouchableOpacity
                    key={preset.key}
                    accessibilityRole="radio"
                    accessibilityLabel={`Accent ${preset.label}`}
                    accessibilityState={{ selected }}
                    activeOpacity={0.85}
                    onPress={() => handleSelectAccent(preset.key)}
                    style={[styles.swatch, { backgroundColor: preset.hex }]}
                  >
                    {selected ? (
                      <Check color={preset.inkOnAccent} size={18} strokeWidth={2.8} />
                    ) : null}
                  </TouchableOpacity>
                );
              })}
            </View>
          </SurfaceCard>

          <SurfaceCard
            tone="cream"
            style={[styles.card, { borderColor: theme.colors.borderWarm }]}
          >
            <View style={styles.cardHeader}>
              <BellRing color={theme.colors.inkPrimary} size={18} strokeWidth={2} />
              <Text style={[styles.cardTitle, { color: theme.colors.inkPrimary }]}>
                Routine & Reminders
              </Text>
            </View>

            <View style={styles.notifStatusBox}>
              <View style={styles.notifStatusHeader}>
                <BellCheck
                  color={
                    notifStatus.permission === 'granted'
                      ? theme.colors.accent
                      : theme.colors.inkSecondary
                  }
                  size={16}
                  strokeWidth={2.2}
                />
                <Text style={[styles.notifStatusText, { color: theme.colors.inkPrimary }]}>
                  {statusText}
                </Text>
              </View>
              <View style={styles.notifActionRow}>
                {notifStatus.permission !== 'granted' ? (
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel="Enable Notifications"
                    activeOpacity={0.82}
                    onPress={handleEnableNotifications}
                    style={[styles.notifActionBtn, { backgroundColor: theme.colors.accent }]}
                  >
                    <Text style={[styles.notifActionBtnText, { color: theme.colors.inkOnAccent }]}>
                      Enable Notifications
                    </Text>
                  </TouchableOpacity>
                ) : null}
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Send 10s Test Reminder"
                  activeOpacity={0.82}
                  onPress={handleSendTestReminder}
                  style={[styles.notifActionBtn, { backgroundColor: theme.colors.sandPill }]}
                >
                  <Text style={[styles.notifActionBtnText, { color: theme.colors.inkPrimary }]}>
                    Send 10s Test Reminder
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>
              Default reminder lead time
            </Text>
            <View style={styles.pillRow}>
              {REMINDER_OFFSETS.map((min) => {
                const active = preferences.defaultReminderOffsetMin === min;
                return (
                  <Pressable
                    key={min}
                    accessibilityRole="radio"
                    accessibilityLabel={`Remind ${min} minutes before`}
                    accessibilityState={{ selected: active }}
                    onPress={() => applyPatch({ defaultReminderOffsetMin: min })}
                    style={[
                      styles.pill,
                      {
                        backgroundColor: active
                          ? theme.colors.olivePillDark
                          : theme.colors.sandPill,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.pillText,
                        {
                          color: active
                            ? theme.colors.inkOnDark
                            : theme.colors.inkPrimary,
                        },
                      ]}
                    >
                      {min === 0 ? 'At time' : `${min}m`}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>
              Week starts on
            </Text>
            <View style={styles.pillRow}>
              {(['monday', 'sunday'] as const).map((day) => {
                const active = preferences.weekStartDay === day;
                return (
                  <Pressable
                    key={day}
                    accessibilityRole="radio"
                    accessibilityLabel={`Week starts on ${day}`}
                    accessibilityState={{ selected: active }}
                    onPress={() => applyPatch({ weekStartDay: day })}
                    style={[
                      styles.pill,
                      {
                        backgroundColor: active
                          ? theme.colors.olivePillDark
                          : theme.colors.sandPill,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.pillText,
                        {
                          color: active
                            ? theme.colors.inkOnDark
                            : theme.colors.inkPrimary,
                        },
                      ]}
                    >
                      {day === 'monday' ? 'Monday' : 'Sunday'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>
              Daily summary time
            </Text>
            <View style={styles.pillRow}>
              <Pressable
                accessibilityRole="switch"
                accessibilityLabel="Toggle daily summary"
                accessibilityState={{ checked: preferences.dailySummaryEnabled }}
                onPress={() =>
                  applyPatch({
                    dailySummaryEnabled: !preferences.dailySummaryEnabled,
                  })
                }
                style={[
                  styles.pill,
                  {
                    backgroundColor: preferences.dailySummaryEnabled
                      ? theme.colors.accent
                      : theme.colors.sandPill,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.pillText,
                    {
                      color: preferences.dailySummaryEnabled
                        ? theme.colors.inkOnAccent
                        : theme.colors.inkPrimary,
                    },
                  ]}
                >
                  {preferences.dailySummaryEnabled ? 'On' : 'Off'}
                </Text>
              </Pressable>

              {preferences.dailySummaryEnabled
                ? SUMMARY_TIMES.map((time) => {
                    const active = preferences.dailySummaryTime === time;
                    return (
                      <Pressable
                        key={time}
                        accessibilityRole="radio"
                        accessibilityLabel={`Daily summary ${time}`}
                        accessibilityState={{ selected: active }}
                        onPress={() => applyPatch({ dailySummaryTime: time })}
                        style={[
                          styles.pill,
                          {
                            backgroundColor: active
                              ? theme.colors.olivePillDark
                              : theme.colors.sandPill,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.pillText,
                            {
                              color: active
                                ? theme.colors.inkOnDark
                                : theme.colors.inkPrimary,
                            },
                          ]}
                        >
                          {time}
                        </Text>
                      </Pressable>
                    );
                  })
                : null}
            </View>

            <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>
              Evening review time
            </Text>
            <View style={styles.pillRow}>
              <Pressable
                accessibilityRole="switch"
                accessibilityLabel="Toggle evening review"
                accessibilityState={{ checked: preferences.eveningReviewEnabled }}
                onPress={() =>
                  applyPatch({
                    eveningReviewEnabled: !preferences.eveningReviewEnabled,
                  })
                }
                style={[
                  styles.pill,
                  {
                    backgroundColor: preferences.eveningReviewEnabled
                      ? theme.colors.accent
                      : theme.colors.sandPill,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.pillText,
                    {
                      color: preferences.eveningReviewEnabled
                        ? theme.colors.inkOnAccent
                        : theme.colors.inkPrimary,
                    },
                  ]}
                >
                  {preferences.eveningReviewEnabled ? 'On' : 'Off'}
                </Text>
              </Pressable>

              {preferences.eveningReviewEnabled
                ? EVENING_TIMES.map((time) => {
                    const active = preferences.eveningReviewTime === time;
                    return (
                      <Pressable
                        key={time}
                        accessibilityRole="radio"
                        accessibilityLabel={`Evening review ${time}`}
                        accessibilityState={{ selected: active }}
                        onPress={() => applyPatch({ eveningReviewTime: time })}
                        style={[
                          styles.pill,
                          {
                            backgroundColor: active
                              ? theme.colors.olivePillDark
                              : theme.colors.sandPill,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.pillText,
                            {
                              color: active
                                ? theme.colors.inkOnDark
                                : theme.colors.inkPrimary,
                            },
                          ]}
                        >
                          {time}
                        </Text>
                      </Pressable>
                    );
                  })
                : null}
            </View>
          </SurfaceCard>

          <SurfaceCard
            tone="cream"
            style={[styles.card, { borderColor: theme.colors.borderWarm }]}
          >
            <View style={styles.cardHeader}>
              <Shield color={theme.colors.inkPrimary} size={18} strokeWidth={2} />
              <Text style={[styles.cardTitle, { color: theme.colors.inkPrimary }]}>
                Security & App Lock
              </Text>
            </View>
            <Text style={[styles.bodyText, { color: theme.colors.inkSecondary }]}>
              Require fingerprint, face unlock, or device passcode when opening Dinacharya.
            </Text>

            <View style={styles.pillRow}>
              <Pressable
                accessibilityRole="switch"
                accessibilityLabel="Toggle biometric app lock"
                accessibilityState={{ checked: lockPrefs.enabled, disabled: lockBusy }}
                disabled={lockBusy}
                onPress={() => {
                  void handleToggleAppLock();
                }}
                style={[
                  styles.pill,
                  {
                    backgroundColor: lockPrefs.enabled
                      ? theme.colors.accent
                      : theme.colors.sandPill,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.pillText,
                    {
                      color: lockPrefs.enabled
                        ? theme.colors.inkOnAccent
                        : theme.colors.inkPrimary,
                    },
                  ]}
                >
                  {lockPrefs.enabled ? 'App Lock On' : 'App Lock Off'}
                </Text>
              </Pressable>
            </View>

            {lockPrefs.enabled ? (
              <>
                <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>
                  Lock timeout after leaving app
                </Text>
                <View style={styles.pillRow}>
                  {LOCK_TIMEOUT_SECONDS_OPTIONS.map((sec) => {
                    const active = lockPrefs.graceSeconds === sec;
                    return (
                      <Pressable
                        key={sec}
                        accessibilityRole="radio"
                        accessibilityLabel={`Lock ${formatLockGraceLabel(sec)}`}
                        accessibilityState={{ selected: active }}
                        onPress={() => {
                          void handleSelectGraceSeconds(sec);
                        }}
                        style={[
                          styles.pill,
                          {
                            backgroundColor: active
                              ? theme.colors.olivePillDark
                              : theme.colors.sandPill,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.pillText,
                            {
                              color: active
                                ? theme.colors.inkOnDark
                                : theme.colors.inkPrimary,
                            },
                          ]}
                        >
                          {formatLockGraceLabel(sec)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </>
            ) : null}
          </SurfaceCard>

          <SurfaceCard
            tone="cream"
            style={[styles.card, { borderColor: theme.colors.borderWarm }]}
          >
            <View style={styles.cardHeader}>
              <Download color={theme.colors.inkPrimary} size={18} strokeWidth={2} />
              <Text style={[styles.cardTitle, { color: theme.colors.inkPrimary }]}>
                Backup & Export
              </Text>
            </View>
            <Text style={[styles.bodyText, { color: theme.colors.inkSecondary }]}>
              Export your complete Dinacharya workspace as versioned JSON, share tasks as RFC 4180 CSV, or restore safely from a backup file.
            </Text>

            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Export JSON Backup"
              accessibilityState={{ disabled: backupBusy }}
              activeOpacity={0.85}
              disabled={backupBusy}
              onPress={() => {
                void handleExportJson();
              }}
              style={[
                styles.actionBtn,
                {
                  backgroundColor: theme.colors.accent,
                  opacity: backupBusy ? 0.6 : 1,
                },
              ]}
            >
              <Download color={theme.colors.inkOnAccent} size={16} strokeWidth={2.2} />
              <Text style={[styles.pillText, { color: theme.colors.inkOnAccent }]}>
                Export JSON Backup
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Export Tasks CSV"
              accessibilityState={{ disabled: backupBusy }}
              activeOpacity={0.85}
              disabled={backupBusy}
              onPress={() => {
                void handleExportCsv();
              }}
              style={[
                styles.actionBtn,
                {
                  backgroundColor: theme.colors.sandPill,
                  opacity: backupBusy ? 0.6 : 1,
                },
              ]}
            >
              <FileSpreadsheet color={theme.colors.inkPrimary} size={16} strokeWidth={2.2} />
              <Text style={[styles.pillText, { color: theme.colors.inkPrimary }]}>
                Export Tasks CSV
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Restore from JSON Backup"
              accessibilityState={{ disabled: backupBusy }}
              activeOpacity={0.85}
              disabled={backupBusy}
              onPress={() => {
                void handleRestoreBackup();
              }}
              style={[
                styles.actionBtn,
                {
                  backgroundColor: theme.colors.olivePillDark,
                  opacity: backupBusy ? 0.6 : 1,
                },
              ]}
            >
              <Upload color={theme.colors.inkOnDark} size={16} strokeWidth={2.2} />
              <Text style={[styles.pillText, { color: theme.colors.inkOnDark }]}>
                Restore from JSON Backup
              </Text>
            </TouchableOpacity>

            {backupFeedback ? (
              <Text style={[styles.backupFeedbackText, { color: theme.colors.success }]}>
                {backupFeedback}
              </Text>
            ) : null}
          </SurfaceCard>

          <SurfaceCard
            tone="cream"
            style={[styles.card, { borderColor: theme.colors.borderWarm }]}
          >
            <View style={styles.cardHeader}>
              <LayoutGrid color={theme.colors.inkPrimary} size={18} strokeWidth={2} />
              <Text style={[styles.cardTitle, { color: theme.colors.inkPrimary }]}>
                Home Widget & Share Intake
              </Text>
            </View>
            <Text style={[styles.bodyText, { color: theme.colors.inkSecondary }]}>
              Pin the Dinacharya Today widget on your Android launcher for quick task capture & completion, or share links/text from other apps directly to Dinacharya.
            </Text>

            <View
              style={[
                styles.notifStatusBox,
                {
                  borderWidth: 1,
                  borderColor: theme.colors.borderWarm,
                },
              ]}
            >
              <Text style={[styles.notifStatusText, { color: theme.colors.inkPrimary }]}>
                Widget Snapshot · {widgetSnapshot.dateLabel}
              </Text>
              <Text style={[styles.bodyText, { color: theme.colors.inkSecondary }]}>
                {widgetSnapshot.openCount} open · {widgetSnapshot.overdueCount} overdue ·{' '}
                {widgetSnapshot.completedTodayCount} done today
              </Text>
              {widgetSnapshot.topTasks.slice(0, 3).map((item) => (
                <Text
                  key={item.id}
                  numberOfLines={1}
                  style={[styles.bodyText, { color: theme.colors.inkPrimary }]}
                >
                  • {item.title} ({item.timeLabel})
                </Text>
              ))}
              {widgetSnapshot.topTasks.length === 0 ? (
                <Text style={[styles.bodyText, { color: theme.colors.inkSecondary }]}>
                  All clear for today.
                </Text>
              ) : null}
            </View>

            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Refresh Home Widget"
              activeOpacity={0.85}
              onPress={() => {
                void (async () => {
                  const freshNow = Date.now();
                  setNowMs(freshNow);
                  await widgetRuntime.refreshTodayWidget();
                  setWidgetFeedback('Home-screen widget refresh requested.');
                  Haptics.selectionAsync().catch(() => {});
                })();
              }}
              style={[styles.actionBtn, { backgroundColor: theme.colors.accent }]}
            >
              <RefreshCw color={theme.colors.inkOnAccent} size={16} strokeWidth={2.2} />
              <Text style={[styles.pillText, { color: theme.colors.inkOnAccent }]}>
                Refresh Home Widget
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Test Share Intake"
              activeOpacity={0.85}
              onPress={() =>
                router.push({
                  pathname: '/share',
                  params: {
                    subject: 'Try Dinacharya Share Intake',
                    text: 'Review Today priorities tomorrow at 9am https://dinacharya.app',
                  },
                })
              }
              style={[styles.actionBtn, { backgroundColor: theme.colors.sandPill }]}
            >
              <Share2 color={theme.colors.inkPrimary} size={16} strokeWidth={2.2} />
              <Text style={[styles.pillText, { color: theme.colors.inkPrimary }]}>
                Open Share Intake
              </Text>
            </TouchableOpacity>

            {widgetFeedback ? (
              <Text style={[styles.backupFeedbackText, { color: theme.colors.success }]}>
                {widgetFeedback}
              </Text>
            ) : null}
          </SurfaceCard>

          <SurfaceCard
            tone="cream"
            style={[styles.card, { borderColor: theme.colors.borderWarm }]}
          >
            <Text style={[styles.cardTitle, { color: theme.colors.inkPrimary }]}>
              Android & OPPO Battery Guide
            </Text>
            <Text style={[styles.bodyText, { color: theme.colors.inkSecondary }]}>
              To ensure reminders fire on time even when Dinacharya is closed on ColorOS / Android:
              {'\n'}1. Open App Info → Battery usage → Allow background activity.
              {'\n'}2. Disable battery optimization for Dinacharya.
              {'\n'}3. Enable Auto-launch so alarms survive device reboots.
            </Text>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Open Android app settings"
              activeOpacity={0.85}
              onPress={handleOpenAndroidSettings}
              style={[styles.actionBtn, { backgroundColor: theme.colors.sandPill }]}
            >
              <ExternalLink color={theme.colors.inkPrimary} size={16} strokeWidth={2.2} />
              <Text style={[styles.pillText, { color: theme.colors.inkPrimary }]}>
                Open Device App Settings
              </Text>
            </TouchableOpacity>
          </SurfaceCard>

          <SurfaceCard
            tone="cream"
            style={[styles.card, { borderColor: theme.colors.borderWarm }]}
          >
            <View style={styles.cardHeader}>
              <Info color={theme.colors.inkPrimary} size={18} strokeWidth={2} />
              <Text style={[styles.cardTitle, { color: theme.colors.inkPrimary }]}>
                About Dinacharya
              </Text>
            </View>
            <Text style={[styles.bodyText, { color: theme.colors.inkSecondary }]}>
              Version {appVersion} · 100% Local-first SQLite · Offline by design.
            </Text>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Replay welcome onboarding"
              activeOpacity={0.85}
              onPress={() => router.push('/onboarding')}
              style={[styles.actionBtn, { backgroundColor: theme.colors.sandPill }]}
            >
              <RotateCcw color={theme.colors.inkPrimary} size={16} strokeWidth={2.2} />
              <Text style={[styles.pillText, { color: theme.colors.inkPrimary }]}>
                Replay Onboarding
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
    gap: 12,
    paddingHorizontal: themeTokens.spacing.screenHorizontal,
    paddingVertical: themeTokens.spacing.md,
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
    fontSize: 24,
    fontWeight: '700',
  },
  content: {
    paddingHorizontal: themeTokens.spacing.screenHorizontal,
    paddingTop: 6,
    paddingBottom: 48,
    gap: 16,
  },
  card: {
    borderWidth: 1,
    padding: 18,
    gap: 12,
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
  label: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginTop: 4,
  },
  pillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  pill: {
    minHeight: 40,
    borderRadius: themeTokens.radius.pill,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillText: {
    fontSize: 13,
    fontWeight: '700',
  },
  swatchRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  swatch: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bodyText: {
    fontSize: 13,
    lineHeight: 20,
  },
  actionBtn: {
    minHeight: themeTokens.touchTargetMin,
    borderRadius: themeTokens.radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 4,
  },
  notifStatusBox: {
    padding: 12,
    borderRadius: themeTokens.radius.card,
    backgroundColor: 'rgba(0, 0, 0, 0.03)',
    gap: 10,
    marginVertical: 4,
  },
  notifStatusHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  notifStatusText: {
    fontSize: 13,
    fontWeight: '600',
  },
  notifActionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  notifActionBtn: {
    minHeight: 38,
    borderRadius: themeTokens.radius.pill,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notifActionBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  backupFeedbackText: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 2,
  },
  accountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatarCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitials: {
    fontSize: 18,
    fontWeight: '700',
  },
  accountMeta: {
    flex: 1,
    gap: 2,
  },
  accountName: {
    fontSize: 15,
    fontWeight: '700',
  },
  accountEmail: {
    fontSize: 13,
    lineHeight: 18,
  },
});
