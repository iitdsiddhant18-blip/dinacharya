import { format } from 'date-fns';
import { and, eq, isNull } from 'drizzle-orm';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { CheckCircle2, Clock3, Inbox } from 'lucide-react-native';
import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GlassCard } from '@/components/ui/GlassCard';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { db } from '@/db/client';
import { tasks } from '@/db/schema';
import { themeTokens } from '@/theme/tokens';

function getTimeGreeting(date: Date): string {
  const hour = date.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export default function TodayScreen() {
  const now = new Date();
  const nowMs = now.getTime();
  const endOfToday = new Date(now);
  endOfToday.setHours(23, 59, 59, 999);
  const endOfTodayMs = endOfToday.getTime();

  const { data: activeTodoTasks = [] } = useLiveQuery(
    db
      .select()
      .from(tasks)
      .where(and(isNull(tasks.deletedAt), eq(tasks.status, 'todo')))
  );

  const todayCount = activeTodoTasks.filter(
    (task) => task.dueAt === null || task.dueAt <= endOfTodayMs
  ).length;
  const overdueCount = activeTodoTasks.filter(
    (task) => task.dueAt !== null && task.dueAt < nowMs
  ).length;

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
              {getTimeGreeting(now)}
            </Text>
            <Text
              className="mt-1 text-sm font-medium"
              style={{ color: themeTokens.colors.textOnDarkMuted }}
            >
              Today is {format(now, 'dd MMMM yyyy')}
            </Text>
          </View>

          <View className="flex-row gap-3">
            <GlassCard className="flex-1">
              <View className="flex-row items-center justify-between">
                <Text
                  className="text-xs font-medium"
                  style={{ color: themeTokens.colors.textSecondary }}
                >
                  Today
                </Text>
                <CheckCircle2
                  size={18}
                  color={themeTokens.colors.accentPrimary}
                  strokeWidth={1.8}
                />
              </View>
              <Text
                className="mt-3 text-2xl font-semibold"
                style={{ color: themeTokens.colors.textPrimary }}
              >
                {todayCount}
              </Text>
              <Text
                className="mt-1 text-xs"
                style={{ color: themeTokens.colors.textSecondary }}
              >
                Open tasks
              </Text>
            </GlassCard>

            <GlassCard className="flex-1">
              <View className="flex-row items-center justify-between">
                <Text
                  className="text-xs font-medium"
                  style={{ color: themeTokens.colors.textSecondary }}
                >
                  Overdue
                </Text>
                <Clock3
                  size={18}
                  color={
                    overdueCount > 0
                      ? themeTokens.colors.accentCoral
                      : themeTokens.colors.accentPrimary
                  }
                  strokeWidth={1.8}
                />
              </View>
              <Text
                className="mt-3 text-2xl font-semibold"
                style={{ color: themeTokens.colors.textPrimary }}
              >
                {overdueCount}
              </Text>
              <Text
                className="mt-1 text-xs"
                style={{ color: themeTokens.colors.textSecondary }}
              >
                Needs attention
              </Text>
            </GlassCard>
          </View>

          <GlassCard>
            <View className="items-center py-6">
              <View
                className="h-12 w-12 items-center justify-center rounded-full"
                style={{ backgroundColor: themeTokens.colors.surfacePure }}
              >
                <Inbox
                  size={22}
                  color={themeTokens.colors.accentPrimary}
                  strokeWidth={1.8}
                />
              </View>
              <Text
                className="mt-4 text-base font-semibold"
                style={{ color: themeTokens.colors.textPrimary }}
              >
                {todayCount === 0 ? 'No tasks scheduled for today' : `${todayCount} tasks ready`}
              </Text>
              <Text
                className="mt-1 text-center text-sm"
                style={{ color: themeTokens.colors.textSecondary }}
              >
                Local SQLite storage is active and synced with your Inbox. Task creation and
                swipe actions ship in Part 1b.
              </Text>
            </View>
          </GlassCard>
        </ScrollView>
      </SafeAreaView>
    </ScreenBackground>
  );
}
