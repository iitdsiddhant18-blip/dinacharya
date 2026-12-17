import DateTimePicker, {
  type DateTimePickerEvent,
} from '@react-native-community/datetimepicker';
import { Bell, Check, Trash2, Vibrate, X } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import type { Alarm } from '@/db/types';
import { useAppTheme } from '@/hooks/use-app-theme';
import {
  computeNextAlarmTriggerAt,
  formatAlarmTime12h,
  formatRepeatDaysSummary,
  formatTimeUntilAlarm,
  parseRepeatDays,
} from '@/services/alarm-logic';
import { themeTokens } from '@/theme/tokens';
import {
  ALARM_LABEL_PRESETS,
  applyRepeatPreset,
  DAY_CHIP_LABELS,
  MAX_SNOOZE_OPTIONS,
  SNOOZE_MINUTE_OPTIONS,
  stepAlarmTime,
  toggleRepeatDay,
} from '@/utils/alarm-ui-helpers';

export interface AlarmEditorSaveValues {
  id?: string;
  label: string;
  hour: number;
  minute: number;
  repeatDays: number[];
  enabled: boolean;
  snoozeMinutes: number;
  maxSnoozes: number;
  vibrate: boolean;
}

interface AlarmEditorModalProps {
  visible: boolean;
  initialAlarm?: Alarm | null;
  nowMs: number;
  onClose: () => void;
  onSave: (values: AlarmEditorSaveValues) => Promise<void> | void;
  onDelete?: (alarmId: string) => Promise<void> | void;
}

function sameDayArray(a: readonly number[], b: readonly number[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((v, idx) => v === b[idx]);
}

export function AlarmEditorModal({
  visible,
  initialAlarm = null,
  nowMs,
  onClose,
  onSave,
  onDelete,
}: AlarmEditorModalProps) {
  const theme = useAppTheme();

  const [hour, setHour] = useState(6);
  const [minute, setMinute] = useState(30);
  const [label, setLabel] = useState('Morning Wake-Up');
  const [repeatDays, setRepeatDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [snoozeMinutes, setSnoozeMinutes] = useState(5);
  const [maxSnoozes, setMaxSnoozes] = useState(3);
  const [vibrate, setVibrate] = useState(true);
  const [pickerVisible, setPickerVisible] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible) return;
    if (initialAlarm) {
      setHour(initialAlarm.hour);
      setMinute(initialAlarm.minute);
      setLabel(initialAlarm.label);
      setRepeatDays(parseRepeatDays(initialAlarm.repeatDaysJson));
      setSnoozeMinutes(initialAlarm.snoozeMinutes);
      setMaxSnoozes(initialAlarm.maxSnoozes);
      setVibrate(initialAlarm.vibrate);
    } else {
      setHour(6);
      setMinute(30);
      setLabel('Morning Wake-Up');
      setRepeatDays([1, 2, 3, 4, 5]);
      setSnoozeMinutes(5);
      setMaxSnoozes(3);
      setVibrate(true);
    }
    setPickerVisible(false);
    setSaving(false);
  }, [visible, initialAlarm]);

  const timeFormatted = formatAlarmTime12h(hour, minute);
  const previewTriggerAt = computeNextAlarmTriggerAt(
    { hour, minute, repeatDays },
    nowMs
  );
  const previewCountdown = formatTimeUntilAlarm(previewTriggerAt, nowMs);
  const repeatSummary = formatRepeatDaysSummary(repeatDays);

  const pickerDateValue = new Date(nowMs);
  pickerDateValue.setHours(hour, minute, 0, 0);

  const handleTimePickerChange = (
    event: DateTimePickerEvent,
    selectedDate?: Date
  ) => {
    if (Platform.OS === 'android') {
      setPickerVisible(false);
    }
    if (event.type !== 'set' || !selectedDate) {
      return;
    }
    setHour(selectedDate.getHours());
    setMinute(selectedDate.getMinutes());
  };

  const handleStep = (deltaMinutes: number) => {
    const next = stepAlarmTime(hour, minute, deltaMinutes);
    setHour(next.hour);
    setMinute(next.minute);
  };

  const handleSavePress = async () => {
    if (saving) return;
    setSaving(true);
    try {
      await onSave({
        id: initialAlarm?.id,
        label: label.trim() || 'Alarm',
        hour,
        minute,
        repeatDays,
        enabled: true,
        snoozeMinutes,
        maxSnoozes,
        vibrate,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePress = () => {
    if (!initialAlarm || !onDelete) return;
    Alert.alert(
      'Delete Alarm?',
      `Delete "${initialAlarm.label}" (${timeFormatted.fullLabel})? Past wake-up logs will be preserved in Insights.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void onDelete(initialAlarm.id);
          },
        },
      ]
    );
  };

  return (
    <Modal
      animationType="slide"
      onRequestClose={onClose}
      transparent
      visible={visible}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.backdrop}
      >
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: theme.colors.cardCream,
              borderColor: theme.colors.borderWarm,
            },
          ]}
        >
          <View style={styles.sheetHeader}>
            <Text
              style={[
                styles.sheetTitle,
                { color: theme.colors.inkPrimary, fontFamily: theme.fonts.display },
              ]}
            >
              {initialAlarm ? 'Edit Alarm' : 'New Daily Alarm'}
            </Text>
            <TouchableOpacity
              accessibilityLabel="Close alarm editor"
              accessibilityRole="button"
              activeOpacity={0.8}
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: theme.colors.sandPill }]}
            >
              <X color={theme.colors.inkPrimary} size={18} strokeWidth={2.2} />
            </TouchableOpacity>
          </View>

          <ScrollView
            contentContainerStyle={styles.scrollBody}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View
              style={[
                styles.timeHeroBox,
                {
                  backgroundColor: theme.colors.canvasPrimary,
                  borderColor: theme.colors.borderWarm,
                },
              ]}
            >
              <TouchableOpacity
                accessibilityLabel={`Alarm time ${timeFormatted.fullLabel}. Tap to change`}
                accessibilityRole="button"
                activeOpacity={0.82}
                onPress={() => setPickerVisible(true)}
                style={styles.timeTapArea}
              >
                <View style={styles.timeDigitsRow}>
                  <Text
                    style={[
                      styles.timeHeroDigits,
                      {
                        color: theme.colors.inkPrimary,
                        fontFamily: theme.fonts.display,
                      },
                    ]}
                  >
                    {timeFormatted.timeText}
                  </Text>
                  <Text
                    style={[styles.timeHeroPeriod, { color: theme.colors.accent }]}
                  >
                    {timeFormatted.period}
                  </Text>
                </View>
                <Text
                  style={[styles.timeCountdownText, { color: theme.colors.inkSecondary }]}
                >
                  {previewCountdown} · {repeatSummary}
                </Text>
              </TouchableOpacity>

              <View style={styles.steppersRow}>
                {[-15, -5, 5, 15].map((delta) => (
                  <TouchableOpacity
                    key={delta}
                    accessibilityLabel={`Adjust alarm by ${delta > 0 ? `+${delta}` : delta} minutes`}
                    accessibilityRole="button"
                    activeOpacity={0.82}
                    onPress={() => handleStep(delta)}
                    style={[
                      styles.stepperPill,
                      { backgroundColor: theme.colors.sandPill },
                    ]}
                  >
                    <Text
                      style={[styles.stepperText, { color: theme.colors.inkPrimary }]}
                    >
                      {delta > 0 ? `+${delta}m` : `${delta}m`}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              {pickerVisible ? (
                <View style={styles.pickerWrap}>
                  <DateTimePicker
                    display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                    is24Hour={false}
                    mode="time"
                    onChange={handleTimePickerChange}
                    value={pickerDateValue}
                  />
                  {Platform.OS === 'ios' ? (
                    <TouchableOpacity
                      accessibilityRole="button"
                      activeOpacity={0.8}
                      onPress={() => setPickerVisible(false)}
                      style={[
                        styles.iosDoneBtn,
                        { backgroundColor: theme.colors.sandPill },
                      ]}
                    >
                      <Text
                        style={[
                          styles.iosDoneText,
                          { color: theme.colors.inkPrimary },
                        ]}
                      >
                        Done
                      </Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              ) : null}
            </View>

            <View style={styles.section}>
              <Text style={[styles.sectionLabel, { color: theme.colors.inkSecondary }]}>
                Label
              </Text>
              <TextInput
                accessibilityLabel="Alarm label"
                maxLength={80}
                onChangeText={setLabel}
                placeholder="Alarm label"
                placeholderTextColor={theme.colors.inkSecondary}
                style={[
                  styles.labelInput,
                  {
                    backgroundColor: theme.colors.canvasPrimary,
                    borderColor: theme.colors.borderWarm,
                    color: theme.colors.inkPrimary,
                  },
                ]}
                value={label}
              />
              <ScrollView
                contentContainerStyle={styles.horizontalPills}
                horizontal
                showsHorizontalScrollIndicator={false}
              >
                {ALARM_LABEL_PRESETS.map((preset) => {
                  const selected = label.trim() === preset;
                  return (
                    <Pressable
                      key={preset}
                      accessibilityLabel={`Label preset ${preset}`}
                      accessibilityRole="button"
                      onPress={() => setLabel(preset)}
                      style={[
                        styles.presetChip,
                        {
                          backgroundColor: selected
                            ? theme.colors.olivePillDark
                            : theme.colors.sandPill,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.presetChipText,
                          {
                            color: selected
                              ? theme.colors.inkOnDark
                              : theme.colors.inkPrimary,
                          },
                        ]}
                      >
                        {preset}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>

            <View style={styles.section}>
              <Text style={[styles.sectionLabel, { color: theme.colors.inkSecondary }]}>
                Repeat Days
              </Text>
              <View style={styles.wrapRow}>
                {(
                  [
                    { key: 'once', label: 'Once' },
                    { key: 'weekdays', label: 'Weekdays' },
                    { key: 'weekends', label: 'Weekends' },
                    { key: 'everyday', label: 'Every day' },
                  ] as const
                ).map((item) => {
                  const presetDays = applyRepeatPreset(item.key);
                  const active = sameDayArray(repeatDays, presetDays);
                  return (
                    <Pressable
                      key={item.key}
                      accessibilityLabel={`Repeat preset ${item.label}`}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: active }}
                      onPress={() => setRepeatDays(presetDays)}
                      style={[
                        styles.presetChip,
                        {
                          backgroundColor: active
                            ? theme.colors.olivePillDark
                            : theme.colors.sandPill,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.presetChipText,
                          {
                            color: active
                              ? theme.colors.inkOnDark
                              : theme.colors.inkPrimary,
                          },
                        ]}
                      >
                        {item.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <View style={styles.dayCirclesRow}>
                {DAY_CHIP_LABELS.map((item) => {
                  const selected = repeatDays.includes(item.day);
                  return (
                    <TouchableOpacity
                      key={item.day}
                      accessibilityLabel={item.name}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: selected }}
                      activeOpacity={0.82}
                      onPress={() =>
                        setRepeatDays((prev) => toggleRepeatDay(prev, item.day))
                      }
                      style={[
                        styles.dayCircle,
                        {
                          backgroundColor: selected
                            ? theme.colors.accent
                            : theme.colors.sandPill,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.dayCircleText,
                          {
                            color: selected
                              ? theme.colors.inkOnAccent
                              : theme.colors.inkPrimary,
                          },
                        ]}
                      >
                        {item.short}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            <View style={styles.section}>
              <Text style={[styles.sectionLabel, { color: theme.colors.inkSecondary }]}>
                Snooze Duration
              </Text>
              <View style={styles.wrapRow}>
                {SNOOZE_MINUTE_OPTIONS.map((mins) => {
                  const active = snoozeMinutes === mins;
                  return (
                    <Pressable
                      key={mins}
                      accessibilityLabel={`Snooze ${mins} minutes`}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: active }}
                      onPress={() => setSnoozeMinutes(mins)}
                      style={[
                        styles.optionPill,
                        {
                          backgroundColor: active
                            ? theme.colors.olivePillDark
                            : theme.colors.sandPill,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.presetChipText,
                          {
                            color: active
                              ? theme.colors.inkOnDark
                              : theme.colors.inkPrimary,
                          },
                        ]}
                      >
                        {mins}m
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.section}>
              <Text style={[styles.sectionLabel, { color: theme.colors.inkSecondary }]}>
                Max Snoozes
              </Text>
              <View style={styles.wrapRow}>
                {MAX_SNOOZE_OPTIONS.map((cap) => {
                  const active = maxSnoozes === cap;
                  const capLabel = cap === 0 ? 'No snooze' : `${cap}×`;
                  return (
                    <Pressable
                      key={cap}
                      accessibilityLabel={`Max snoozes ${capLabel}`}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: active }}
                      onPress={() => setMaxSnoozes(cap)}
                      style={[
                        styles.optionPill,
                        {
                          backgroundColor: active
                            ? theme.colors.olivePillDark
                            : theme.colors.sandPill,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.presetChipText,
                          {
                            color: active
                              ? theme.colors.inkOnDark
                              : theme.colors.inkPrimary,
                          },
                        ]}
                      >
                        {capLabel}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View
              style={[
                styles.switchRow,
                {
                  backgroundColor: theme.colors.canvasPrimary,
                  borderColor: theme.colors.borderWarm,
                },
              ]}
            >
              <View style={styles.switchLeft}>
                <Vibrate color={theme.colors.inkPrimary} size={18} strokeWidth={2} />
                <Text
                  style={[styles.switchLabel, { color: theme.colors.inkPrimary }]}
                >
                  Vibrate while ringing
                </Text>
              </View>
              <Switch
                accessibilityLabel="Vibrate while ringing"
                onValueChange={setVibrate}
                thumbColor={
                  vibrate ? theme.colors.accent : theme.colors.inkOnDarkMuted
                }
                trackColor={{
                  false: theme.colors.sandPill,
                  true: theme.colors.olivePillDark,
                }}
                value={vibrate}
              />
            </View>

            <TouchableOpacity
              accessibilityLabel="Save Alarm"
              accessibilityRole="button"
              activeOpacity={0.85}
              disabled={saving}
              onPress={() => {
                void handleSavePress();
              }}
              style={[
                styles.saveBtn,
                {
                  backgroundColor: theme.colors.accent,
                  opacity: saving ? 0.65 : 1,
                },
              ]}
            >
              <Bell color={theme.colors.inkOnAccent} size={18} strokeWidth={2.2} />
              <Text style={[styles.saveBtnText, { color: theme.colors.inkOnAccent }]}>
                {saving ? 'Saving...' : 'Save Alarm'}
              </Text>
              <Check color={theme.colors.inkOnAccent} size={18} strokeWidth={2.4} />
            </TouchableOpacity>

            {initialAlarm && onDelete ? (
              <TouchableOpacity
                accessibilityLabel="Delete Alarm"
                accessibilityRole="button"
                activeOpacity={0.82}
                onPress={handleDeletePress}
                style={[
                  styles.deleteBtn,
                  { borderColor: theme.colors.borderWarm },
                ]}
              >
                <Trash2 color={theme.colors.danger} size={17} strokeWidth={2} />
                <Text style={[styles.deleteBtnText, { color: theme.colors.danger }]}>
                  Delete Alarm
                </Text>
              </TouchableOpacity>
            ) : null}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(18, 22, 16, 0.56)',
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '90%',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    paddingHorizontal: themeTokens.spacing.screenHorizontal,
    paddingTop: 18,
    paddingBottom: 24,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  sheetTitle: {
    fontSize: 22,
    fontWeight: '700',
  },
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollBody: {
    gap: 18,
    paddingBottom: 18,
  },
  timeHeroBox: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 16,
    alignItems: 'center',
    gap: 12,
  },
  timeTapArea: {
    alignItems: 'center',
    gap: 4,
  },
  timeDigitsRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
  },
  timeHeroDigits: {
    fontSize: 48,
    fontWeight: '700',
    letterSpacing: -1,
  },
  timeHeroPeriod: {
    fontSize: 18,
    fontWeight: '800',
  },
  timeCountdownText: {
    fontSize: 13,
    fontWeight: '600',
  },
  steppersRow: {
    flexDirection: 'row',
    gap: 8,
  },
  stepperPill: {
    minHeight: 36,
    paddingHorizontal: 13,
    borderRadius: themeTokens.radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperText: {
    fontSize: 13,
    fontWeight: '700',
  },
  pickerWrap: {
    alignItems: 'center',
    gap: 8,
  },
  iosDoneBtn: {
    minHeight: 36,
    paddingHorizontal: 16,
    borderRadius: themeTokens.radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iosDoneText: {
    fontSize: 13,
    fontWeight: '700',
  },
  section: {
    gap: 8,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  labelInput: {
    minHeight: 46,
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 15,
    fontWeight: '600',
  },
  horizontalPills: {
    flexDirection: 'row',
    gap: 8,
    paddingTop: 2,
  },
  wrapRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  presetChip: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: themeTokens.radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionPill: {
    minHeight: 38,
    paddingHorizontal: 15,
    borderRadius: themeTokens.radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  presetChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  dayCirclesRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 6,
    marginTop: 4,
  },
  dayCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayCircleText: {
    fontSize: 13,
    fontWeight: '800',
  },
  switchRow: {
    minHeight: 54,
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  switchLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  switchLabel: {
    fontSize: 14,
    fontWeight: '600',
  },
  saveBtn: {
    minHeight: 52,
    borderRadius: themeTokens.radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    marginTop: 4,
  },
  saveBtnText: {
    fontSize: 15,
    fontWeight: '800',
  },
  deleteBtn: {
    minHeight: 48,
    borderRadius: themeTokens.radius.pill,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  deleteBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
});
