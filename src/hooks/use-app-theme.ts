import { useMemo } from 'react';
import { useColorScheme } from 'react-native';
import { useThemeStore } from '@/stores/theme-store';
import { resolveAppTheme, type AppTheme } from '@/theme/palettes';

export function useAppTheme(): AppTheme {
  const systemScheme = useColorScheme();
  const themeMode = useThemeStore((s) => s.preferences.themeMode);
  const accentKey = useThemeStore((s) => s.preferences.accentKey);

  return useMemo(
    () => resolveAppTheme(themeMode, systemScheme, accentKey),
    [themeMode, systemScheme, accentKey]
  );
}
