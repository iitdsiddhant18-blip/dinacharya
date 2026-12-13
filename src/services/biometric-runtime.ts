import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import {
  appLockPreferencesSchema,
  DEFAULT_APP_LOCK_PREFERENCES,
  parseAppLockPreferences,
  type AppLockPreferences,
} from '@/services/biometric-lock-service';

export const APP_LOCK_STORAGE_KEY = 'dinacharya.app_lock_prefs';

type LockPrefsListener = (prefs: AppLockPreferences) => void;
const listeners = new Set<LockPrefsListener>();

export const biometricRuntime = {
  subscribe(listener: LockPrefsListener): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },

  async getPreferences(): Promise<AppLockPreferences> {
    if (Platform.OS === 'web') {
      return { ...DEFAULT_APP_LOCK_PREFERENCES };
    }
    try {
      const raw = await SecureStore.getItemAsync(APP_LOCK_STORAGE_KEY);
      return parseAppLockPreferences(raw);
    } catch {
      return { ...DEFAULT_APP_LOCK_PREFERENCES };
    }
  },

  async savePreferences(prefs: AppLockPreferences): Promise<AppLockPreferences> {
    const validated = appLockPreferencesSchema.safeParse(prefs);
    const nextPrefs = validated.success
      ? validated.data
      : { ...DEFAULT_APP_LOCK_PREFERENCES };

    if (Platform.OS !== 'web') {
      await SecureStore.setItemAsync(
        APP_LOCK_STORAGE_KEY,
        JSON.stringify(nextPrefs)
      );
    }

    for (const listener of listeners) {
      listener(nextPrefs);
    }
    return nextPrefs;
  },

  async checkDeviceCapability(): Promise<{
    supported: boolean;
    reason: string | null;
  }> {
    if (Platform.OS === 'web') {
      return {
        supported: false,
        reason: 'Biometric lock is only available on Android and iOS devices.',
      };
    }

    try {
      const hasHardware = await LocalAuthentication.hasHardwareAsync();
      const isEnrolled = await LocalAuthentication.isEnrolledAsync();

      if (!hasHardware) {
        return {
          supported: false,
          reason:
            'No biometric hardware was detected on this device.',
        };
      }
      if (!isEnrolled) {
        return {
          supported: false,
          reason:
            'No fingerprint or face unlock is enrolled on this device. Enable a device lock and biometrics in Android Settings first.',
        };
      }
      return { supported: true, reason: null };
    } catch {
      return {
        supported: false,
        reason: 'Unable to check device biometric security right now.',
      };
    }
  },

  async authenticate(reason: string = 'Unlock Dinacharya'): Promise<boolean> {
    if (Platform.OS === 'web') {
      return true;
    }

    try {
      const result = await LocalAuthentication.authenticateAsync({
        promptMessage: reason,
        cancelLabel: 'Cancel',
        fallbackLabel: 'Use Device Passcode',
        disableDeviceFallback: false,
      });
      return result.success;
    } catch {
      return false;
    }
  },
};
