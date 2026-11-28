import { Flame } from 'lucide-react-native';
import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import { useStatusBarStyle } from '@/hooks/use-status-bar';
import { useWorkspaceSummary } from '@/hooks/use-tasks';
import { themeTokens } from '@/theme/tokens';

export default function HabitsScreen() {
  useStatusBarStyle('light');
  const { habitCount } = useWorkspaceSummary();

  return (
    <ScreenBackground variant="oliveDark">
      <SafeAreaView edges={['top']} style={styles.safe}>
        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        >
          <View>
            <Text style={styles.title}>Habits</Text>
            <Text style={styles.subtitle}>
              {habitCount} active routines tracked
            </Text>
          </View>

          <SurfaceCard style={styles.card} tone="cream">
            <View style={styles.iconCircle}>
              <Flame color={themeTokens.colors.inkPrimary} size={22} strokeWidth={2} />
            </View>
            <Text style={styles.cardTitle}>No habits configured yet</Text>
            <Text style={styles.cardSubtitle}>
              Daily check-ins, streak counters, freeze days, and SVG heatmaps arrive in Phase 4a.
            </Text>
          </SurfaceCard>
        </ScrollView>
      </SafeAreaView>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  content: {
    paddingHorizontal: themeTokens.spacing.screenHorizontal,
    paddingTop: themeTokens.spacing.lg,
    paddingBottom: themeTokens.spacing.dockClearance,
    gap: themeTokens.spacing.xl,
  },
  title: {
    fontFamily: themeTokens.fonts.display,
    color: themeTokens.colors.inkOnDark,
    fontSize: 30,
    fontWeight: '700',
    letterSpacing: -0.5,
  },
  subtitle: {
    marginTop: 4,
    color: themeTokens.colors.inkOnDarkMuted,
    fontSize: 14,
    fontWeight: '500',
  },
  card: {
    alignItems: 'center',
    paddingVertical: 30,
    gap: 8,
  },
  iconCircle: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: themeTokens.colors.accentOrange,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: {
    marginTop: 6,
    fontFamily: themeTokens.fonts.display,
    color: themeTokens.colors.inkPrimary,
    fontSize: 18,
    fontWeight: '700',
  },
  cardSubtitle: {
    color: themeTokens.colors.inkSecondary,
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
});
