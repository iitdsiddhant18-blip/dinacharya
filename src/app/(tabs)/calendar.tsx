import { format } from 'date-fns';
import { CalendarDays } from 'lucide-react-native';
import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GlassCard } from '@/components/ui/GlassCard';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { themeTokens } from '@/theme/tokens';

export default function CalendarScreen() {
  const now = new Date();

  return (
    <ScreenBackground>
      <SafeAreaView edges={['top']} className="flex-1">
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{
            paddingHorizontal: themeTokens.spacing.screenHorizontal,
            paddingTop: themeTokens.spacing.lg,
            paddingBottom: themeTokens.spacing.dockClearance,
            gap: themeTokens.spacing.lg,
          }}
        >
          <View>
            <Text
              className="text-[26px] font-semibold tracking-tight"
              style={{ color: themeTokens.colors.textOnDark }}
            >
              Calendar
            </Text>
            <Text
              className="mt-1 text-sm font-medium"
              style={{ color: themeTokens.colors.textOnDarkMuted }}
            >
              {format(now, 'MMMM yyyy')}
            </Text>
          </View>

          <GlassCard>
            <View className="items-center py-6">
              <View
                className="h-12 w-12 items-center justify-center rounded-full"
                style={{ backgroundColor: themeTokens.colors.surfacePure }}
              >
                <CalendarDays
                  size={22}
                  color={themeTokens.colors.accentPrimary}
                  strokeWidth={1.8}
                />
              </View>
              <Text
                className="mt-4 text-base font-semibold"
                style={{ color: themeTokens.colors.textPrimary }}
              >
                Daily planner & timeline
              </Text>
              <Text
                className="mt-1 text-center text-sm"
                style={{ color: themeTokens.colors.textSecondary }}
              >
                Month dot markers and the timed daily planner timeline arrive in Phase 4a.
              </Text>
            </View>
          </GlassCard>
        </ScrollView>
      </SafeAreaView>
    </ScreenBackground>
  );
}
