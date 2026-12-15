import { useMigrations } from 'drizzle-orm/expo-sqlite/migrator';
import type { ExpoSQLiteDatabase } from 'drizzle-orm/expo-sqlite';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import migrations from '../../drizzle/migrations';
import { db } from './client';
import { ensureTasksFts } from './fts';
import type * as schema from './schema';
import { seedDefaults } from './seed';
import { createSettingsRepo } from '@/repositories/settings-repo';
import { createTaskRepo } from '@/repositories/task-repo';
import { notificationRuntime } from '@/services/notification-runtime';
import { authService } from '@/services/auth-service';
import { widgetRuntime } from '@/services/widget-runtime';
import { useThemeStore } from '@/stores/theme-store';
import { themeTokens } from '@/theme/tokens';

interface DatabaseProviderProps {
  children: React.ReactNode;
}

export function DatabaseProvider({ children }: DatabaseProviderProps) {
  const { success, error } = useMigrations(
    db as ExpoSQLiteDatabase<typeof schema>,
    migrations
  );
  const [ready, setReady] = useState(false);
  const [initError, setInitError] = useState<Error | null>(null);

  useEffect(() => {
    if (!success) return;
    let cancelled = false;

    void (async () => {
      try {
        seedDefaults(db);
        ensureTasksFts(db);

        const bootTaskRepo = createTaskRepo(db);
        bootTaskRepo.purgeExpiredTrash();

        const bootSettingsRepo = createSettingsRepo(db);
        const preferences = bootSettingsRepo.getPreferences();
        const smartLists = bootSettingsRepo.listSmartLists();
        useThemeStore.getState().hydrate(preferences, smartLists);

        await authService.hydrateAuthSession();

        if (cancelled) return;
        setReady(true);
        void notificationRuntime.reconcileOnLaunch(true);
        void widgetRuntime.refreshTodayWidget();
      } catch (err) {
        if (!cancelled) {
          setInitError(err instanceof Error ? err : new Error(String(err)));
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [success]);

  const activeError = error ?? initError;

  if (activeError) {
    return (
      <View style={styles.errorScreen}>
        <View style={styles.errorCard}>
          <Text style={styles.errorTitle}>Database initialization failed</Text>
          <Text style={styles.errorMessage}>{activeError.message}</Text>
        </View>
      </View>
    );
  }

  if (!success || !ready) {
    return (
      <View style={styles.loadingScreen}>
        <ActivityIndicator color={themeTokens.colors.accentOrange} size="large" />
        <Text style={styles.loadingText}>Preparing local database...</Text>
      </View>
    );
  }

  return <>{children}</>;
}

const styles = StyleSheet.create({
  loadingScreen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: themeTokens.colors.canvasOliveDark,
    gap: 12,
  },
  loadingText: {
    color: themeTokens.colors.inkOnDark,
    fontSize: 14,
    fontWeight: '600',
  },
  errorScreen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: themeTokens.colors.canvasOliveDark,
    paddingHorizontal: 24,
  },
  errorCard: {
    width: '100%',
    backgroundColor: themeTokens.colors.cardCream,
    borderRadius: themeTokens.radius.card,
    padding: 24,
  },
  errorTitle: {
    color: themeTokens.colors.danger,
    fontSize: 18,
    fontWeight: '700',
  },
  errorMessage: {
    marginTop: 8,
    color: themeTokens.colors.inkPrimary,
    fontSize: 14,
    lineHeight: 20,
  },
});
