import { Lock, ShieldCheck } from 'lucide-react-native';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppState,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAppTheme } from '@/hooks/use-app-theme';
import {
  DEFAULT_APP_LOCK_PREFERENCES,
  formatLockGraceLabel,
  shouldLockOnForegroundResume,
  type AppLockPreferences,
} from '@/services/biometric-lock-service';
import { biometricRuntime } from '@/services/biometric-runtime';
import { themeTokens } from '@/theme/tokens';

interface AppLockGateProps {
  children: React.ReactNode;
}

export function AppLockGate({ children }: AppLockGateProps) {
  const theme = useAppTheme();
  const [loaded, setLoaded] = useState(false);
  const [prefs, setPrefs] = useState<AppLockPreferences>(
    DEFAULT_APP_LOCK_PREFERENCES
  );
  const [locked, setLocked] = useState(false);
  const [unlocking, setUnlocking] = useState(false);

  const prefsRef = useRef<AppLockPreferences>(DEFAULT_APP_LOCK_PREFERENCES);
  const lastBackgroundAtMsRef = useRef<number | null>(null);
  const authInFlightRef = useRef(false);

  const triggerUnlock = useCallback(async () => {
    if (authInFlightRef.current) return;
    authInFlightRef.current = true;
    setUnlocking(true);
    try {
      const ok = await biometricRuntime.authenticate('Unlock Dinacharya');
      if (ok) {
        lastBackgroundAtMsRef.current = null;
        setLocked(false);
      }
    } finally {
      setUnlocking(false);
      authInFlightRef.current = false;
    }
  }, []);

  useEffect(() => {
    let active = true;

    biometricRuntime
      .getPreferences()
      .then((initialPrefs) => {
        if (!active) return;
        prefsRef.current = initialPrefs;
        setPrefs(initialPrefs);
        if (initialPrefs.enabled) {
          setLocked(true);
          void triggerUnlock();
        }
        setLoaded(true);
      })
      .catch(() => {
        if (active) setLoaded(true);
      });

    const unsubscribe = biometricRuntime.subscribe((nextPrefs) => {
      prefsRef.current = nextPrefs;
      setPrefs(nextPrefs);
      if (!nextPrefs.enabled) {
        lastBackgroundAtMsRef.current = null;
        setLocked(false);
      }
    });

    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (authInFlightRef.current) {
        return;
      }

      if (nextState === 'background' || nextState === 'inactive') {
        if (lastBackgroundAtMsRef.current === null) {
          lastBackgroundAtMsRef.current = Date.now();
        }
        return;
      }

      if (nextState === 'active') {
        const currentPrefs = prefsRef.current;
        const shouldLock = shouldLockOnForegroundResume({
          enabled: currentPrefs.enabled,
          lastBackgroundAtMs: lastBackgroundAtMsRef.current,
          nowMs: Date.now(),
          graceSeconds: currentPrefs.graceSeconds,
        });

        lastBackgroundAtMsRef.current = null;
        if (shouldLock) {
          setLocked(true);
          void triggerUnlock();
        }
      }
    });

    return () => {
      active = false;
      unsubscribe();
      appStateSub.remove();
    };
  }, [triggerUnlock]);

  if (!loaded) {
    return (
      <View
        style={[
          styles.loadingCanvas,
          { backgroundColor: theme.colors.canvasPrimary },
        ]}
      />
    );
  }

  return (
    <View style={styles.root}>
      {children}

      {prefs.enabled && locked ? (
        <SafeAreaView
          edges={['top', 'bottom']}
          style={[
            styles.lockOverlay,
            { backgroundColor: theme.colors.canvasSecondary },
          ]}
        >
          <View
            style={[
              styles.lockCard,
              {
                backgroundColor: theme.colors.cardCream,
                borderColor: theme.colors.borderWarm,
              },
            ]}
          >
            <View
              style={[
                styles.iconBadge,
                { backgroundColor: theme.colors.sandPill },
              ]}
            >
              <ShieldCheck
                color={theme.colors.accent}
                size={34}
                strokeWidth={2}
              />
            </View>

            <Text
              style={[
                styles.lockTitle,
                {
                  color: theme.colors.inkPrimary,
                  fontFamily: theme.fonts.display,
                },
              ]}
            >
              Dinacharya Locked
            </Text>
            <Text
              style={[
                styles.lockSubtitle,
                { color: theme.colors.inkSecondary },
              ]}
            >
              Verify your fingerprint, face, or device passcode to view your tasks ({formatLockGraceLabel(prefs.graceSeconds).toLowerCase()} timeout).
            </Text>

            <TouchableOpacity
              accessibilityLabel="Unlock Dinacharya"
              accessibilityRole="button"
              activeOpacity={0.85}
              disabled={unlocking}
              onPress={() => {
                void triggerUnlock();
              }}
              style={[
                styles.unlockBtn,
                {
                  backgroundColor: theme.colors.accent,
                  opacity: unlocking ? 0.7 : 1,
                },
              ]}
            >
              <Lock
                color={theme.colors.inkOnAccent}
                size={18}
                strokeWidth={2.2}
              />
              <Text
                style={[
                  styles.unlockBtnText,
                  { color: theme.colors.inkOnAccent },
                ]}
              >
                {unlocking ? 'Verifying...' : 'Unlock App'}
              </Text>
            </TouchableOpacity>
          </View>
        </SafeAreaView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  loadingCanvas: {
    flex: 1,
  },
  lockOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    zIndex: 999,
  },
  lockCard: {
    width: '100%',
    maxWidth: 380,
    borderRadius: themeTokens.radius.card,
    borderWidth: 1,
    padding: 26,
    alignItems: 'center',
    gap: 14,
  },
  iconBadge: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lockTitle: {
    fontSize: 26,
    fontWeight: '700',
    textAlign: 'center',
  },
  lockSubtitle: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  unlockBtn: {
    marginTop: 6,
    width: '100%',
    minHeight: themeTokens.touchTargetMin,
    borderRadius: themeTokens.radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  unlockBtnText: {
    fontSize: 15,
    fontWeight: '700',
  },
});
