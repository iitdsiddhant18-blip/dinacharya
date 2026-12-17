import * as Haptics from 'expo-haptics';
import { router, useFocusEffect } from 'expo-router';
import {
  AlarmClock,
  BatteryCharging,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  Play,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react-native';
import React, { useCallback, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  AlarmEditorModal,
  type AlarmEditorSaveValues,
} from '@/components/alarms/AlarmEditorModal';
import { WakeUpInsightsPanel } from '@/components/alarms/WakeUpInsightsPanel';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import type { Alarm } from '@/db/types';
import { useAlarms } from '@/hooks/use-alarms';
import { useAppTheme } from '@/hooks/use-app-theme';
import { useStatusBarStyle } from '@/hooks/use-status-bar';
import {
  formatAlarmTime12h,
  formatRepeatDaysSummary,
  formatTimeUntilAlarm,
  parseRepeatDays,
} from '@/services/alarm-logic';
import { themeTokens } from '@/theme/tokens';
import { ALARM_QUICK_STARTERS } from '@/utils/alarm-ui-helpers';

type AlarmsTab = 'alarms' | 'insights';

export default function AlarmsScreen() {
  const theme = useAppTheme();
  useStatusBarStyle(theme.statusBarPrimary);
  const insets = useSafeAreaInsets();

  const {
    alarms,
    alarmLogs,
    nowMs,
    nativeSupported,
    permissionHealth,
    nextAlarm,
    wakeStats,
    saveAlarm,
    toggleAlarm,
    deleteAlarm,
    logManualWakeUp,
    previewAlarm,
    refreshNativeEvents,
    openExactAlarmSettings,
    openFullScreenIntentSettings,
    openBatteryOptimizationSettings,
  } = useAlarms();

  const [activeTab, setActiveTab] = useState<AlarmsTab>('alarms');
  const [editorVisible, setEditorVisible] = useState(false);
  const [editingAlarm, setEditingAlarm] = useState<Alarm | null>(null);
  const [setupExpanded, setSetupExpanded] = useState(false);

  useFocusEffect(
    useCallback(() => {
      void refreshNativeEvents();
    }, [refreshNativeEvents])
  );

  const activeAlarmCount = alarms.filter((a) => a.enabled).length;
  const showSetupExpanded = !permissionHealth.allReady || setupExpanded;

  const handleOpenCreate = () => {
    setEditingAlarm(null);
    setEditorVisible(true);
  };

  const handleOpenEdit = (alarm: Alarm) => {
    setEditingAlarm(alarm);
    setEditorVisible(true);
  };

  const handleSaveEditor = async (values: AlarmEditorSaveValues) => {
    await saveAlarm({
      id: values.id,
      label: values.label,
      hour: values.hour,
      minute: values.minute,
      repeatDays: values.repeatDays,
      enabled: values.enabled,
      snoozeMinutes: values.snoozeMinutes,
      maxSnoozes: values.maxSnoozes,
      vibrate: values.vibrate,
    });
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
      () => {}
    );
    setEditorVisible(false);
    setEditingAlarm(null);
  };

  const handleDeleteFromEditor = async (alarmId: string) => {
    await deleteAlarm(alarmId);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setEditorVisible(false);
    setEditingAlarm(null);
  };

  const handleDeleteCard = (alarm: Alarm) => {
    const label = formatAlarmTime12h(alarm.hour, alarm.minute).fullLabel;
    Alert.alert(
      'Delete Alarm?',
      `Delete "${alarm.label}" (${label})? Historical wake-up logs stay in Insights.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void deleteAlarm(alarm.id);
          },
        },
      ]
    );
  };

  const handleToggleAlarm = (alarm: Alarm, nextEnabled: boolean) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    void toggleAlarm(alarm.id, nextEnabled);
  };

  const handleQuickStarter = async (
    starter: (typeof ALARM_QUICK_STARTERS)[number]
  ) => {
    await saveAlarm({
      label: starter.label,
      hour: starter.hour,
      minute: starter.minute,
      repeatDays: [...starter.repeatDays],
      enabled: true,
      snoozeMinutes: 5,
      maxSnoozes: 3,
      vibrate: true,
    });
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
      () => {}
    );
  };

  const handleTestRealAlarm = () => {
    if (!nativeSupported) {
      Alert.alert(
        'APK Rebuild Needed',
        'Native DinacharyaAlarm is compiled into the new Android APK build. Rebuild and install the updated preview APK to ring a live full-screen alarm.'
      );
      return;
    }
    void previewAlarm('Alarm Preview', 5, true);
  };

  const handleFixPermission = (
    key: 'exactAlarm' | 'fullScreenIntent' | 'notifications'
  ) => {
    if (key === 'exactAlarm') {
      void openExactAlarmSettings();
    } else {
      void openFullScreenIntentSettings();
    }
  };

  return (
    <ScreenBackground variant="cream">
      <SafeAreaView edges={['top']} style={styles.safe}>
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <TouchableOpacity
              accessibilityLabel="Go back"
              accessibilityRole="button"
              activeOpacity={0.8}
              onPress={() => router.back()}
              style={[
                styles.backBtn,
                {
                  backgroundColor: theme.colors.cardCream,
                  borderColor: theme.colors.borderWarm,
                },
              ]}
            >
              <ChevronLeft
                color={theme.colors.inkPrimary}
                size={22}
                strokeWidth={2}
              />
            </TouchableOpacity>
            <View>
              <Text
                style={[
                  styles.headerTitle,
                  {
                    color: theme.colors.inkPrimary,
                    fontFamily: theme.fonts.display,
                  },
                ]}
              >
                Alarms
              </Text>
              <Text
                style={[styles.headerSub, { color: theme.colors.inkSecondary }]}
              >
                {activeAlarmCount} active · Wake-up tracker
              </Text>
            </View>
          </View>

          <TouchableOpacity
            accessibilityLabel="Test Real Alarm"
            accessibilityRole="button"
            activeOpacity={0.84}
            onPress={handleTestRealAlarm}
            style={[
              styles.testHeaderBtn,
              {
                backgroundColor: theme.colors.sandPill,
              },
            ]}
          >
            <Play color={theme.colors.inkPrimary} size={13} strokeWidth={2.4} />
            <Text
              style={[styles.testHeaderText, { color: theme.colors.inkPrimary }]}
            >
              Test Alarm
            </Text>
          </TouchableOpacity>
        </View>

        <View style={styles.segmentWrap}>
          <View
            style={[
              styles.segmentBar,
              {
                backgroundColor: theme.colors.sandPill,
              },
            ]}
          >
            <Pressable
              accessibilityLabel="Alarms tab"
              accessibilityRole="tab"
              accessibilityState={{ selected: activeTab === 'alarms' }}
              onPress={() => setActiveTab('alarms')}
              style={[
                styles.segmentItem,
                activeTab === 'alarms' && {
                  backgroundColor: theme.colors.olivePillDark,
                },
              ]}
            >
              <Text
                style={[
                  styles.segmentText,
                  {
                    color:
                      activeTab === 'alarms'
                        ? theme.colors.inkOnDark
                        : theme.colors.inkPrimary,
                  },
                ]}
              >
                Alarms ({activeAlarmCount})
              </Text>
            </Pressable>

            <Pressable
              accessibilityLabel="Wake-Up Insights tab"
              accessibilityRole="tab"
              accessibilityState={{ selected: activeTab === 'insights' }}
              onPress={() => setActiveTab('insights')}
              style={[
                styles.segmentItem,
                activeTab === 'insights' && {
                  backgroundColor: theme.colors.olivePillDark,
                },
              ]}
            >
              <Text
                style={[
                  styles.segmentText,
                  {
                    color:
                      activeTab === 'insights'
                        ? theme.colors.inkOnDark
                        : theme.colors.inkPrimary,
                  },
                ]}
              >
                Wake-Up Insights
              </Text>
            </Pressable>
          </View>
        </View>

        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: Math.max(insets.bottom, 16) + 96 },
          ]}
          showsVerticalScrollIndicator={false}
        >
          {activeTab === 'alarms' ? (
            <>
              <SurfaceCard style={styles.heroCard} tone="deep">
                <View style={styles.heroTopRow}>
                  <Text
                    style={[
                      styles.heroEyebrow,
                      { color: theme.colors.inkOnDarkMuted },
                    ]}
                  >
                    NEXT ALARM
                  </Text>
                  <AlarmClock
                    color={theme.colors.accent}
                    size={20}
                    strokeWidth={2}
                  />
                </View>

                {nextAlarm ? (
                  <>
                    <Text
                      style={[
                        styles.heroTime,
                        {
                          color: theme.colors.inkOnDark,
                          fontFamily: theme.fonts.display,
                        },
                      ]}
                    >
                      {nextAlarm.timeLabel}
                    </Text>
                    <Text
                      style={[
                        styles.heroCountdown,
                        { color: theme.colors.accent },
                      ]}
                    >
                      {nextAlarm.countdownLabel}
                    </Text>
                    <Text
                      style={[
                        styles.heroMeta,
                        { color: theme.colors.inkOnDarkMuted },
                      ]}
                    >
                      {nextAlarm.alarm.label} ·{' '}
                      {formatRepeatDaysSummary(
                        parseRepeatDays(nextAlarm.alarm.repeatDaysJson)
                      )}
                    </Text>
                  </>
                ) : (
                  <>
                    <Text
                      style={[
                        styles.heroEmptyTitle,
                        {
                          color: theme.colors.inkOnDark,
                          fontFamily: theme.fonts.display,
                        },
                      ]}
                    >
                      No active alarms
                    </Text>
                    <Text
                      style={[
                        styles.heroMeta,
                        { color: theme.colors.inkOnDarkMuted },
                      ]}
                    >
                      Tap + to schedule a daily wake-up alarm
                    </Text>
                  </>
                )}
              </SurfaceCard>

              <SurfaceCard
                style={[
                  styles.reliabilityCard,
                  { borderColor: theme.colors.borderWarm, borderWidth: 1 },
                ]}
                tone="cream"
              >
                <TouchableOpacity
                  accessibilityLabel="Toggle Android alarm reliability setup"
                  accessibilityRole="button"
                  activeOpacity={0.82}
                  onPress={() => setSetupExpanded((prev) => !prev)}
                  style={styles.reliabilityHeader}
                >
                  <View style={styles.reliabilityHeaderLeft}>
                    {permissionHealth.allReady ? (
                      <ShieldCheck color="#2F6F4E" size={19} strokeWidth={2.2} />
                    ) : (
                      <ShieldAlert color="#D9822B" size={19} strokeWidth={2.2} />
                    )}
                    <View style={styles.reliabilityTextCol}>
                      <Text
                        style={[
                          styles.reliabilityTitle,
                          { color: theme.colors.inkPrimary },
                        ]}
                      >
                        {permissionHealth.allReady
                          ? 'Alarm Setup · All Ready'
                          : 'Android Alarm Reliability'}
                      </Text>
                      <Text
                        style={[
                          styles.reliabilitySub,
                          { color: theme.colors.inkSecondary },
                        ]}
                      >
                        {permissionHealth.headline}
                      </Text>
                    </View>
                  </View>
                  {showSetupExpanded ? (
                    <ChevronUp color={theme.colors.inkSecondary} size={18} />
                  ) : (
                    <ChevronDown color={theme.colors.inkSecondary} size={18} />
                  )}
                </TouchableOpacity>

                {showSetupExpanded ? (
                  <View style={styles.reliabilityBody}>
                    {permissionHealth.items.map((item) => (
                      <View
                        key={item.key}
                        style={[
                          styles.permissionRow,
                          { borderColor: theme.colors.borderWarm },
                        ]}
                      >
                        <View
                          style={[
                            styles.statusDot,
                            {
                              backgroundColor: item.granted
                                ? '#2F6F4E'
                                : '#D9822B',
                            },
                          ]}
                        />
                        <View style={styles.permissionInfo}>
                          <Text
                            style={[
                              styles.permissionLabel,
                              { color: theme.colors.inkPrimary },
                            ]}
                          >
                            {item.label}
                          </Text>
                          <Text
                            style={[
                              styles.permissionHint,
                              { color: theme.colors.inkSecondary },
                            ]}
                          >
                            {item.hint}
                          </Text>
                        </View>
                        {!item.granted && !permissionHealth.needsNativeRebuild ? (
                          <TouchableOpacity
                            accessibilityLabel={`Fix ${item.label}`}
                            accessibilityRole="button"
                            activeOpacity={0.82}
                            onPress={() => handleFixPermission(item.key)}
                            style={[
                              styles.fixBtn,
                              { backgroundColor: theme.colors.accent },
                            ]}
                          >
                            <Text
                              style={[
                                styles.fixBtnText,
                                { color: theme.colors.inkOnAccent },
                              ]}
                            >
                              Fix
                            </Text>
                          </TouchableOpacity>
                        ) : (
                          <Text
                            style={[
                              styles.statusText,
                              {
                                color: item.granted
                                  ? '#2F6F4E'
                                  : theme.colors.inkSecondary,
                              },
                            ]}
                          >
                            {item.granted ? 'Granted' : 'APK req'}
                          </Text>
                        )}
                      </View>
                    ))}

                    <View style={styles.reliabilityActionsRow}>
                      <TouchableOpacity
                        accessibilityLabel="Open OPPO Battery Unrestricted settings"
                        accessibilityRole="button"
                        activeOpacity={0.82}
                        onPress={() => {
                          void openBatteryOptimizationSettings();
                        }}
                        style={[
                          styles.reliabilityActionBtn,
                          { backgroundColor: theme.colors.sandPill },
                        ]}
                      >
                        <BatteryCharging
                          color={theme.colors.inkPrimary}
                          size={15}
                          strokeWidth={2.2}
                        />
                        <Text
                          style={[
                            styles.reliabilityActionText,
                            { color: theme.colors.inkPrimary },
                          ]}
                        >
                          Battery Unrestricted
                        </Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        accessibilityLabel="Test Real Alarm screen and audio"
                        accessibilityRole="button"
                        activeOpacity={0.85}
                        onPress={handleTestRealAlarm}
                        style={[
                          styles.reliabilityActionBtn,
                          { backgroundColor: theme.colors.olivePillDark },
                        ]}
                      >
                        <Play
                          color={theme.colors.inkOnDark}
                          size={14}
                          strokeWidth={2.3}
                        />
                        <Text
                          style={[
                            styles.reliabilityActionText,
                            { color: theme.colors.inkOnDark },
                          ]}
                        >
                          Test Real Alarm
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ) : null}
              </SurfaceCard>

              {alarms.length === 0 ? (
                <SurfaceCard
                  style={[
                    styles.emptyCard,
                    { borderColor: theme.colors.borderWarm, borderWidth: 1 },
                  ]}
                  tone="cream"
                >
                  <AlarmClock
                    color={theme.colors.accent}
                    size={30}
                    strokeWidth={1.8}
                  />
                  <Text
                    style={[
                      styles.emptyTitle,
                      {
                        color: theme.colors.inkPrimary,
                        fontFamily: theme.fonts.display,
                      },
                    ]}
                  >
                    Wake up with intention
                  </Text>
                  <Text
                    style={[
                      styles.emptyBody,
                      { color: theme.colors.inkSecondary },
                    ]}
                  >
                    Set your daily alarms here—completely separate from your task
                    lists—and track your snoozes automatically.
                  </Text>

                  <View style={styles.startersWrap}>
                    {ALARM_QUICK_STARTERS.map((starter) => {
                      const starterTime = formatAlarmTime12h(
                        starter.hour,
                        starter.minute
                      ).fullLabel;
                      return (
                        <TouchableOpacity
                          key={starter.label}
                          accessibilityLabel={`Add ${starterTime} ${starter.label} alarm`}
                          accessibilityRole="button"
                          activeOpacity={0.84}
                          onPress={() => {
                            void handleQuickStarter(starter);
                          }}
                          style={[
                            styles.starterPill,
                            { backgroundColor: theme.colors.sandPill },
                          ]}
                        >
                          <Plus
                            color={theme.colors.inkPrimary}
                            size={14}
                            strokeWidth={2.4}
                          />
                          <Text
                            style={[
                              styles.starterText,
                              { color: theme.colors.inkPrimary },
                            ]}
                          >
                            {starterTime} · {starter.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </SurfaceCard>
              ) : (
                <View style={styles.alarmList}>
                  {alarms.map((alarm) => {
                    const formatted = formatAlarmTime12h(
                      alarm.hour,
                      alarm.minute
                    );
                    const repeatDays = parseRepeatDays(alarm.repeatDaysJson);
                    const repeatLabel = formatRepeatDaysSummary(repeatDays);
                    const countdownLabel = alarm.enabled
                      ? formatTimeUntilAlarm(alarm.nextTriggerAt, nowMs)
                      : 'Paused';
                    const snoozeLabel =
                      alarm.maxSnoozes === 0
                        ? 'No snooze'
                        : `${alarm.snoozeMinutes}m · max ${alarm.maxSnoozes}`;

                    return (
                      <TouchableOpacity
                        key={alarm.id}
                        accessibilityLabel={`${formatted.fullLabel} ${alarm.label}`}
                        accessibilityRole="button"
                        activeOpacity={0.88}
                        onPress={() => handleOpenEdit(alarm)}
                      >
                        <SurfaceCard
                          style={[
                            styles.alarmCard,
                            {
                              borderColor: theme.colors.borderWarm,
                              borderWidth: 1,
                              opacity: alarm.enabled ? 1 : 0.72,
                            },
                          ]}
                          tone="cream"
                        >
                          <View style={styles.alarmCardMain}>
                            <View style={styles.alarmLeft}>
                              <View style={styles.alarmTimeRow}>
                                <Text
                                  style={[
                                    styles.alarmTimeText,
                                    {
                                      color: theme.colors.inkPrimary,
                                      fontFamily: theme.fonts.display,
                                    },
                                  ]}
                                >
                                  {formatted.timeText}
                                </Text>
                                <Text
                                  style={[
                                    styles.alarmPeriodText,
                                    {
                                      color: alarm.enabled
                                        ? theme.colors.accent
                                        : theme.colors.inkSecondary,
                                    },
                                  ]}
                                >
                                  {formatted.period}
                                </Text>
                              </View>
                              <Text
                                numberOfLines={1}
                                style={[
                                  styles.alarmLabelText,
                                  { color: theme.colors.inkPrimary },
                                ]}
                              >
                                {alarm.label}
                              </Text>
                              <View style={styles.badgeRow}>
                                <View
                                  style={[
                                    styles.metaBadge,
                                    { backgroundColor: theme.colors.sandPill },
                                  ]}
                                >
                                  <Text
                                    style={[
                                      styles.metaBadgeText,
                                      { color: theme.colors.inkPrimary },
                                    ]}
                                  >
                                    {repeatLabel}
                                  </Text>
                                </View>
                                <View
                                  style={[
                                    styles.metaBadge,
                                    { backgroundColor: theme.colors.sandPill },
                                  ]}
                                >
                                  <Text
                                    style={[
                                      styles.metaBadgeText,
                                      { color: theme.colors.inkSecondary },
                                    ]}
                                  >
                                    {snoozeLabel}
                                  </Text>
                                </View>
                              </View>
                              <Text
                                style={[
                                  styles.alarmCountdownText,
                                  {
                                    color: alarm.enabled
                                      ? '#2F6F4E'
                                      : theme.colors.inkSecondary,
                                  },
                                ]}
                              >
                                {countdownLabel}
                              </Text>
                            </View>

                            <View style={styles.alarmControls}>
                              <Switch
                                accessibilityLabel={`Toggle ${alarm.label}`}
                                onValueChange={(val) =>
                                  handleToggleAlarm(alarm, val)
                                }
                                thumbColor={
                                  alarm.enabled
                                    ? theme.colors.accent
                                    : theme.colors.inkOnDarkMuted
                                }
                                trackColor={{
                                  false: theme.colors.sandPill,
                                  true: theme.colors.olivePillDark,
                                }}
                                value={alarm.enabled}
                              />
                              <TouchableOpacity
                                accessibilityLabel={`Delete ${alarm.label}`}
                                accessibilityRole="button"
                                activeOpacity={0.8}
                                onPress={() => handleDeleteCard(alarm)}
                                style={styles.cardDeleteBtn}
                              >
                                <Trash2
                                  color={theme.colors.inkSecondary}
                                  size={16}
                                  strokeWidth={2}
                                />
                              </TouchableOpacity>
                            </View>
                          </View>
                        </SurfaceCard>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}
            </>
          ) : (
            <WakeUpInsightsPanel
              alarmLogs={alarmLogs}
              alarms={alarms}
              nowMs={nowMs}
              onLogManualWakeUp={logManualWakeUp}
              wakeStats={wakeStats}
            />
          )}
        </ScrollView>

        {activeTab === 'alarms' ? (
          <TouchableOpacity
            accessibilityLabel="Add new alarm"
            accessibilityRole="button"
            activeOpacity={0.85}
            onPress={handleOpenCreate}
            style={[
              styles.fab,
              {
                backgroundColor: theme.colors.accent,
                bottom: Math.max(insets.bottom, 20) + 6,
              },
            ]}
          >
            <Plus color={theme.colors.inkOnAccent} size={26} strokeWidth={2.5} />
          </TouchableOpacity>
        ) : null}

        <AlarmEditorModal
          initialAlarm={editingAlarm}
          nowMs={nowMs}
          onClose={() => {
            setEditorVisible(false);
            setEditingAlarm(null);
          }}
          onDelete={handleDeleteFromEditor}
          onSave={handleSaveEditor}
          visible={editorVisible}
        />
      </SafeAreaView>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: themeTokens.spacing.screenHorizontal,
    paddingTop: themeTokens.spacing.sm,
    paddingBottom: themeTokens.spacing.md,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  backBtn: {
    width: themeTokens.touchTargetMin,
    height: themeTokens.touchTargetMin,
    borderRadius: themeTokens.radius.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  headerSub: {
    fontSize: 13,
    fontWeight: '500',
  },
  testHeaderBtn: {
    minHeight: 38,
    paddingHorizontal: 13,
    borderRadius: themeTokens.radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  testHeaderText: {
    fontSize: 12,
    fontWeight: '700',
  },
  segmentWrap: {
    paddingHorizontal: themeTokens.spacing.screenHorizontal,
    marginBottom: 12,
  },
  segmentBar: {
    borderRadius: themeTokens.radius.pill,
    padding: 4,
    flexDirection: 'row',
    gap: 4,
  },
  segmentItem: {
    flex: 1,
    minHeight: 40,
    borderRadius: themeTokens.radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  segmentText: {
    fontSize: 13,
    fontWeight: '700',
  },
  scrollContent: {
    paddingHorizontal: themeTokens.spacing.screenHorizontal,
    gap: 14,
  },
  heroCard: {
    padding: 20,
    gap: 6,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heroEyebrow: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
  },
  heroTime: {
    fontSize: 38,
    fontWeight: '700',
    letterSpacing: -0.8,
  },
  heroCountdown: {
    fontSize: 14,
    fontWeight: '800',
  },
  heroMeta: {
    fontSize: 13,
    fontWeight: '500',
  },
  heroEmptyTitle: {
    fontSize: 24,
    fontWeight: '700',
  },
  reliabilityCard: {
    padding: 16,
    gap: 10,
  },
  reliabilityHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  reliabilityHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  reliabilityTextCol: {
    flex: 1,
    gap: 2,
  },
  reliabilityTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  reliabilitySub: {
    fontSize: 12,
    fontWeight: '500',
  },
  reliabilityBody: {
    gap: 10,
    marginTop: 4,
  },
  permissionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 10,
  },
  statusDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  permissionInfo: {
    flex: 1,
    gap: 2,
  },
  permissionLabel: {
    fontSize: 13,
    fontWeight: '700',
  },
  permissionHint: {
    fontSize: 11,
    lineHeight: 15,
  },
  fixBtn: {
    minHeight: 32,
    paddingHorizontal: 14,
    borderRadius: themeTokens.radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fixBtnText: {
    fontSize: 12,
    fontWeight: '800',
  },
  statusText: {
    fontSize: 11,
    fontWeight: '700',
  },
  reliabilityActionsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  reliabilityActionBtn: {
    flex: 1,
    minHeight: 40,
    borderRadius: themeTokens.radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 10,
  },
  reliabilityActionText: {
    fontSize: 12,
    fontWeight: '700',
  },
  emptyCard: {
    alignItems: 'center',
    padding: 24,
    gap: 10,
  },
  emptyTitle: {
    fontSize: 22,
    fontWeight: '700',
  },
  emptyBody: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  startersWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
    marginTop: 6,
  },
  starterPill: {
    minHeight: 38,
    paddingHorizontal: 13,
    borderRadius: themeTokens.radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  starterText: {
    fontSize: 12,
    fontWeight: '700',
  },
  alarmList: {
    gap: 12,
  },
  alarmCard: {
    padding: 18,
  },
  alarmCardMain: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  alarmLeft: {
    flex: 1,
    gap: 4,
  },
  alarmTimeRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
  },
  alarmTimeText: {
    fontSize: 34,
    fontWeight: '700',
    letterSpacing: -0.8,
  },
  alarmPeriodText: {
    fontSize: 14,
    fontWeight: '800',
  },
  alarmLabelText: {
    fontSize: 15,
    fontWeight: '700',
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 2,
  },
  metaBadge: {
    borderRadius: themeTokens.radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  metaBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  alarmCountdownText: {
    fontSize: 12,
    fontWeight: '700',
    marginTop: 2,
  },
  alarmControls: {
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 12,
  },
  cardDeleteBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fab: {
    position: 'absolute',
    right: themeTokens.spacing.screenHorizontal,
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
    shadowColor: '#000',
    shadowOpacity: 0.22,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
  },
});
