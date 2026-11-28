import Constants from 'expo-constants';
import { router } from 'expo-router';
import {
  CheckCircle2,
  ChevronRight,
  FolderKanban,
  ShieldCheck,
  Trash2,
} from 'lucide-react-native';
import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import { useStatusBarStyle } from '@/hooks/use-status-bar';
import { useWorkspaceSummary } from '@/hooks/use-tasks';
import { useUiStore } from '@/stores/ui-store';
import { themeTokens } from '@/theme/tokens';

export default function MoreScreen() {
  useStatusBarStyle('light');

  const { projectCount, completedCount, trashCount } = useWorkspaceSummary();
  const setActiveScope = useUiStore((s) => s.setActiveScope);
  const appVersion = Constants.expoConfig?.version ?? 'unknown';

  return (
    <ScreenBackground variant="oliveDark">
      <SafeAreaView edges={['top']} style={styles.safe}>
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <View>
            <Text style={styles.title}>Workspace</Text>
            <Text style={styles.subtitle}>
              Local-first SQLite status & modules
            </Text>
          </View>

          <View style={styles.gridRow}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Open Projects and Tags"
              activeOpacity={0.85}
              onPress={() => router.push('/projects')}
              style={styles.tileTap}
            >
              <SurfaceCard style={styles.tile} tone="olive">
                <View style={styles.tileHeader}>
                  <View style={styles.iconCircleDark}>
                    <FolderKanban color={themeTokens.colors.inkOnDark} size={22} strokeWidth={2} />
                  </View>
                  <ChevronRight color={themeTokens.colors.inkOnDarkMuted} size={18} />
                </View>
                <Text style={styles.tileValueLight}>{projectCount}</Text>
                <Text style={styles.tileLabelLight}>Projects & Tags</Text>
              </SurfaceCard>
            </TouchableOpacity>

            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="View completed tasks"
              activeOpacity={0.85}
              onPress={() => {
                setActiveScope('completed');
                router.push('/(tabs)/today');
              }}
              style={styles.tileTap}
            >
              <SurfaceCard style={styles.tile} tone="mint">
                <View style={styles.tileHeader}>
                  <View style={styles.iconCircleCream}>
                    <CheckCircle2 color={themeTokens.colors.inkPrimary} size={22} strokeWidth={2} />
                  </View>
                  <ChevronRight color={themeTokens.colors.inkPrimary} size={18} />
                </View>
                <Text style={styles.tileValueDark}>{completedCount}</Text>
                <Text style={styles.tileLabelDark}>Completed</Text>
              </SurfaceCard>
            </TouchableOpacity>
          </View>

          <View style={styles.gridRow}>
            <SurfaceCard style={styles.tile} tone="cream">
              <View style={styles.iconCircleSand}>
                <Trash2 color={themeTokens.colors.inkPrimary} size={22} strokeWidth={2} />
              </View>
              <Text style={styles.tileValueDark}>{trashCount}</Text>
              <Text style={styles.tileLabelDark}>In Trash (2b)</Text>
            </SurfaceCard>

            <SurfaceCard style={styles.tile} tone="deep">
              <View style={styles.iconCircleOrange}>
                <ShieldCheck color={themeTokens.colors.inkPrimary} size={22} strokeWidth={2} />
              </View>
              <Text style={styles.tileValueSmall}>SQLite</Text>
              <Text style={styles.tileLabelLight}>v{appVersion}</Text>
            </SurfaceCard>
          </View>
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
    gap: 14,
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
    marginBottom: 8,
    color: themeTokens.colors.inkOnDarkMuted,
    fontSize: 14,
    fontWeight: '500',
  },
  gridRow: {
    flexDirection: 'row',
    gap: 14,
  },
  tileTap: {
    flex: 1,
  },
  tile: {
    flex: 1,
    minHeight: 156,
    justifyContent: 'space-between',
    padding: 18,
  },
  tileHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  iconCircleDark: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: themeTokens.colors.olivePillDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconCircleCream: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: themeTokens.colors.cardCream,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconCircleSand: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: themeTokens.colors.sandPill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconCircleOrange: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: themeTokens.colors.accentOrange,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileValueLight: {
    fontFamily: themeTokens.fonts.display,
    color: themeTokens.colors.inkOnDark,
    fontSize: 30,
    fontWeight: '700',
    marginTop: 12,
  },
  tileValueSmall: {
    fontFamily: themeTokens.fonts.display,
    color: themeTokens.colors.inkOnDark,
    fontSize: 22,
    fontWeight: '700',
    marginTop: 12,
  },
  tileLabelLight: {
    color: themeTokens.colors.inkOnDarkMuted,
    fontSize: 14,
    fontWeight: '600',
  },
  tileValueDark: {
    fontFamily: themeTokens.fonts.display,
    color: themeTokens.colors.inkPrimary,
    fontSize: 30,
    fontWeight: '700',
    marginTop: 12,
  },
  tileLabelDark: {
    color: themeTokens.colors.inkPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
});
