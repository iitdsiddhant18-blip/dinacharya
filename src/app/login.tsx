import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Image,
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
import { authService } from '@/services/auth-service';
import { cloudSyncRuntime } from '@/services/cloud-sync-runtime';
import { useThemeStore } from '@/stores/theme-store';
import { themeTokens } from '@/theme/tokens';

export default function LoginScreen() {
  const theme = useAppTheme();
  useStatusBarStyle(theme.statusBarPrimary);

  const onboardingCompleted = useThemeStore(
    (s) => s.preferences.onboardingCompleted
  );
  const [busy, setBusy] = useState(false);
  const [syncingWorkspace, setSyncingWorkspace] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const navigateAfterAuth = (completed: boolean = onboardingCompleted) => {
    router.replace(completed ? '/(tabs)/today' : '/onboarding');
  };

  const handleGoogleSignIn = async () => {
    if (busy) return;
    setBusy(true);
    setSyncingWorkspace(false);
    setErrorMessage(null);
    try {
      const outcome = await authService.signInWithGoogle();
      if (outcome.ok) {
        setSyncingWorkspace(true);
        await cloudSyncRuntime.syncOnSignIn();
        const latestOnboardingCompleted =
          useThemeStore.getState().preferences.onboardingCompleted;
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
          () => {}
        );
        navigateAfterAuth(latestOnboardingCompleted);
        return;
      }
      if (!outcome.canceled) {
        setErrorMessage(
          outcome.error ?? 'Unable to sign in with Google right now.'
        );
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to sign in with Google right now.'
      );
    } finally {
      setSyncingWorkspace(false);
      setBusy(false);
    }
  };

  const handleContinueOffline = async () => {
    if (busy) return;
    setBusy(true);
    setErrorMessage(null);
    try {
      await authService.continueAsGuest();
      Haptics.selectionAsync().catch(() => {});
      navigateAfterAuth();
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScreenBackground variant="cream">
      <SafeAreaView edges={['top', 'bottom']} style={styles.safe}>
        <View style={styles.container}>
          <View style={styles.brandBlock}>
            <Image
              accessibilityLabel="Dinacharya smiling notebook icon"
              source={require('../../assets/images/icon.png')}
              style={[
                styles.mascot,
                { borderColor: theme.colors.borderWarm },
              ]}
            />
            <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>
              Dinacharya
            </Text>
            <Text style={[styles.subtitle, { color: theme.colors.inkSecondary }]}>
              Plan your day calmly — offline-first, fast, and yours.
            </Text>
          </View>

          <View style={styles.actionsBlock}>
            {errorMessage ? (
              <SurfaceCard
                tone="cream"
                style={[styles.errorCard, { borderColor: theme.colors.danger }]}
              >
                <Text style={[styles.errorText, { color: theme.colors.danger }]}>
                  {errorMessage}
                </Text>
              </SurfaceCard>
            ) : null}

            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Continue with Google"
              accessibilityState={{ busy, disabled: busy }}
              activeOpacity={0.85}
              disabled={busy}
              onPress={() => {
                void handleGoogleSignIn();
              }}
              style={[
                styles.googleBtn,
                {
                  backgroundColor: theme.colors.accent,
                  opacity: busy ? 0.72 : 1,
                },
              ]}
            >
              {busy ? (
                <ActivityIndicator color={theme.colors.inkOnAccent} size="small" />
              ) : null}
              <Text style={[styles.googleBtnText, { color: theme.colors.inkOnAccent }]}>
                {syncingWorkspace ? 'Syncing your workspace...' : 'Continue with Google'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Continue offline"
              accessibilityState={{ disabled: busy }}
              activeOpacity={0.82}
              disabled={busy}
              onPress={() => {
                void handleContinueOffline();
              }}
              style={[
                styles.offlineBtn,
                {
                  backgroundColor: theme.colors.sandPill,
                  opacity: busy ? 0.65 : 1,
                },
              ]}
            >
              <Text style={[styles.offlineBtnText, { color: theme.colors.inkPrimary }]}>
                Continue offline
              </Text>
            </TouchableOpacity>

            <Text style={[styles.caption, { color: theme.colors.inkSecondary }]}>
              Your tasks stay in local SQLite on your device.
            </Text>
          </View>
        </View>
      </SafeAreaView>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  container: {
    flex: 1,
    paddingHorizontal: themeTokens.spacing.xxl,
    paddingVertical: themeTokens.spacing.xxl,
    justifyContent: 'space-between',
  },
  brandBlock: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
  },
  mascot: {
    width: 112,
    height: 112,
    borderRadius: 28,
    borderWidth: 1,
    marginBottom: 4,
  },
  title: {
    fontFamily: themeTokens.fonts.display,
    fontSize: 36,
    fontWeight: '700',
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 16,
    lineHeight: 24,
    textAlign: 'center',
    maxWidth: 300,
  },
  actionsBlock: {
    gap: 12,
    paddingBottom: themeTokens.spacing.md,
  },
  errorCard: {
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  errorText: {
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '600',
    textAlign: 'center',
  },
  googleBtn: {
    minHeight: 54,
    borderRadius: themeTokens.radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 20,
  },
  googleBtnText: {
    fontSize: 16,
    fontWeight: '700',
  },
  offlineBtn: {
    minHeight: themeTokens.touchTargetMin,
    borderRadius: themeTokens.radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  offlineBtnText: {
    fontSize: 15,
    fontWeight: '700',
  },
  caption: {
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
    marginTop: 4,
  },
});
