import Constants from 'expo-constants';
import { router, useFocusEffect } from 'expo-router';
import {
  AlarmClock,
  BarChart3,
  CheckCircle2,
  ChevronRight,
  FolderKanban,
  MapPin,
  Search,
  Settings,
  Timer,
  Trash2,
} from 'lucide-react-native';
import React, { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import { useAlarms } from '@/hooks/use-alarms';
import { useAppTheme } from '@/hooks/use-app-theme';
import { useFocusHistory } from '@/hooks/use-focus-history';
import { useLocations } from '@/hooks/use-locations';
import { useStatusBarStyle } from '@/hooks/use-status-bar';
import { useWorkspaceSummary } from '@/hooks/use-tasks';
import { toLocalDateKey } from '@/services/habit-service';
import { useUiStore } from '@/stores/ui-store';
import { themeTokens } from '@/theme/tokens';

export default function MoreScreen() {
  const theme = useAppTheme();
  useStatusBarStyle(theme.statusBarSecondary);

  const [todayKey, setTodayKey] = useState(() => toLocalDateKey(Date.now()));
  useFocusEffect(
    useCallback(() => {
      setTodayKey(toLocalDateKey(Date.now()));
    }, [])
  );

  const { projectCount, completedCount, trashCount } = useWorkspaceSummary();
  const { todayMinutes } = useFocusHistory(todayKey);
  const savedLocations = useLocations();
  const { nextAlarm } = useAlarms();
  const setActiveScope = useUiStore((s) => s.setActiveScope);
  const appVersion = Constants.expoConfig?.version ?? 'unknown';

  return (
    <ScreenBackground variant="oliveDark">
      <SafeAreaView edges={['top']} style={styles.safe}>
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <View>
            <Text style={[styles.title, { color: theme.colors.inkOnDark }]}>Workspace</Text>
            <Text style={[styles.subtitle, { color: theme.colors.inkOnDarkMuted }]}>
              Local-first SQLite status & modules
            </Text>
          </View>

          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Open Search and Smart Lists"
            activeOpacity={0.85}
            onPress={() => router.push('/search')}
            style={[
              styles.searchBarShortcut,
              {
                backgroundColor: theme.colors.canvasDeep,
                borderColor: theme.colors.borderOnDark,
              },
            ]}
          >
            <View style={styles.searchBarLeft}>
              <Search color={theme.colors.inkOnDarkMuted} size={18} strokeWidth={2} />
              <Text style={[styles.searchBarText, { color: theme.colors.inkOnDark }]}>
                Search & Smart Lists
              </Text>
            </View>
            <ChevronRight color={theme.colors.inkOnDarkMuted} size={18} />
          </TouchableOpacity>

          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Open Saved Locations and Geofences"
            activeOpacity={0.85}
            onPress={() => router.push('/locations')}
            style={[
              styles.searchBarShortcut,
              {
                backgroundColor: theme.colors.canvasDeep,
                borderColor: theme.colors.borderOnDark,
              },
            ]}
          >
            <View style={styles.searchBarLeft}>
              <MapPin color={theme.colors.accent} size={18} strokeWidth={2} />
              <Text style={[styles.searchBarText, { color: theme.colors.inkOnDark }]}>
                Saved Locations ({savedLocations.length})
              </Text>
            </View>
            <ChevronRight color={theme.colors.inkOnDarkMuted} size={18} />
          </TouchableOpacity>

          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Open Alarms and Wake-Up tracker"
            activeOpacity={0.85}
            onPress={() => router.push('/alarms')}
            style={[
              styles.alarmsShortcutCard,
              {
                backgroundColor: theme.colors.canvasDeep,
                borderColor: theme.colors.borderOnDark,
              },
            ]}
          >
            <View style={styles.alarmsShortcutLeft}>
              <View style={[styles.iconCircleDark, { backgroundColor: theme.colors.olivePillDark }]}>
                <AlarmClock color={theme.colors.accent} size={20} strokeWidth={2.2} />
              </View>
              <View style={styles.alarmsTextCol}>
                <Text style={[styles.searchBarText, { color: theme.colors.inkOnDark }]}>
                  Alarms & Wake-Up
                </Text>
                <Text style={[styles.alarmsSubText, { color: theme.colors.inkOnDarkMuted }]}>
                  {nextAlarm
                    ? `Next: ${nextAlarm.timeLabel} · ${nextAlarm.countdownLabel}`
                    : 'Set daily alarms & track wake-ups'}
                </Text>
              </View>
            </View>
            <ChevronRight color={theme.colors.inkOnDarkMuted} size={18} />
          </TouchableOpacity>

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
                  <View style={[styles.iconCircleDark, { backgroundColor: theme.colors.olivePillDark }]}>
                    <FolderKanban color={theme.colors.inkOnDark} size={22} strokeWidth={2} />
                  </View>
                  <ChevronRight color={theme.colors.inkOnDarkMuted} size={18} />
                </View>
                <Text style={[styles.tileValueLight, { color: theme.colors.inkOnDark }]}>
                  {projectCount}
                </Text>
                <Text style={[styles.tileLabelLight, { color: theme.colors.inkOnDarkMuted }]}>
                  Projects & Tags
                </Text>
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
                  <View style={[styles.iconCircleCream, { backgroundColor: theme.colors.cardCream }]}>
                    <CheckCircle2 color={theme.colors.inkPrimary} size={22} strokeWidth={2} />
                  </View>
                  <ChevronRight color={theme.colors.inkPrimary} size={18} />
                </View>
                <Text style={[styles.tileValueDark, { color: theme.colors.inkPrimary }]}>
                  {completedCount}
                </Text>
                <Text style={[styles.tileLabelDark, { color: theme.colors.inkPrimary }]}>
                  Completed
                </Text>
              </SurfaceCard>
            </TouchableOpacity>
          </View>

          <View style={styles.gridRow}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Open Focus Timer"
              activeOpacity={0.85}
              onPress={() => router.push('/focus')}
              style={styles.tileTap}
            >
              <SurfaceCard style={styles.tile} tone="cream">
                <View style={styles.tileHeader}>
                  <View style={[styles.iconCircleOrange, { backgroundColor: theme.colors.accent }]}>
                    <Timer color={theme.colors.inkOnAccent} size={22} strokeWidth={2} />
                  </View>
                  <ChevronRight color={theme.colors.inkPrimary} size={18} />
                </View>
                <Text style={[styles.tileValueDark, { color: theme.colors.inkPrimary }]}>
                  {todayMinutes}m
                </Text>
                <Text style={[styles.tileLabelDark, { color: theme.colors.inkPrimary }]}>
                  Focus Timer
                </Text>
              </SurfaceCard>
            </TouchableOpacity>

            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Open Analytics and Trends"
              activeOpacity={0.85}
              onPress={() => router.push('/analytics')}
              style={styles.tileTap}
            >
              <SurfaceCard style={styles.tile} tone="mint">
                <View style={styles.tileHeader}>
                  <View style={[styles.iconCircleCream, { backgroundColor: theme.colors.cardCream }]}>
                    <BarChart3 color={theme.colors.inkPrimary} size={22} strokeWidth={2} />
                  </View>
                  <ChevronRight color={theme.colors.inkPrimary} size={18} />
                </View>
                <Text style={[styles.tileValueSmall, { color: theme.colors.inkPrimary }]}>
                  Trends
                </Text>
                <Text style={[styles.tileLabelDark, { color: theme.colors.inkPrimary }]}>
                  Analytics
                </Text>
              </SurfaceCard>
            </TouchableOpacity>
          </View>

          <View style={styles.gridRow}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Open Trash"
              activeOpacity={0.85}
              onPress={() => router.push('/trash')}
              style={styles.tileTap}
            >
              <SurfaceCard style={styles.tile} tone="cream">
                <View style={styles.tileHeader}>
                  <View style={[styles.iconCircleSand, { backgroundColor: theme.colors.sandPill }]}>
                    <Trash2 color={theme.colors.inkPrimary} size={22} strokeWidth={2} />
                  </View>
                  <ChevronRight color={theme.colors.inkPrimary} size={18} />
                </View>
                <Text style={[styles.tileValueDark, { color: theme.colors.inkPrimary }]}>
                  {trashCount}
                </Text>
                <Text style={[styles.tileLabelDark, { color: theme.colors.inkPrimary }]}>
                  In Trash
                </Text>
              </SurfaceCard>
            </TouchableOpacity>

            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Open Settings and Themes"
              activeOpacity={0.85}
              onPress={() => router.push('/settings')}
              style={styles.tileTap}
            >
              <SurfaceCard style={styles.tile} tone="deep">
                <View style={styles.tileHeader}>
                  <View style={[styles.iconCircleDark, { backgroundColor: theme.colors.olivePillDark }]}>
                    <Settings color={theme.colors.inkOnDark} size={22} strokeWidth={2} />
                  </View>
                  <ChevronRight color={theme.colors.inkOnDarkMuted} size={18} />
                </View>
                <Text style={[styles.tileValueSmall, { color: theme.colors.inkOnDark }]}>
                  Settings
                </Text>
                <Text style={[styles.tileLabelLight, { color: theme.colors.inkOnDarkMuted }]}>
                  Theme, Backup & v{appVersion}
                </Text>
              </SurfaceCard>
            </TouchableOpacity>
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
    fontSize: 30,
    fontWeight: '700',
    letterSpacing: -0.5,
  },
  subtitle: {
    marginTop: 4,
    marginBottom: 8,
    fontSize: 14,
    fontWeight: '500',
  },
  searchBarShortcut: {
    minHeight: 52,
    borderRadius: themeTokens.radius.pill,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    marginBottom: 2,
  },
  searchBarLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  searchBarText: {
    fontSize: 14,
    fontWeight: '600',
  },
  alarmsShortcutCard: {
    minHeight: 68,
    borderRadius: themeTokens.radius.card,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 2,
  },
  alarmsShortcutLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  alarmsTextCol: {
    flex: 1,
    gap: 2,
  },
  alarmsSubText: {
    fontSize: 12,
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
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconCircleCream: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconCircleSand: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconCircleOrange: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileValueLight: {
    fontFamily: themeTokens.fonts.display,
    fontSize: 30,
    fontWeight: '700',
    marginTop: 12,
  },
  tileValueSmall: {
    fontFamily: themeTokens.fonts.display,
    fontSize: 22,
    fontWeight: '700',
    marginTop: 12,
  },
  tileLabelLight: {
    fontSize: 14,
    fontWeight: '600',
  },
  tileValueDark: {
    fontFamily: themeTokens.fonts.display,
    fontSize: 30,
    fontWeight: '700',
    marginTop: 12,
  },
  tileLabelDark: {
    fontSize: 14,
    fontWeight: '700',
  },
});
