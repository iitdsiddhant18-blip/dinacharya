import { and, eq, gt, isNotNull, isNull } from 'drizzle-orm';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { CalendarRange } from 'lucide-react-native';
import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GlassCard } from '@/components/ui/GlassCard';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { db } from '@/db/client';
import { tasks } from '@/db/schema';
import { themeTokens } from '@/theme/tokens';

export default function UpcomingScreen() {
  const endOfToday = new Date();
  endOfToday.setHours(23, 59, 59, 999);

  const { data: upcomingTasks = [] } = useLiveQuery(
    db
      .select()
      .from(tasks)
      .where(
        and(
          isNull(tasks.deletedAt),
          eq(tasks.status, 'todo'),
          isNotNull(tasks.dueAt),
          gt(tasks.dueAt, endOfToday.getTime())
        )
      )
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
              Upcoming
            </Text>
            <Text
              className="mt-1 text-sm font-medium"
              style={{ color: themeTokens.colors.textOnDarkMuted }}
            >
              {upcomingTasks.length} scheduled ahead
            </Text>
          </View>

          <GlassCard>
            <View className="items-center py-6">
              <View
                className="h-12 w-12 items-center justify-center rounded-full"
                style={{ backgroundColor: themeTokens.colors.surfacePure }}
              >
                <CalendarRange
                  size={22}
                  color={themeTokens.colors.accentPrimary}
                  strokeWidth={1.8}
                />
              </View>
              <Text
                className="mt-4 text-base font-semibold"
                style={{ color: themeTokens.colors.textPrimary }}
              >
                Nothing scheduled yet
              </Text>
              <Text
                className="mt-1 text-center text-sm"
                style={{ color: themeTokens.colors.textSecondary }}
              >
                Grouped 7-day and 30-day feeds activate in Part 1b as you schedule tasks.
              </Text>
            </View>
          </GlassCard>
        </ScrollView>
      </SafeAreaView>
    </ScreenBackground>
  );
}
