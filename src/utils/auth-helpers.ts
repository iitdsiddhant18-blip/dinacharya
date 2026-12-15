export type AuthStatus = 'signed_out' | 'guest' | 'signed_in';

export interface AuthUserProfile {
  id: string;
  email: string | null;
  fullName: string | null;
  avatarUrl: string | null;
}

export interface StorageBackend {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
  removeItem: (key: string) => Promise<void>;
}

export function resolveInitialRoute(
  authStatus: AuthStatus,
  onboardingCompleted: boolean
): '/login' | '/onboarding' | '/(tabs)/today' {
  if (authStatus === 'signed_out') {
    return '/login';
  }
  return onboardingCompleted ? '/(tabs)/today' : '/onboarding';
}

export function getFirstName(fullName: string | null | undefined): string | null {
  if (typeof fullName !== 'string') {
    return null;
  }
  const trimmed = fullName.trim();
  if (!trimmed) {
    return null;
  }
  const firstToken = trimmed.split(/\s+/)[0] ?? '';
  if (!firstToken) {
    return null;
  }
  return firstToken.slice(0, 24);
}

export function getUserInitials(
  fullName: string | null | undefined,
  email: string | null | undefined
): string {
  const trimmedName = typeof fullName === 'string' ? fullName.trim() : '';
  if (trimmedName) {
    const words = trimmedName.split(/\s+/).filter(Boolean);
    if (words.length >= 2) {
      const first = Array.from(words[0])[0] ?? '';
      const last = Array.from(words[words.length - 1])[0] ?? '';
      const combined = `${first}${last}`.toUpperCase();
      if (combined) return combined;
    } else if (words.length === 1) {
      const single = Array.from(words[0])[0]?.toUpperCase();
      if (single) return single;
    }
  }

  const trimmedEmail = typeof email === 'string' ? email.trim() : '';
  if (trimmedEmail) {
    const emailChar = Array.from(trimmedEmail)[0]?.toUpperCase();
    if (emailChar) return emailChar;
  }

  return 'D';
}

export function validateAuthEnv(env: {
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  googleWebClientId?: string;
}): { configured: boolean; missing: string[] } {
  const missing: string[] = [];

  if (!env.supabaseUrl || !env.supabaseUrl.trim()) {
    missing.push('EXPO_PUBLIC_SUPABASE_URL');
  }
  if (!env.supabaseAnonKey || !env.supabaseAnonKey.trim()) {
    missing.push('EXPO_PUBLIC_SUPABASE_ANON_KEY');
  }
  if (!env.googleWebClientId || !env.googleWebClientId.trim()) {
    missing.push('EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID');
  }

  return {
    configured: missing.length === 0,
    missing,
  };
}

const CHUNK_COUNT_SUFFIX = '.__chunks';
const chunkItemKey = (key: string, index: number) => `${key}.__chunk_${index}`;

export function createChunkedStorageAdapter(
  backend: StorageBackend,
  chunkSize: number = 1800
): StorageBackend {
  const safeChunkSize = Math.max(1, Math.floor(chunkSize));

  async function clearChunks(key: string): Promise<void> {
    const countKey = `${key}${CHUNK_COUNT_SUFFIX}`;
    const rawCount = await backend.getItem(countKey);
    if (rawCount !== null) {
      const parsedCount = Number.parseInt(rawCount, 10);
      if (Number.isInteger(parsedCount) && parsedCount > 0) {
        for (let i = 0; i < parsedCount; i++) {
          await backend.removeItem(chunkItemKey(key, i));
        }
      }
      await backend.removeItem(countKey);
    }
  }

  return {
    async getItem(key: string): Promise<string | null> {
      const countKey = `${key}${CHUNK_COUNT_SUFFIX}`;
      const rawCount = await backend.getItem(countKey);

      if (rawCount !== null) {
        const count = Number.parseInt(rawCount, 10);
        if (!Number.isInteger(count) || count <= 0) {
          return null;
        }
        const parts: string[] = [];
        for (let i = 0; i < count; i++) {
          const chunk = await backend.getItem(chunkItemKey(key, i));
          if (chunk === null) {
            return null;
          }
          parts.push(chunk);
        }
        return parts.join('');
      }

      return backend.getItem(key);
    },

    async setItem(key: string, value: string): Promise<void> {
      await clearChunks(key);

      if (value.length <= safeChunkSize) {
        await backend.setItem(key, value);
        return;
      }

      await backend.removeItem(key);

      const totalChunks = Math.ceil(value.length / safeChunkSize);
      for (let i = 0; i < totalChunks; i++) {
        const slice = value.slice(i * safeChunkSize, (i + 1) * safeChunkSize);
        await backend.setItem(chunkItemKey(key, i), slice);
      }
      await backend.setItem(`${key}${CHUNK_COUNT_SUFFIX}`, String(totalChunks));
    },

    async removeItem(key: string): Promise<void> {
      await clearChunks(key);
      await backend.removeItem(key);
    },
  };
}
