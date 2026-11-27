import Constants from 'expo-constants';
import { isNotNull, isNull } from 'drizzle-orm';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { FolderKanban, Info, ShieldCheck, Trash2 } from 'lucide-react-native';
import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GlassCard } from '@/components/ui/GlassCard';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { db } from '@/db/client';
import { projects, tasks } from '@/db/schema';
import { themeTokens } from '@/theme/tokens';

export default function MoreScreen() {
  const { data: activeProjects = [] } = useLiveQuery(
    db.select().from(projects).where(isNull(projects.deletedAt))
  );
  const { data: trashedTasks = [] } = useLiveQuery(
    db.select({ id: tasks.id }).from(tasks).where(isNotNull(tasks.deletedAt))
  );

  const appVersion = Constants.expoConfig?.version ?? 'unknown';

  const rows = [
    {
      label: 'Projects',
      value: `${activeProjects.length}`,
      Icon: FolderKanban,
    },
    {
      label: 'Trash',
      value: `${trashedTasks.length}`,
      Icon: Trash2,
    },
    {
      label: 'Storage Mode',
      value: 'Local SQLite',
      Icon: ShieldCheck,
    },
    {
      label: 'App Version',
      value: appVersion,
      Icon: Info,
    },
  ];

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
              More
            </Text>
            <Text
              className="mt-1 text-sm font-medium"
              style={{ color: themeTokens.colors.textOnDarkMuted }}
            >
              Dinacharya workspace & local status
            </Text>
          </View>

          <GlassCard className="gap-3">
            {rows.map(({ label, value, Icon }) => (
              <View
                key={label}
                className="min-h-[48px] flex-row items-center justify-between rounded-2xl px-4 py-3"
                style={{ backgroundColor: themeTokens.colors.surfaceGlassSubtle }}
              >
                <View className="flex-row items-center gap-3">
                  <Icon
                    size={18}
                    color={themeTokens.colors.accentPrimary}
                    strokeWidth={1.8}
                  />
                  <Text
                    className="text-sm font-medium"
                    style={{ color: themeTokens.colors.textPrimary }}
                  >
                    {label}
                  </Text>
                </View>
                <Text
                  className="text-sm font-semibold"
                  style={{ color: themeTokens.colors.textSecondary }}
                >
                  {value}
                </Text>
              </View>
            ))}
          </GlassCard>
        </ScrollView>
      </SafeAreaView>
    </ScreenBackground>
  );
}
