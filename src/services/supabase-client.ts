import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { createChunkedStorageAdapter, type StorageBackend } from '@/utils/auth-helpers';

const SECURE_STORE_CHUNK_LIMIT = 1800;

const secureStoreBackend: StorageBackend = {
  async getItem(key: string): Promise<string | null> {
    if (Platform.OS === 'web') {
      return null;
    }
    try {
      return await SecureStore.getItemAsync(key);
    } catch {
      return null;
    }
  },
  async setItem(key: string, value: string): Promise<void> {
    if (Platform.OS === 'web') {
      return;
    }
    await SecureStore.setItemAsync(key, value);
  },
  async removeItem(key: string): Promise<void> {
    if (Platform.OS === 'web') {
      return;
    }
    try {
      await SecureStore.deleteItemAsync(key);
    } catch {
      // Ignore deletion errors for missing keys
    }
  },
};

export const chunkedSecureStorage = createChunkedStorageAdapter(
  secureStoreBackend,
  SECURE_STORE_CHUNK_LIMIT
);

let cachedClient: SupabaseClient | null = null;
let cachedSignature: string | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim() ?? '';
  const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? '';

  if (!url || !anonKey) {
    return null;
  }

  const signature = `${url}|${anonKey}`;
  if (cachedClient && cachedSignature === signature) {
    return cachedClient;
  }

  cachedClient = createClient(url, anonKey, {
    auth: {
      storage: chunkedSecureStorage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    },
  });
  cachedSignature = signature;

  return cachedClient;
}
