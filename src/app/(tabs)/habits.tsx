import { isNull } from 'drizzle-orm';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { Flame } from 'lucide-react-native';
import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GlassCard } from '@/components/ui/GlassCard';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { db } from '@/db/client';
import { habits } from '@/db/schema';
import { themeTokens } from '@/theme/tokens';

export default function HabitsScreen() {
  const { data: activeHabits = [] } = useLiveQuery(
    db.select().from(habits).where(isNull(habits.deletedAt))
  );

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
              Habits
            </Text>
            <Text
              className="mt-1 text-sm font-medium"
              style={{ color: themeTokens.colors.textOnDarkMuted }}
            >
              {activeHabits.length} active routines tracked
            </Text>
          </View>

          <GlassCard>
            <View className="items-center py-6">
              <View
                className="h-12 w-12 items-center justify-center rounded-full"
                style={{ backgroundColor: themeTokens.colors.surfacePure }}
              >
                <Flame
                  size={22}
                  color={themeTokens.colors.accentCoral}
                  strokeWidth={1.8}
                />
              </View>
              <Text
                className="mt-4 text-base font-semibold"
                style={{ color: themeTokens.colors.textPrimary }}
              >
                No habits configured yet
              </Text>
              <Text
                className="mt-1 text-center text-sm"
                style={{ color: themeTokens.colors.textSecondary }}
              >
                Streak tracking, freeze days, and SVG heatmaps arrive in Phase 4a.
              </Text>
            </View>
          </GlassCard>
        </ScrollView>
      </SafeAreaView>
    </ScreenBackground>
  );
}
