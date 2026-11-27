import { useMigrations } from 'drizzle-orm/expo-sqlite/migrator';
import type { ExpoSQLiteDatabase } from 'drizzle-orm/expo-sqlite';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import migrations from '../../drizzle/migrations';
import { db } from './client';
import type * as schema from './schema';
import { seedDefaults } from './seed';
import { themeTokens } from '@/theme/tokens';

interface DatabaseProviderProps {
  children: React.ReactNode;
}

export function DatabaseProvider({ children }: DatabaseProviderProps) {
  const { success, error } = useMigrations(
    db as ExpoSQLiteDatabase<typeof schema>,
    migrations
  );
  const [seeded, setSeeded] = useState(false);
  const [seedError, setSeedError] = useState<Error | null>(null);

  useEffect(() => {
    if (!success) return;
    try {
      seedDefaults(db);
      setSeeded(true);
    } catch (err) {
      setSeedError(err instanceof Error ? err : new Error(String(err)));
    }
  }, [success]);

  const activeError = error ?? seedError;

  if (activeError) {
    return (
      <View
        className="flex-1 items-center justify-center px-6"
        style={{ backgroundColor: themeTokens.colors.bgGradientBottom }}
      >
        <View
          className="w-full rounded-3xl p-6"
          style={{
            backgroundColor: themeTokens.colors.surfaceGlass,
            borderWidth: 1,
            borderColor: themeTokens.colors.glassBorder,
          }}
        >
          <Text
            className="text-lg font-semibold"
            style={{ color: themeTokens.colors.danger }}
          >
            Database initialization failed
          </Text>
          <Text
            className="mt-2 text-sm"
            style={{ color: themeTokens.colors.textPrimary }}
          >
            {activeError.message}
          </Text>
        </View>
      </View>
    );
  }

  if (!success || !seeded) {
    return (
      <View
        className="flex-1 items-center justify-center"
        style={{ backgroundColor: themeTokens.colors.bgGradientMid }}
      >
        <ActivityIndicator size="large" color={themeTokens.colors.textOnDark} />
        <Text
          className="mt-3 text-sm font-medium"
          style={{ color: themeTokens.colors.textOnDark }}
        >
          Preparing local database...
        </Text>
      </View>
    );
  }

  return <>{children}</>;
}
