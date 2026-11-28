import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import { useAppTheme } from '@/hooks/use-app-theme';
import { useStatusBarStyle } from '@/hooks/use-status-bar';
import { themeTokens } from '@/theme/tokens';
import { format } from 'date-fns';
import { CalendarDays } from 'lucide-react-native';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function CalendarScreen() {
  const theme = useAppTheme();
  useStatusBarStyle(theme.statusBarSecondary);
  const now = new Date();

  return (
    <ScreenBackground variant="oliveDark">
      <SafeAreaView edges={['top']} style={styles.safe}>
        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        >
          <View>
            <Text style={[styles.title, { color: theme.colors.inkOnDark }]}>Calendar</Text>
            <Text style={[styles.subtitle, { color: theme.colors.inkOnDarkMuted }]}>
              {format(now, 'MMMM yyyy')}
            </Text>
          </View>

          <SurfaceCard style={styles.card} tone="cream">
            <View style={[styles.iconCircle, { backgroundColor: theme.colors.cardMint }]}>
              <CalendarDays color={theme.colors.inkPrimary} size={22} strokeWidth={1.9} />
            </View>
            <Text style={[styles.cardTitle, { color: theme.colors.inkPrimary }]}>
              Daily planner & timeline
            </Text>
            <Text style={[styles.cardSubtitle, { color: theme.colors.inkSecondary }]}>
              Month dot markers and the timed daily planner timeline arrive in Phase 4a.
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
    fontSize: 30,
    fontWeight: '700',
    letterSpacing: -0.5,
  },
  subtitle: {
    marginTop: 4,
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
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: {
    marginTop: 6,
    fontFamily: themeTokens.fonts.display,
    fontSize: 18,
    fontWeight: '700',
  },
  cardSubtitle: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
});
