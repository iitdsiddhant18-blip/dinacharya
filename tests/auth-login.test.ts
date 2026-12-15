/**
 * @jest-environment node
 */
import fs from 'node:fs';
import path from 'node:path';
import { useAuthStore } from '@/stores/auth-store';
import {
  createChunkedStorageAdapter,
  getFirstName,
  getUserInitials,
  resolveInitialRoute,
  type StorageBackend,
  validateAuthEnv,
} from '@/utils/auth-helpers';

function walkFiles(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else if (full.endsWith('.ts') || full.endsWith('.tsx')) out.push(full);
  }
  return out;
}

function createMemoryBackend(maxItemBytes?: number): {
  backend: StorageBackend;
  store: Map<string, string>;
} {
  const store = new Map<string, string>();
  return {
    store,
    backend: {
      async getItem(key: string) {
        return store.get(key) ?? null;
      },
      async setItem(key: string, value: string) {
        if (maxItemBytes !== undefined && value.length > maxItemBytes) {
          throw new Error(`Value exceeds ${maxItemBytes}-byte limit`);
        }
        store.set(key, value);
      },
      async removeItem(key: string) {
        store.delete(key);
      },
    },
  };
}

describe('Phase 6b: Google Sign-In, Supabase Auth, Chunked SecureStore & Startup Routing', () => {
  beforeEach(() => {
    useAuthStore.getState().setSignedOut();
    useAuthStore.getState().setHydrated(false);
  });

  // 1. Happy path: signed_out always routes to /login regardless of onboardingCompleted
  it('routes signed_out users to /login regardless of onboarding state', () => {
    expect(resolveInitialRoute('signed_out', false)).toBe('/login');
    expect(resolveInitialRoute('signed_out', true)).toBe('/login');
  });

  // 2. Happy path: signed_in or guest with incomplete onboarding routes to /onboarding
  it('routes signed_in and guest users with incomplete onboarding to /onboarding', () => {
    expect(resolveInitialRoute('signed_in', false)).toBe('/onboarding');
    expect(resolveInitialRoute('guest', false)).toBe('/onboarding');
  });

  // 3. Happy path: signed_in or guest with completed onboarding routes to /(tabs)/today
  it('routes signed_in and guest users who completed onboarding to /(tabs)/today', () => {
    expect(resolveInitialRoute('signed_in', true)).toBe('/(tabs)/today');
    expect(resolveInitialRoute('guest', true)).toBe('/(tabs)/today');
  });

  // 4. Happy path: getFirstName and getUserInitials format names and emails cleanly
  it('formats first names and avatar initials for multi-word, single, and email profiles', () => {
    expect(getFirstName('Siddharth Arya')).toBe('Siddharth');
    expect(getFirstName('  Ananya   Rao  ')).toBe('Ananya');
    expect(getFirstName('   ')).toBeNull();
    expect(getFirstName(null)).toBeNull();
    expect(getFirstName('VeryLongFirstNameExceedingTwentyFourChars')).toHaveLength(24);

    expect(getUserInitials('Siddharth Arya', 'siddh@example.com')).toBe('SA');
    expect(getUserInitials('Meera', 'meera@example.com')).toBe('M');
    expect(getUserInitials(null, 'arjun@example.com')).toBe('A');
    expect(getUserInitials('', null)).toBe('D');
  });

  // 5. Happy path: chunked storage splits, reads back verbatim, and deletes a 5,000-byte payload (>2048-byte limit)
  it('splits, reassembles verbatim, and cleanly deletes a 5,000-byte session payload across chunks', async () => {
    const { backend, store } = createMemoryBackend(2048);
    const adapter = createChunkedStorageAdapter(backend, 1800);
    const payload = JSON.stringify({
      access_token: 'jwt_header.' + 'a'.repeat(4850) + '.sig',
      refresh_token: 'refresh_token_value',
    });
    expect(payload.length).toBeGreaterThan(4800);

    await adapter.setItem('sb-session', payload);
    expect(store.get('sb-session.__chunks')).toBe('3');
    expect(store.get('sb-session')).toBeUndefined();

    const restored = await adapter.getItem('sb-session');
    expect(restored).toBe(payload);

    await adapter.removeItem('sb-session');
    expect(await adapter.getItem('sb-session')).toBeNull();
    expect(store.size).toBe(0);
  });

  // 6. Happy path: useAuthStore transitions signed_out -> signed_in -> guest -> signed_out cleanly
  it('transitions useAuthStore cleanly through signed_out, signed_in, and guest states', () => {
    expect(useAuthStore.getState().status).toBe('signed_out');
    expect(useAuthStore.getState().user).toBeNull();

    useAuthStore.getState().setSignedIn({
      id: 'user-1',
      email: 'siddh@example.com',
      fullName: 'Siddharth Arya',
      avatarUrl: null,
    });
    expect(useAuthStore.getState().status).toBe('signed_in');
    expect(useAuthStore.getState().user?.fullName).toBe('Siddharth Arya');

    useAuthStore.getState().setGuest();
    expect(useAuthStore.getState().status).toBe('guest');
    expect(useAuthStore.getState().user).toBeNull();

    useAuthStore.getState().setSignedOut();
    expect(useAuthStore.getState().status).toBe('signed_out');
    expect(useAuthStore.getState().user).toBeNull();
  });

  // 7. Happy path: app.json preserves Phase 6a icon/splash config, adds Google Sign-In plugin, and has 0 duplicates
  it('preserves Phase 6a #ECE9DD config, adds @react-native-google-signin/google-signin, and has zero duplicate plugins', () => {
    const root = process.cwd();
    const appJson = JSON.parse(
      fs.readFileSync(path.join(root, 'app.json'), 'utf8')
    ) as {
      expo: {
        android: { package: string; adaptiveIcon: { backgroundColor?: string } };
        plugins: unknown[];
      };
    };

    expect(appJson.expo.android.package).toBe('com.siddharya314.dinacharya');
    expect(appJson.expo.android.adaptiveIcon.backgroundColor).toBe('#ECE9DD');

    const splashEntry = appJson.expo.plugins.find(
      (p) => Array.isArray(p) && p[0] === 'expo-splash-screen'
    ) as [string, { backgroundColor?: string }] | undefined;
    expect(splashEntry?.[1]?.backgroundColor).toBe('#ECE9DD');

    const pluginNames = appJson.expo.plugins.map((entry) =>
      Array.isArray(entry) ? String(entry[0]) : String(entry)
    );
    expect(pluginNames).toContain('@react-native-google-signin/google-signin');
    expect(pluginNames.length).toBeGreaterThanOrEqual(14);
    expect(new Set(pluginNames).size).toBe(pluginNames.length);
  });

  // 8. Negative guardrail: validateAuthEnv reports every missing EXPO_PUBLIC_* variable without throwing
  it('reports every missing EXPO_PUBLIC_* environment variable accurately', () => {
    const allMissing = validateAuthEnv({});
    expect(allMissing.configured).toBe(false);
    expect(allMissing.missing).toEqual([
      'EXPO_PUBLIC_SUPABASE_URL',
      'EXPO_PUBLIC_SUPABASE_ANON_KEY',
      'EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID',
    ]);

    const partial = validateAuthEnv({
      supabaseUrl: 'https://example.invalid',
      supabaseAnonKey: '   ',
      googleWebClientId: 'client-id-123',
    });
    expect(partial.configured).toBe(false);
    expect(partial.missing).toEqual(['EXPO_PUBLIC_SUPABASE_ANON_KEY']);

    const valid = validateAuthEnv({
      supabaseUrl: 'https://example.invalid',
      supabaseAnonKey: 'anon-key',
      googleWebClientId: 'client-id-123',
    });
    expect(valid).toEqual({ configured: true, missing: [] });
  });

  // 9. Negative guardrail: chunked adapter returns null safely if any chunk is missing/corrupted
  it('returns null safely from chunked storage when a chunk is missing or corrupted', async () => {
    const { backend, store } = createMemoryBackend();
    const adapter = createChunkedStorageAdapter(backend, 100);
    await adapter.setItem('sb-session', 'x'.repeat(250));

    expect(store.get('sb-session.__chunks')).toBe('3');
    store.delete('sb-session.__chunk_1');

    expect(await adapter.getItem('sb-session')).toBeNull();

    store.set('sb-session.__chunks', 'not-a-number');
    expect(await adapter.getItem('sb-session')).toBeNull();
  });

  // 10. Negative guardrail: supabase-client & auth-service contain zero hardcoded supabase.co or apps.googleusercontent.com values
  it('ensures auth services contain zero hardcoded Supabase URLs or Google client IDs', () => {
    const root = process.cwd();
    const clientSrc = fs.readFileSync(
      path.join(root, 'src', 'services', 'supabase-client.ts'),
      'utf8'
    );
    const serviceSrc = fs.readFileSync(
      path.join(root, 'src', 'services', 'auth-service.ts'),
      'utf8'
    );

    for (const src of [clientSrc, serviceSrc]) {
      expect(src).not.toMatch(/supabase\.co/i);
      expect(src).not.toMatch(/apps\.googleusercontent\.com/i);
    }
  });

  // 11. Negative guardrail: /login route exists, _layout.tsx registers it, and index.tsx uses resolveInitialRoute
  it('verifies login screen registration and index initial route resolution', () => {
    const root = process.cwd();
    expect(fs.existsSync(path.join(root, 'src', 'app', 'login.tsx'))).toBe(true);

    const layoutSrc = fs.readFileSync(
      path.join(root, 'src', 'app', '_layout.tsx'),
      'utf8'
    );
    const indexSrc = fs.readFileSync(
      path.join(root, 'src', 'app', 'index.tsx'),
      'utf8'
    );

    expect(layoutSrc).toContain('name="login"');
    expect(indexSrc).toContain('resolveInitialRoute');
  });

  // 12. Architectural guardrail: zero direct @/db/(client|schema), @react-navigation/*, or callback Pressable styles in UI
  it('enforces zero direct DB imports, @react-navigation/* imports, or callback Pressable styles across src/app and src/components', () => {
    const root = process.cwd();
    const uiFiles = [
      ...walkFiles(path.join(root, 'src', 'app')),
      ...walkFiles(path.join(root, 'src', 'components')),
    ];
    const violations: string[] = [];
    const callbackPressable: string[] = [];

    for (const file of uiFiles) {
      const content = fs.readFileSync(file, 'utf8');
      if (
        /@\/db\/(client|schema)/.test(content) ||
        content.includes('@react-navigation/')
      ) {
        violations.push(path.relative(root, file));
      }
      if (/style=\{\(\s*\{\s*pressed/.test(content)) {
        callbackPressable.push(path.relative(root, file));
      }
    }

    expect(violations).toEqual([]);
    expect(callbackPressable).toEqual([]);
  });
});
