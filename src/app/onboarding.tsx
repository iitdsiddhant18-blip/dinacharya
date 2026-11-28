import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import {
  ArrowRight,
  BellRing,
  Check,
  Database,
  Layers,
} from 'lucide-react-native';
import React, { useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import { useAppTheme } from '@/hooks/use-app-theme';
import { useStatusBarStyle } from '@/hooks/use-status-bar';
import { settingsRepo } from '@/repositories';
import { useThemeStore } from '@/stores/theme-store';
import type { ThemeMode } from '@/theme/palettes';
import { themeTokens } from '@/theme/tokens';

const STEPS = [
  {
    eyebrow: 'Step 1 of 3 · Local-First',
    title: 'Your daily routine stays on your phone',
    body: 'Dinacharya stores every task, project, and habit directly in local SQLite. Zero internet needed, zero tracking, instant offline speed.',
    Icon: Database,
  },
  {
    eyebrow: 'Step 2 of 3 · Built for Flow',
    title: 'Capture fast, organize cleanly',
    body: 'Group work with Projects, Tags, 2-level Subtasks, and Checklists. Swipe right to complete, swipe left to delete with instant Undo, and long-press any card for quick actions.',
    Icon: Layers,
  },
  {
    eyebrow: 'Step 3 of 3 · Your Workspace',
    title: 'Pick your look & stay in control',
    body: 'Choose your preferred theme below. We never nag for permissions on launch — reminder permissions are requested only when you schedule your first reminder.',
    Icon: BellRing,
  },
] as const;

const THEME_MODES_LIST: { key: ThemeMode; label: string }[] = [
  { key: 'system', label: 'System' },
  { key: 'light', label: 'Light' },
  { key: 'dark', label: 'Dark' },
  { key: 'amoled', label: 'AMOLED' },
];

export default function OnboardingScreen() {
  const theme = useAppTheme();
  useStatusBarStyle(theme.statusBarSecondary);

  const [stepIndex, setStepIndex] = useState(0);
  const preferences = useThemeStore((s) => s.preferences);
  const setPreferences = useThemeStore((s) => s.setPreferences);

  const currentStep = STEPS[stepIndex];
  const IconComponent = currentStep.Icon;
  const isLastStep = stepIndex === STEPS.length - 1;

  const handleFinish = () => {
    const updated = settingsRepo.markOnboardingCompleted(true);
    setPreferences(updated);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    router.replace('/(tabs)/today');
  };

  const handleNext = () => {
    Haptics.selectionAsync().catch(() => {});
    if (isLastStep) {
      handleFinish();
    } else {
      setStepIndex((prev) => prev + 1);
    }
  };

  const handleSelectTheme = (mode: ThemeMode) => {
    const updated = settingsRepo.setThemeMode(mode);
    setPreferences(updated);
    Haptics.selectionAsync().catch(() => {});
  };

  return (
    <ScreenBackground variant="oliveDark">
      <SafeAreaView edges={['top', 'bottom']} style={styles.safe}>
        <View style={styles.topBar}>
          <Text style={[styles.brand, { color: theme.colors.inkOnDark }]}>
            Dinacharya
          </Text>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Skip onboarding"
            activeOpacity={0.8}
            onPress={handleFinish}
            style={styles.skipBtn}
          >
            <Text style={[styles.skipText, { color: theme.colors.inkOnDarkMuted }]}>
              Skip
            </Text>
          </TouchableOpacity>
        </View>

        <View style={styles.centerStage}>
          <SurfaceCard tone="cream" style={styles.heroCard}>
            <View style={[styles.iconCircle, { backgroundColor: theme.colors.accent }]}>
              <IconComponent color={theme.colors.inkOnAccent} size={28} strokeWidth={2} />
            </View>

            <Text style={[styles.eyebrow, { color: theme.colors.inkSecondary }]}>
              {currentStep.eyebrow}
            </Text>
            <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>
              {currentStep.title}
            </Text>
            <Text style={[styles.body, { color: theme.colors.inkSecondary }]}>
              {currentStep.body}
            </Text>

            {isLastStep ? (
              <View style={styles.themePickerRow}>
                {THEME_MODES_LIST.map((opt) => {
                  const active = preferences.themeMode === opt.key;
                  return (
                    <Pressable
                      key={opt.key}
                      accessibilityRole="radio"
                      accessibilityLabel={`Select theme ${opt.label}`}
                      accessibilityState={{ selected: active }}
                      onPress={() => handleSelectTheme(opt.key)}
                      style={[
                        styles.themePill,
                        {
                          backgroundColor: active
                            ? theme.colors.accent
                            : theme.colors.sandPill,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.themePillText,
                          {
                            color: active
                              ? theme.colors.inkOnAccent
                              : theme.colors.inkPrimary,
                          },
                        ]}
                      >
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}
          </SurfaceCard>
        </View>

        <View style={styles.footer}>
          <View style={styles.dotsRow}>
            {STEPS.map((step, idx) => (
              <View
                key={step.eyebrow}
                style={[
                  styles.dot,
                  {
                    backgroundColor:
                      idx === stepIndex
                        ? theme.colors.accent
                        : theme.colors.borderOnDark,
                    width: idx === stepIndex ? 26 : 10,
                  },
                ]}
              />
            ))}
          </View>

          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={isLastStep ? 'Get started' : 'Next step'}
            activeOpacity={0.85}
            onPress={handleNext}
            style={[styles.ctaBtn, { backgroundColor: theme.colors.accent }]}
          >
            <Text style={[styles.ctaText, { color: theme.colors.inkOnAccent }]}>
              {isLastStep ? 'Get Started' : 'Continue'}
            </Text>
            {isLastStep ? (
              <Check color={theme.colors.inkOnAccent} size={20} strokeWidth={2.5} />
            ) : (
              <ArrowRight color={theme.colors.inkOnAccent} size={20} strokeWidth={2.5} />
            )}
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    paddingHorizontal: themeTokens.spacing.screenHorizontal,
    justifyContent: 'space-between',
    paddingBottom: 24,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
  },
  brand: {
    fontFamily: themeTokens.fonts.display,
    fontSize: 22,
    fontWeight: '700',
  },
  skipBtn: {
    minHeight: 44,
    paddingHorizontal: 12,
    justifyContent: 'center',
  },
  skipText: {
    fontSize: 14,
    fontWeight: '600',
  },
  centerStage: {
    flex: 1,
    justifyContent: 'center',
  },
  heroCard: {
    padding: 24,
    gap: 12,
  },
  iconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  eyebrow: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  title: {
    fontFamily: themeTokens.fonts.display,
    fontSize: 26,
    fontWeight: '700',
    lineHeight: 32,
  },
  body: {
    fontSize: 15,
    lineHeight: 22,
  },
  themePickerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 8,
  },
  themePill: {
    minHeight: 40,
    borderRadius: themeTokens.radius.pill,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  themePillText: {
    fontSize: 13,
    fontWeight: '700',
  },
  footer: {
    gap: 18,
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  dot: {
    height: 8,
    borderRadius: 4,
  },
  ctaBtn: {
    minHeight: 56,
    borderRadius: themeTokens.radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  ctaText: {
    fontSize: 16,
    fontWeight: '700',
  },
});
