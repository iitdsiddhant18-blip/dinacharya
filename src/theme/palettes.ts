import type { StatusBarStyle } from 'expo-status-bar';
import { themeTokens } from './tokens';

export const THEME_MODES = ['system', 'light', 'dark', 'amoled'] as const;
export type ThemeMode = (typeof THEME_MODES)[number];
export type ResolvedThemeMode = 'light' | 'dark' | 'amoled';

export const ACCENT_COLOR_KEYS = [
  'tangerine',
  'mint',
  'olive',
  'terracotta',
  'teal',
] as const;
export type AccentColorKey = (typeof ACCENT_COLOR_KEYS)[number];

export interface AccentPreset {
  key: AccentColorKey;
  label: string;
  hex: string;
  inkOnAccent: string;
}

export const ACCENT_PRESETS: readonly AccentPreset[] = [
  { key: 'tangerine', label: 'Tangerine', hex: '#FF5D22', inkOnAccent: '#1A1E17' },
  { key: 'mint', label: 'Botanical Mint', hex: '#74B49B', inkOnAccent: '#1A1E17' },
  { key: 'olive', label: 'Sage Olive', hex: '#8F9C80', inkOnAccent: '#1A1E17' },
  { key: 'terracotta', label: 'Terracotta', hex: '#D47B4A', inkOnAccent: '#1A1E17' },
  { key: 'teal', label: 'Slate Teal', hex: '#5FA3B0', inkOnAccent: '#141A18' },
] as const;

export interface AppTheme {
  mode: ThemeMode;
  resolvedMode: ResolvedThemeMode;
  isDark: boolean;
  accentKey: AccentColorKey;
  statusBarPrimary: StatusBarStyle;
  statusBarSecondary: StatusBarStyle;
  fonts: typeof themeTokens.fonts;
  spacing: typeof themeTokens.spacing;
  radius: typeof themeTokens.radius;
  touchTargetMin: number;
  colors: {
    canvasPrimary: string;
    canvasSecondary: string;
    canvasDeep: string;
    cardCream: string;
    cardMint: string;
    cardOlive: string;
    cardTaupe: string;
    cardDeep: string;
    sandPill: string;
    olivePillDark: string;
    accent: string;
    inkOnAccent: string;
    inkPrimary: string;
    inkSecondary: string;
    inkOnDark: string;
    inkOnDarkMuted: string;
    borderWarm: string;
    borderOnDark: string;
    danger: string;
    success: string;
  };
}

export function isValidThemeMode(value: string): value is ThemeMode {
  return (THEME_MODES as readonly string[]).includes(value);
}

export function isValidAccentKey(value: string): value is AccentColorKey {
  return (ACCENT_COLOR_KEYS as readonly string[]).includes(value);
}

export function getAccentPreset(key: string): AccentPreset {
  return ACCENT_PRESETS.find((p) => p.key === key) ?? ACCENT_PRESETS[0];
}

export function resolveAppTheme(
  mode: ThemeMode | string,
  systemScheme: 'light' | 'dark' | null | undefined,
  accentKey: AccentColorKey | string
): AppTheme {
  const safeMode: ThemeMode = isValidThemeMode(mode) ? mode : 'system';
  const accent = getAccentPreset(accentKey);

  const resolvedMode: ResolvedThemeMode =
    safeMode === 'system'
      ? systemScheme === 'dark'
        ? 'dark'
        : 'light'
      : safeMode;

  if (resolvedMode === 'light') {
    return {
      mode: safeMode,
      resolvedMode: 'light',
      isDark: false,
      accentKey: accent.key,
      statusBarPrimary: 'dark',
      statusBarSecondary: 'light',
      fonts: themeTokens.fonts,
      spacing: themeTokens.spacing,
      radius: themeTokens.radius,
      touchTargetMin: themeTokens.touchTargetMin,
      colors: {
        canvasPrimary: '#ECE9DD',
        canvasSecondary: '#596152',
        canvasDeep: '#3E4539',
        cardCream: '#F4F2E8',
        cardMint: '#74B49B',
        cardOlive: '#7D8871',
        cardTaupe: '#62685B',
        cardDeep: '#484F42',
        sandPill: '#D4D0C2',
        olivePillDark: '#525A4B',
        accent: accent.hex,
        inkOnAccent: accent.inkOnAccent,
        inkPrimary: '#1A1E17',
        inkSecondary: '#4F5648',
        inkOnDark: '#F4F2E8',
        inkOnDarkMuted: '#D2D6C8',
        borderWarm: '#D6D2C2',
        borderOnDark: 'rgba(244, 242, 232, 0.28)',
        danger: '#C94A38',
        success: '#4E8E74',
      },
    };
  }

  if (resolvedMode === 'amoled') {
    return {
      mode: safeMode,
      resolvedMode: 'amoled',
      isDark: true,
      accentKey: accent.key,
      statusBarPrimary: 'light',
      statusBarSecondary: 'light',
      fonts: themeTokens.fonts,
      spacing: themeTokens.spacing,
      radius: themeTokens.radius,
      touchTargetMin: themeTokens.touchTargetMin,
      colors: {
        canvasPrimary: '#000000',
        canvasSecondary: '#000000',
        canvasDeep: '#121510',
        cardCream: '#141712',
        cardMint: '#1D332B',
        cardOlive: '#1E241B',
        cardTaupe: '#262421',
        cardDeep: '#10130E',
        sandPill: '#1E221B',
        olivePillDark: '#2C3328',
        accent: accent.hex,
        inkOnAccent: accent.inkOnAccent,
        inkPrimary: '#F4F2E8',
        inkSecondary: '#A8B09F',
        inkOnDark: '#F4F2E8',
        inkOnDarkMuted: '#A8B09F',
        borderWarm: '#272D23',
        borderOnDark: '#272D23',
        danger: '#E05D4B',
        success: '#5CA687',
      },
    };
  }

  // Dark theme (warm forest charcoal)
  return {
    mode: safeMode,
    resolvedMode: 'dark',
    isDark: true,
    accentKey: accent.key,
    statusBarPrimary: 'light',
    statusBarSecondary: 'light',
    fonts: themeTokens.fonts,
    spacing: themeTokens.spacing,
    radius: themeTokens.radius,
    touchTargetMin: themeTokens.touchTargetMin,
    colors: {
      canvasPrimary: '#1C2019',
      canvasSecondary: '#161A14',
      canvasDeep: '#2A3026',
      cardCream: '#282E24',
      cardMint: '#2E4F43',
      cardOlive: '#363F30',
      cardTaupe: '#3C3E37',
      cardDeep: '#22271F',
      sandPill: '#2E342A',
      olivePillDark: '#444E3D',
      accent: accent.hex,
      inkOnAccent: accent.inkOnAccent,
      inkPrimary: '#F4F2E8',
      inkSecondary: '#B2B8A9',
      inkOnDark: '#F4F2E8',
      inkOnDarkMuted: '#B2B8A9',
      borderWarm: '#3A4135',
      borderOnDark: 'rgba(244, 242, 232, 0.16)',
      danger: '#E05D4B',
      success: '#5CA687',
    },
  };
}
