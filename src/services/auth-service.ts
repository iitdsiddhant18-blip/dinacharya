import {
  GoogleSignin,
  isCancelledResponse,
  isErrorWithCode,
  isSuccessResponse,
  statusCodes,
} from '@react-native-google-signin/google-signin';
import type { User as SupabaseUser } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { getSupabaseClient } from '@/services/supabase-client';
import { cloudSyncRuntime } from '@/services/cloud-sync-runtime';
import { useAuthStore } from '@/stores/auth-store';
import { type AuthUserProfile, validateAuthEnv } from '@/utils/auth-helpers';

export const AUTH_GUEST_STORAGE_KEY = 'dinacharya.auth_guest';

export type GoogleSignInOutcome =
  | { ok: true }
  | { ok: false; canceled?: boolean; error?: string };

let authListenerRegistered = false;
let configuredWebClientId: string | null = null;

function extractProfile(user: Pick<SupabaseUser, 'id' | 'email' | 'user_metadata'>): AuthUserProfile {
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const fullNameRaw =
    typeof meta.full_name === 'string'
      ? meta.full_name
      : typeof meta.name === 'string'
        ? meta.name
        : null;
  const avatarRaw =
    typeof meta.avatar_url === 'string'
      ? meta.avatar_url
      : typeof meta.picture === 'string'
        ? meta.picture
        : null;

  return {
    id: user.id,
    email: typeof user.email === 'string' && user.email.trim() ? user.email.trim() : null,
    fullName: fullNameRaw && fullNameRaw.trim() ? fullNameRaw.trim() : null,
    avatarUrl: avatarRaw && avatarRaw.trim() ? avatarRaw.trim() : null,
  };
}

async function readGuestFlag(): Promise<boolean> {
  if (Platform.OS === 'web') {
    return false;
  }
  try {
    return (await SecureStore.getItemAsync(AUTH_GUEST_STORAGE_KEY)) === 'true';
  } catch {
    return false;
  }
}

async function writeGuestFlag(enabled: boolean): Promise<void> {
  if (Platform.OS === 'web') {
    return;
  }
  try {
    if (enabled) {
      await SecureStore.setItemAsync(AUTH_GUEST_STORAGE_KEY, 'true');
    } else {
      await SecureStore.deleteItemAsync(AUTH_GUEST_STORAGE_KEY);
    }
  } catch {
    // Keep offline transition safe if SecureStore is temporarily locked
  }
}

function ensureGoogleConfigured(webClientId: string): void {
  if (configuredWebClientId === webClientId) {
    return;
  }
  GoogleSignin.configure({ webClientId });
  configuredWebClientId = webClientId;
}

export const authService = {
  async hydrateAuthSession(): Promise<void> {
    try {
      const client = getSupabaseClient();

      if (client) {
        if (!authListenerRegistered) {
          authListenerRegistered = true;
          client.auth.onAuthStateChange((_event, session) => {
            if (session?.user) {
              useAuthStore.getState().setSignedIn(extractProfile(session.user));
              return;
            }
            void readGuestFlag().then((isGuest) => {
              if (isGuest) {
                useAuthStore.getState().setGuest();
              } else {
                useAuthStore.getState().setSignedOut();
              }
            });
          });
        }

        const { data } = await client.auth.getSession();
        if (data.session?.user) {
          useAuthStore.getState().setSignedIn(extractProfile(data.session.user));
          return;
        }
      }

      const isGuest = await readGuestFlag();
      if (isGuest) {
        useAuthStore.getState().setGuest();
      } else {
        useAuthStore.getState().setSignedOut();
      }
    } catch {
      const isGuest = await readGuestFlag();
      if (isGuest) {
        useAuthStore.getState().setGuest();
      } else {
        useAuthStore.getState().setSignedOut();
      }
    } finally {
      useAuthStore.getState().setHydrated(true);
    }
  },

  async signInWithGoogle(): Promise<GoogleSignInOutcome> {
    if (Platform.OS === 'web') {
      return {
        ok: false,
        error: 'Native Google Sign-In is available on Android and iOS builds.',
      };
    }

    const envCheck = validateAuthEnv({
      supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL,
      supabaseAnonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
      googleWebClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
    });

    if (!envCheck.configured) {
      return {
        ok: false,
        error:
          'Google Sign-In is not configured yet. Add EXPO_PUBLIC_* keys in .env / EAS.',
      };
    }

    const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID!.trim();
    const client = getSupabaseClient();
    if (!client) {
      return {
        ok: false,
        error:
          'Google Sign-In is not configured yet. Add EXPO_PUBLIC_* keys in .env / EAS.',
      };
    }

    try {
      ensureGoogleConfigured(webClientId);
      await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });

      const response = await GoogleSignin.signIn();
      if (isCancelledResponse(response) || !isSuccessResponse(response)) {
        return { ok: false, canceled: true };
      }

      const idToken = response.data.idToken;
      if (!idToken) {
        return {
          ok: false,
          error: 'Google Sign-In did not return an ID token. Verify your web client ID.',
        };
      }

      const { data, error } = await client.auth.signInWithIdToken({
        provider: 'google',
        token: idToken,
      });

      if (error || !data.user) {
        return {
          ok: false,
          error: error?.message ?? 'Unable to verify Google credentials with Supabase.',
        };
      }

      await writeGuestFlag(false);
      useAuthStore.getState().setSignedIn(extractProfile(data.user));
      return { ok: true };
    } catch (err) {
      if (isErrorWithCode(err)) {
        if (err.code === statusCodes.SIGN_IN_CANCELLED) {
          return { ok: false, canceled: true };
        }
        if (err.code === statusCodes.IN_PROGRESS) {
          return { ok: false, error: 'Google Sign-In is already in progress.' };
        }
        if (err.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
          return {
            ok: false,
            error: 'Google Play Services are required for Google Sign-In on this device.',
          };
        }
      }
      return {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : 'Unable to sign in with Google right now.',
      };
    }
  },

  async continueAsGuest(): Promise<void> {
    await writeGuestFlag(true);
    useAuthStore.getState().setGuest();
  },

  async signOut(): Promise<void> {
    try {
      const client = getSupabaseClient();
      if (client) {
        await client.auth.signOut();
      }
    } catch {
      // Keep local sign-out resilient when offline
    }

    try {
      if (Platform.OS !== 'web') {
        await GoogleSignin.signOut();
      }
    } catch {
      // Ignore if user signed in without Google Play session cached
    }

    await writeGuestFlag(false);
    try {
      await cloudSyncRuntime.clearLocalSyncState();
    } catch {
      // Keep sign-out non-blocking
    }
    useAuthStore.getState().setSignedOut();
  },
};
