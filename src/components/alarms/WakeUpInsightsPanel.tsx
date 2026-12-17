import DateTimePicker, {
  type DateTimePickerEvent,
} from '@react-native-community/datetimepicker';
import * as Haptics from 'expo-haptics';
import {
  AlertCircle,
  BellOff,
  CheckCircle2,
  Clock3,
  Flame,
  Plus,
  Sun,
} from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import type { Alarm, AlarmLog } from '@/db/types';
import { useAppTheme } from '@/hooks/use-app-theme';
import {
  formatAlarmTime12h,
  parseSnoozeTimestamps,
  type WakeUpStats,
} from '@/services/alarm-logic';
import { themeTokens } from '@/theme/tokens';
import {
  buildTodayOccurrenceTimestamps,
  formatDayShortLabel,
  formatWakeUpLogBadge,
  type WakeUpBadgeTone,
} from '@/utils/alarm-ui-helpers';

const TIMELINE_COLORS = {
  onTime: '#2F6F4E',
  snoozed: '#D9822B',
  missed: '#D9483B',
} as const;

interface WakeUpInsightsPanelProps {
  wakeStats: WakeUpStats;
  alarmLogs: readonly AlarmLog[];
  alarms: readonly Alarm[];
  nowMs: number;
  onLogManualWakeUp: (input: {
    alarmId?: string | null;
    alarmLabel: string;
    scheduledAt: number;
    dismissedAt: number;
    snoozeCount?: number;
  }) => unknown;
}

function getTonePalette(
  tone: WakeUpBadgeTone,
  fallbackNeutral: string
): { bg: string; text: string } {
  switch (tone) {
    case 'success':
      return { bg: 'rgba(47, 111, 78, 0.16)', text: '#245B3F' };
    case 'warning':
      return { bg: 'rgba(217, 130, 43, 0.18)', text: '#9A540E' };
    case 'danger':
      return { bg: 'rgba(217, 72, 59, 0.16)', text: '#A72C21' };
    default:
      return { bg: fallbackNeutral, text: '#1A1E17' };
  }
}

export function WakeUpInsightsPanel({
  wakeStats,
  alarmLogs,
  alarms,
  nowMs,
  onLogManualWakeUp,
}: WakeUpInsightsPanelProps) {
  const theme = useAppTheme();

  const defaultSelectedDateKey = useMemo(() => {
    for (let i = wakeStats.dailySeries.length - 1; i >= 0; i--) {
      if (wakeStats.dailySeries[i].status !== 'none') {
        return wakeStats.dailySeries[i].dateKey;
      }
    }
    return wakeStats.dailySeries[wakeStats.dailySeries.length - 1]?.dateKey ?? '';
  }, [wakeStats.dailySeries]);

  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);
  const [manualOpen, setManualOpen] = useState(false);

  const primaryAlarm = alarms[0] ?? null;
  const nowDate = new Date(nowMs);
  const [selectedAlarmId, setSelectedAlarmId] = useState<string | null>(
    primaryAlarm?.id ?? null
  );
  const [schedHour, setSchedHour] = useState(primaryAlarm?.hour ?? 6);
  const [schedMinute, setSchedMinute] = useState(primaryAlarm?.minute ?? 30);
  const [wakeHour, setWakeHour] = useState(() => nowDate.getHours());
  const [wakeMinute, setWakeMinute] = useState(() => nowDate.getMinutes());
  const [manualSnoozes, setManualSnoozes] = useState(0);
  const [activeManualPicker, setActiveManualPicker] = useState<
    'scheduled' | 'wake' | null
  >(null);

  const activeTimelinePoint = useMemo(() => {
    const targetKey = selectedDateKey ?? defaultSelectedDateKey;
    return (
      wakeStats.dailySeries.find((pt) => pt.dateKey === targetKey) ??
      wakeStats.dailySeries[wakeStats.dailySeries.length - 1]
    );
  }, [defaultSelectedDateKey, selectedDateKey, wakeStats.dailySeries]);

  const todayBadge = wakeStats.todayLog
    ? formatWakeUpLogBadge(wakeStats.todayLog)
    : null;
  const todayTonePalette = todayBadge
    ? getTonePalette(todayBadge.tone, theme.colors.sandPill)
    : null;

  const schedFormatted = formatAlarmTime12h(schedHour, schedMinute);
  const wakeFormatted = formatAlarmTime12h(wakeHour, wakeMinute);

  const manualPickerValue = new Date(nowMs);
  if (activeManualPicker === 'scheduled') {
    manualPickerValue.setHours(schedHour, schedMinute, 0, 0);
  } else {
    manualPickerValue.setHours(wakeHour, wakeMinute, 0, 0);
  }

  const handleManualPickerChange = (
    event: DateTimePickerEvent,
    picked?: Date
  ) => {
    const target = activeManualPicker;
    if (Platform.OS === 'android') {
      setActiveManualPicker(null);
    }
    if (event.type !== 'set' || !picked || !target) return;
    if (target === 'scheduled') {
      setSchedHour(picked.getHours());
      setSchedMinute(picked.getMinutes());
    } else {
      setWakeHour(picked.getHours());
      setWakeMinute(picked.getMinutes());
    }
  };

  const handleSelectAlarmPresetForManual = (alarm: Alarm | null) => {
    if (!alarm) {
      setSelectedAlarmId(null);
      return;
    }
    setSelectedAlarmId(alarm.id);
    setSchedHour(alarm.hour);
    setSchedMinute(alarm.minute);
  };

  const handleSaveManualLog = () => {
    const chosenAlarm = alarms.find((a) => a.id === selectedAlarmId) ?? null;
    const { scheduledAt, dismissedAt } = buildTodayOccurrenceTimestamps(
      schedHour,
      schedMinute,
      wakeHour,
      wakeMinute,
      nowMs
    );

    onLogManualWakeUp({
      alarmId: chosenAlarm ? chosenAlarm.id : null,
      alarmLabel: chosenAlarm ? chosenAlarm.label : 'Morning Wake-Up',
      scheduledAt,
      dismissedAt,
      snoozeCount: manualSnoozes,
    });
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
      () => {}
    );
    setManualOpen(false);
    setSelectedDateKey(null);
  };

  const recentLogs = useMemo(() => alarmLogs.slice(0, 30), [alarmLogs]);

  return (
    <View style={styles.container}>
      <SurfaceCard style={styles.card} tone="cream">
        <View style={styles.cardHeaderRow}>
          <View style={styles.cardHeaderLeft}>
            <Sun color={theme.colors.accent} size={18} strokeWidth={2.2} />
            <Text style={[styles.cardTitle, { color: theme.colors.inkPrimary }]}>
              Today&apos;s Wake-Up
            </Text>
          </View>
          <TouchableOpacity
            accessibilityLabel="Log Wake-Up Manually"
            accessibilityRole="button"
            activeOpacity={0.82}
            onPress={() => setManualOpen((prev) => !prev)}
            style={[
              styles.manualTogglePill,
              {
                backgroundColor: manualOpen
                  ? theme.colors.olivePillDark
                  : theme.colors.sandPill,
              },
            ]}
          >
            <Plus
              color={
                manualOpen ? theme.colors.inkOnDark : theme.colors.inkPrimary
              }
              size={14}
              strokeWidth={2.4}
            />
            <Text
              style={[
                styles.manualToggleText,
                {
                  color: manualOpen
                    ? theme.colors.inkOnDark
                    : theme.colors.inkPrimary,
                },
              ]}
            >
              {manualOpen ? 'Close' : 'Log Wake-Up Manually'}
            </Text>
          </TouchableOpacity>
        </View>

        {wakeStats.todayLog && todayBadge && todayTonePalette ? (
          <View
            style={[
              styles.todayStatusBox,
              {
                backgroundColor: theme.colors.canvasPrimary,
                borderColor: theme.colors.borderWarm,
              },
            ]}
          >
            <View style={styles.todayTopRow}>
              <Text
                style={[styles.todayLabelText, { color: theme.colors.inkPrimary }]}
              >
                {wakeStats.todayLog.alarmLabel}
              </Text>
              <View
                style={[
                  styles.statusBadgePill,
                  { backgroundColor: todayTonePalette.bg },
                ]}
              >
                <Text
                  style={[
                    styles.statusBadgeText,
                    { color: todayTonePalette.text },
                  ]}
                >
                  {todayBadge.text}
                </Text>
              </View>
            </View>
            <Text
              style={[styles.todayMetaText, { color: theme.colors.inkSecondary }]}
            >
              Scheduled{' '}
              {
                formatAlarmTime12h(
                  new Date(wakeStats.todayLog.scheduledAt).getHours(),
                  new Date(wakeStats.todayLog.scheduledAt).getMinutes()
                ).fullLabel
              }{' '}
              · Actual{' '}
              {wakeStats.todayLog.dismissedAt !== null
                ? formatAlarmTime12h(
                    new Date(wakeStats.todayLog.dismissedAt).getHours(),
                    new Date(wakeStats.todayLog.dismissedAt).getMinutes()
                  ).fullLabel
                : 'Not dismissed'}
            </Text>
          </View>
        ) : (
          <Text style={[styles.emptyHintText, { color: theme.colors.inkSecondary }]}>
            No alarm dismissed yet today. Log a wake-up manually or wait for your
            next alarm.
          </Text>
        )}

        {manualOpen ? (
          <View
            style={[
              styles.manualFormBox,
              {
                backgroundColor: theme.colors.canvasPrimary,
                borderColor: theme.colors.borderWarm,
              },
            ]}
          >
            {alarms.length > 0 ? (
              <View style={styles.manualField}>
                <Text
                  style={[
                    styles.manualFieldLabel,
                    { color: theme.colors.inkSecondary },
                  ]}
                >
                  Alarm
                </Text>
                <View style={styles.wrapRow}>
                  {alarms.slice(0, 4).map((alarm) => {
                    const selected = selectedAlarmId === alarm.id;
                    return (
                      <Pressable
                        key={alarm.id}
                        accessibilityRole="radio"
                        accessibilityState={{ selected }}
                        onPress={() => handleSelectAlarmPresetForManual(alarm)}
                        style={[
                          styles.compactChip,
                          {
                            backgroundColor: selected
                              ? theme.colors.olivePillDark
                              : theme.colors.sandPill,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.compactChipText,
                            {
                              color: selected
                                ? theme.colors.inkOnDark
                                : theme.colors.inkPrimary,
                            },
                          ]}
                        >
                          {alarm.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                  <Pressable
                    accessibilityRole="radio"
                    accessibilityState={{ selected: selectedAlarmId === null }}
                    onPress={() => handleSelectAlarmPresetForManual(null)}
                    style={[
                      styles.compactChip,
                      {
                        backgroundColor:
                          selectedAlarmId === null
                            ? theme.colors.olivePillDark
                            : theme.colors.sandPill,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.compactChipText,
                        {
                          color:
                            selectedAlarmId === null
                              ? theme.colors.inkOnDark
                              : theme.colors.inkPrimary,
                        },
                      ]}
                    >
                      Custom
                    </Text>
                  </Pressable>
                </View>
              </View>
            ) : null}

            <View style={styles.manualTimesRow}>
              <TouchableOpacity
                accessibilityLabel={`Scheduled time ${schedFormatted.fullLabel}`}
                accessibilityRole="button"
                activeOpacity={0.82}
                onPress={() => setActiveManualPicker('scheduled')}
                style={[
                  styles.manualTimeBtn,
                  { backgroundColor: theme.colors.sandPill },
                ]}
              >
                <Text
                  style={[
                    styles.manualTimeCaption,
                    { color: theme.colors.inkSecondary },
                  ]}
                >
                  Scheduled
                </Text>
                <Text
                  style={[styles.manualTimeVal, { color: theme.colors.inkPrimary }]}
                >
                  {schedFormatted.fullLabel}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                accessibilityLabel={`Actual wake time ${wakeFormatted.fullLabel}`}
                accessibilityRole="button"
                activeOpacity={0.82}
                onPress={() => setActiveManualPicker('wake')}
                style={[
                  styles.manualTimeBtn,
                  { backgroundColor: theme.colors.sandPill },
                ]}
              >
                <Text
                  style={[
                    styles.manualTimeCaption,
                    { color: theme.colors.inkSecondary },
                  ]}
                >
                  Woke Up
                </Text>
                <Text
                  style={[styles.manualTimeVal, { color: theme.colors.inkPrimary }]}
                >
                  {wakeFormatted.fullLabel}
                </Text>
              </TouchableOpacity>
            </View>

            {activeManualPicker ? (
              <DateTimePicker
                display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                is24Hour={false}
                mode="time"
                onChange={handleManualPickerChange}
                value={manualPickerValue}
              />
            ) : null}

            <View style={styles.manualField}>
              <Text
                style={[
                  styles.manualFieldLabel,
                  { color: theme.colors.inkSecondary },
                ]}
              >
                Snoozes
              </Text>
              <View style={styles.wrapRow}>
                {[0, 1, 2, 3].map((count) => {
                  const active = manualSnoozes === count;
                  return (
                    <Pressable
                      key={count}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: active }}
                      onPress={() => setManualSnoozes(count)}
                      style={[
                        styles.compactChip,
                        {
                          backgroundColor: active
                            ? theme.colors.olivePillDark
                            : theme.colors.sandPill,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.compactChipText,
                          {
                            color: active
                              ? theme.colors.inkOnDark
                              : theme.colors.inkPrimary,
                          },
                        ]}
                      >
                        {count === 3 ? '3+' : String(count)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <TouchableOpacity
              accessibilityLabel="Save manual wake-up log"
              accessibilityRole="button"
              activeOpacity={0.85}
              onPress={handleSaveManualLog}
              style={[
                styles.saveManualBtn,
                { backgroundColor: theme.colors.accent },
              ]}
            >
              <Text
                style={[
                  styles.saveManualBtnText,
                  { color: theme.colors.inkOnAccent },
                ]}
              >
                Save Log
              </Text>
            </TouchableOpacity>
          </View>
        ) : null}
      </SurfaceCard>

      <View style={styles.kpiGrid}>
        <View style={styles.kpiRow}>
          <SurfaceCard style={styles.kpiTile} tone="mint">
            <View style={styles.kpiTop}>
              <Text style={[styles.kpiTitle, { color: theme.colors.inkPrimary }]}>
                Avg Wake Time
              </Text>
              <Clock3 color={theme.colors.inkPrimary} size={17} strokeWidth={2} />
            </View>
            <Text
              style={[
                styles.kpiValue,
                { color: theme.colors.inkPrimary, fontFamily: theme.fonts.display },
              ]}
            >
              {wakeStats.averageWakeTimeLabel ?? '—'}
            </Text>
            <Text style={[styles.kpiSub, { color: theme.colors.inkPrimary }]}>
              {wakeStats.awakeCount} awake day{wakeStats.awakeCount === 1 ? '' : 's'}
            </Text>
          </SurfaceCard>

          <SurfaceCard style={styles.kpiTile} tone="cream">
            <View style={styles.kpiTop}>
              <Text style={[styles.kpiTitle, { color: theme.colors.inkPrimary }]}>
                On-Time Streak
              </Text>
              <CheckCircle2 color={TIMELINE_COLORS.onTime} size={17} strokeWidth={2} />
            </View>
            <Text
              style={[
                styles.kpiValue,
                { color: theme.colors.inkPrimary, fontFamily: theme.fonts.display },
              ]}
            >
              {wakeStats.onTimeStreakDays}d
            </Text>
            <Text style={[styles.kpiSub, { color: theme.colors.inkSecondary }]}>
              0 snoozes
            </Text>
          </SurfaceCard>
        </View>

        <View style={styles.kpiRow}>
          <SurfaceCard style={styles.kpiTile} tone="olive">
            <View style={styles.kpiTop}>
              <Text style={[styles.kpiTitle, { color: theme.colors.inkOnDark }]}>
                Awake Streak
              </Text>
              <Flame color={theme.colors.inkOnDark} size={17} strokeWidth={2} />
            </View>
            <Text
              style={[
                styles.kpiValue,
                { color: theme.colors.inkOnDark, fontFamily: theme.fonts.display },
              ]}
            >
              {wakeStats.awakeStreakDays}d
            </Text>
            <Text style={[styles.kpiSub, { color: theme.colors.inkOnDarkMuted }]}>
              No misses
            </Text>
          </SurfaceCard>

          <SurfaceCard style={styles.kpiTile} tone="taupe">
            <View style={styles.kpiTop}>
              <Text style={[styles.kpiTitle, { color: theme.colors.inkOnDark }]}>
                14d Snoozes
              </Text>
              <AlertCircle color={theme.colors.inkOnDark} size={17} strokeWidth={2} />
            </View>
            <Text
              style={[
                styles.kpiValue,
                { color: theme.colors.inkOnDark, fontFamily: theme.fonts.display },
              ]}
            >
              {wakeStats.totalSnoozes}
            </Text>
            <Text style={[styles.kpiSub, { color: theme.colors.inkOnDarkMuted }]}>
              {wakeStats.averageSnoozesPerAwakeDay}/day
            </Text>
          </SurfaceCard>
        </View>
      </View>

      <SurfaceCard style={styles.card} tone="cream">
        <View style={styles.cardHeaderRow}>
          <Text style={[styles.cardTitle, { color: theme.colors.inkPrimary }]}>
            14-Day Wake-Up Timeline
          </Text>
          <View style={styles.legendRow}>
            <View style={styles.legendItem}>
              <View
                style={[
                  styles.legendDot,
                  { backgroundColor: TIMELINE_COLORS.onTime },
                ]}
              />
              <Text style={[styles.legendLabel, { color: theme.colors.inkSecondary }]}>
                On time
              </Text>
            </View>
            <View style={styles.legendItem}>
              <View
                style={[
                  styles.legendDot,
                  { backgroundColor: TIMELINE_COLORS.snoozed },
                ]}
              />
              <Text style={[styles.legendLabel, { color: theme.colors.inkSecondary }]}>
                Snoozed
              </Text>
            </View>
            <View style={styles.legendItem}>
              <View
                style={[
                  styles.legendDot,
                  { backgroundColor: TIMELINE_COLORS.missed },
                ]}
              />
              <Text style={[styles.legendLabel, { color: theme.colors.inkSecondary }]}>
                Missed
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.timelineRow}>
          {wakeStats.dailySeries.map((pt) => {
            const selected = activeTimelinePoint?.dateKey === pt.dateKey;
            const isOnTime =
              pt.status === 'awake' &&
              pt.snoozeCount === 0 &&
              (pt.wakeDelayMinutes ?? 0) <= 5;
            const dotColor =
              pt.status === 'none'
                ? theme.colors.sandPill
                : pt.status === 'missed'
                  ? TIMELINE_COLORS.missed
                  : isOnTime
                    ? TIMELINE_COLORS.onTime
                    : TIMELINE_COLORS.snoozed;

            return (
              <TouchableOpacity
                key={pt.dateKey}
                accessibilityLabel={formatDayShortLabel(pt.dateKey)}
                accessibilityRole="button"
                activeOpacity={0.8}
                onPress={() => setSelectedDateKey(pt.dateKey)}
                style={[
                  styles.timelineCol,
                  {
                    borderColor: selected ? theme.colors.accent : 'transparent',
                  },
                ]}
              >
                <View
                  style={[
                    styles.timelinePill,
                    {
                      backgroundColor: dotColor,
                      height: pt.status === 'none' ? 14 : 28,
                    },
                  ]}
                />
                <Text
                  style={[
                    styles.timelineDayNum,
                    {
                      color: selected
                        ? theme.colors.inkPrimary
                        : theme.colors.inkSecondary,
                    },
                  ]}
                >
                  {pt.dateKey.slice(-2)}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {activeTimelinePoint ? (
          <View
            style={[
              styles.timelineDetailStrip,
              {
                backgroundColor: theme.colors.canvasPrimary,
                borderColor: theme.colors.borderWarm,
              },
            ]}
          >
            <Text
              style={[
                styles.timelineDetailTitle,
                { color: theme.colors.inkPrimary },
              ]}
            >
              {formatDayShortLabel(activeTimelinePoint.dateKey)} ·{' '}
              {activeTimelinePoint.dateKey}
            </Text>
            {activeTimelinePoint.status === 'none' ? (
              <Text
                style={[
                  styles.timelineDetailSub,
                  { color: theme.colors.inkSecondary },
                ]}
              >
                No alarm recorded on this date
              </Text>
            ) : (
              <Text
                style={[
                  styles.timelineDetailSub,
                  { color: theme.colors.inkSecondary },
                ]}
              >
                Scheduled: {activeTimelinePoint.scheduledLabel ?? '—'} · Woke up:{' '}
                {activeTimelinePoint.wokeUpLabel ?? '—'} · Snoozes:{' '}
                {activeTimelinePoint.snoozeCount}
                {activeTimelinePoint.wakeDelayMinutes !== null
                  ? ` (+${activeTimelinePoint.wakeDelayMinutes}m)`
                  : ''}
              </Text>
            )}
          </View>
        ) : null}
      </SurfaceCard>

      <SurfaceCard style={styles.card} tone="cream">
        <Text style={[styles.cardTitle, { color: theme.colors.inkPrimary }]}>
          Recent Wake-Up History
        </Text>
        {recentLogs.length === 0 ? (
          <View style={styles.emptyHistoryBox}>
            <BellOff color={theme.colors.inkSecondary} size={22} strokeWidth={1.8} />
            <Text
              style={[styles.emptyHintText, { color: theme.colors.inkSecondary }]}
            >
              Your morning wake-ups and snooze history will appear here automatically.
            </Text>
          </View>
        ) : (
          <View style={styles.historyList}>
            {recentLogs.map((log) => {
              const badge = formatWakeUpLogBadge(log);
              const palette = getTonePalette(badge.tone, theme.colors.sandPill);
              const schedDate = new Date(log.scheduledAt);
              const schedText = formatAlarmTime12h(
                schedDate.getHours(),
                schedDate.getMinutes()
              ).fullLabel;
              const wokeText =
                log.dismissedAt !== null
                  ? formatAlarmTime12h(
                      new Date(log.dismissedAt).getHours(),
                      new Date(log.dismissedAt).getMinutes()
                    ).fullLabel
                  : '—';
              const snoozeTimes = parseSnoozeTimestamps(log.snoozeTimestampsJson);

              return (
                <View
                  key={log.id}
                  style={[
                    styles.historyRow,
                    { borderColor: theme.colors.borderWarm },
                  ]}
                >
                  <View style={styles.historyLeft}>
                    <Text
                      style={[
                        styles.historyTitle,
                        { color: theme.colors.inkPrimary },
                      ]}
                    >
                      {formatDayShortLabel(log.dateKey)} · {log.alarmLabel}
                    </Text>
                    <Text
                      style={[
                        styles.historyMeta,
                        { color: theme.colors.inkSecondary },
                      ]}
                    >
                      {schedText} → {wokeText}
                    </Text>
                    {snoozeTimes.length > 0 ? (
                      <Text
                        style={[
                          styles.historySnoozes,
                          { color: theme.colors.inkSecondary },
                        ]}
                      >
                        Snoozed at{' '}
                        {snoozeTimes
                          .map((ts) => {
                            const d = new Date(ts);
                            return formatAlarmTime12h(d.getHours(), d.getMinutes())
                              .fullLabel;
                          })
                          .join(', ')}
                      </Text>
                    ) : null}
                  </View>

                  <View
                    style={[
                      styles.statusBadgePill,
                      { backgroundColor: palette.bg },
                    ]}
                  >
                    <Text
                      style={[styles.statusBadgeText, { color: palette.text }]}
                    >
                      {badge.text}
                    </Text>
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </SurfaceCard>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 14,
  },
  card: {
    gap: 12,
    padding: 18,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    flexWrap: 'wrap',
  },
  cardHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  manualTogglePill: {
    minHeight: 34,
    paddingHorizontal: 12,
    borderRadius: themeTokens.radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  manualToggleText: {
    fontSize: 12,
    fontWeight: '700',
  },
  todayStatusBox: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
    gap: 6,
  },
  todayTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  todayLabelText: {
    fontSize: 15,
    fontWeight: '700',
    flex: 1,
  },
  todayMetaText: {
    fontSize: 13,
    fontWeight: '500',
  },
  statusBadgePill: {
    borderRadius: themeTokens.radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: '800',
  },
  emptyHintText: {
    fontSize: 13,
    lineHeight: 19,
  },
  manualFormBox: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 12,
    gap: 12,
  },
  manualField: {
    gap: 6,
  },
  manualFieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  wrapRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  compactChip: {
    minHeight: 34,
    paddingHorizontal: 12,
    borderRadius: themeTokens.radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compactChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  manualTimesRow: {
    flexDirection: 'row',
    gap: 10,
  },
  manualTimeBtn: {
    flex: 1,
    borderRadius: 14,
    padding: 10,
    gap: 2,
  },
  manualTimeCaption: {
    fontSize: 11,
    fontWeight: '600',
  },
  manualTimeVal: {
    fontSize: 16,
    fontWeight: '700',
  },
  saveManualBtn: {
    minHeight: 44,
    borderRadius: themeTokens.radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveManualBtnText: {
    fontSize: 14,
    fontWeight: '800',
  },
  kpiGrid: {
    gap: 12,
  },
  kpiRow: {
    flexDirection: 'row',
    gap: 12,
  },
  kpiTile: {
    flex: 1,
    padding: 16,
    gap: 6,
  },
  kpiTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  kpiTitle: {
    fontSize: 12,
    fontWeight: '700',
  },
  kpiValue: {
    fontSize: 24,
    fontWeight: '700',
    marginTop: 4,
  },
  kpiSub: {
    fontSize: 12,
    fontWeight: '500',
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
  timelineRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 3,
    paddingTop: 6,
  },
  timelineCol: {
    flex: 1,
    alignItems: 'center',
    gap: 5,
    paddingVertical: 4,
    borderRadius: 10,
    borderWidth: 1.5,
  },
  timelinePill: {
    width: 12,
    borderRadius: 6,
  },
  timelineDayNum: {
    fontSize: 10,
    fontWeight: '700',
  },
  timelineDetailStrip: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 10,
    gap: 3,
  },
  timelineDetailTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  timelineDetailSub: {
    fontSize: 12,
    fontWeight: '500',
  },
  emptyHistoryBox: {
    alignItems: 'center',
    paddingVertical: 16,
    gap: 8,
  },
  historyList: {
    gap: 10,
  },
  historyRow: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 10,
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  historyLeft: {
    flex: 1,
    gap: 2,
  },
  historyTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  historyMeta: {
    fontSize: 12,
    fontWeight: '500',
  },
  historySnoozes: {
    fontSize: 11,
    fontWeight: '500',
  },
});
