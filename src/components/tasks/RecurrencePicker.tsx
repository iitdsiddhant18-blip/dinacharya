import DateTimePicker, {
  type DateTimePickerEvent,
} from '@react-native-community/datetimepicker';
import { format } from 'date-fns';
import { Calendar, Minus, Plus, Repeat, SlidersHorizontal, X } from 'lucide-react-native';
import React, { useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useAppTheme } from '@/hooks/use-app-theme';
import {
  buildRepeatRuleFromSpec,
  formatRecurrenceSummary,
  formatStoredRepeatRule,
  parseStoredRepeatRule,
  RECURRENCE_PRESETS,
  type MonthlyRuleKind,
  type RecurrenceFrequency,
  type RepeatMode,
  type WeekdayCode,
} from '@/services/recurrence-service';
import { themeTokens } from '@/theme/tokens';
import { buildDueTimestamp } from '@/utils/task-form';

interface RecurrencePickerProps {
  repeatRule: string | null;
  repeatEndAt: number | null;
  onChange: (repeatRule: string | null, repeatEndAt: number | null) => void;
}

const WEEKDAYS: { code: WeekdayCode; label: string }[] = [
  { code: 'MO', label: 'M' },
  { code: 'TU', label: 'T' },
  { code: 'WE', label: 'W' },
  { code: 'TH', label: 'T' },
  { code: 'FR', label: 'F' },
  { code: 'SA', label: 'S' },
  { code: 'SU', label: 'S' },
];

const FREQ_OPTIONS: { key: RecurrenceFrequency; label: string }[] = [
  { key: 'daily', label: 'Days' },
  { key: 'weekly', label: 'Weeks' },
  { key: 'monthly', label: 'Months' },
  { key: 'yearly', label: 'Years' },
];

const NTH_OPTIONS: { value: 1 | 2 | 3 | 4 | -1; label: string }[] = [
  { value: 1, label: '1st' },
  { value: 2, label: '2nd' },
  { value: 3, label: '3rd' },
  { value: 4, label: '4th' },
  { value: -1, label: 'Last' },
];

export function RecurrencePicker({
  repeatRule,
  repeatEndAt,
  onChange,
}: RecurrencePickerProps) {
  const theme = useAppTheme();
  const parsed = parseStoredRepeatRule(repeatRule);
  const currentMode: RepeatMode = parsed?.mode ?? 'due';

  const [showCustom, setShowCustom] = useState(false);
  const [showEndPicker, setShowEndPicker] = useState(false);
  const [customFreq, setCustomFreq] = useState<RecurrenceFrequency>('weekly');
  const [customInterval, setCustomInterval] = useState(1);
  const [customWeekdays, setCustomWeekdays] = useState<WeekdayCode[]>(['MO', 'WE', 'FR']);
  const [monthlyKind, setMonthlyKind] = useState<MonthlyRuleKind>('dayOfMonth');
  const [nthValue, setNthValue] = useState<1 | 2 | 3 | 4 | -1>(2);
  const [nthWeekday, setNthWeekday] = useState<WeekdayCode>('TU');

  const summaryText = formatRecurrenceSummary(repeatRule);

  const selectPreset = (rrule: string | null) => {
    setShowCustom(false);
    if (rrule === null) {
      onChange(null, null);
      return;
    }
    onChange(formatStoredRepeatRule(rrule, currentMode), repeatEndAt);
  };

  const handleModeSwitch = (mode: RepeatMode) => {
    if (!parsed) return;
    onChange(formatStoredRepeatRule(parsed.rrule, mode), repeatEndAt);
  };

  const applyCustomRule = (
    nextFreq: RecurrenceFrequency,
    nextInterval: number,
    nextWeekdays: WeekdayCode[],
    nextMonthlyKind: MonthlyRuleKind,
    nextNth: 1 | 2 | 3 | 4 | -1,
    nextNthDay: WeekdayCode
  ) => {
    const built = buildRepeatRuleFromSpec({
      freq: nextFreq,
      interval: nextInterval,
      mode: currentMode,
      weekdays: nextFreq === 'weekly' ? nextWeekdays : undefined,
      monthlyKind: nextFreq === 'monthly' ? nextMonthlyKind : undefined,
      nthWeekday:
        nextFreq === 'monthly' && nextMonthlyKind === 'nthWeekday'
          ? { nth: nextNth, weekday: nextNthDay }
          : undefined,
    });
    onChange(built, repeatEndAt);
  };

  const toggleWeekday = (code: WeekdayCode) => {
    const exists = customWeekdays.includes(code);
    const next = exists
      ? customWeekdays.filter((d) => d !== code)
      : [...customWeekdays, code];
    if (next.length === 0) return;
    setCustomWeekdays(next);
    applyCustomRule(customFreq, customInterval, next, monthlyKind, nthValue, nthWeekday);
  };

  const handleEndDateChange = (
    event: DateTimePickerEvent,
    selectedDate?: Date
  ) => {
    if (Platform.OS === 'android') {
      setShowEndPicker(false);
    }
    if (event.type !== 'set' || !selectedDate) return;
    const endOfDayMs = buildDueTimestamp(selectedDate, null, false);
    onChange(repeatRule, endOfDayMs);
  };

  return (
    <View style={styles.section}>
      <View style={styles.headerRow}>
        <View style={styles.labelGroup}>
          <Repeat color={theme.colors.inkSecondary} size={14} strokeWidth={2.2} />
          <Text style={[styles.fieldLabel, { color: theme.colors.inkSecondary }]}>
            Repeat
          </Text>
        </View>
        <Text
          numberOfLines={1}
          style={[styles.summaryText, { color: theme.colors.inkPrimary }]}
        >
          {summaryText}
        </Text>
      </View>

      <View style={styles.pillRow}>
        <Pressable
          accessibilityLabel="No repeat"
          accessibilityRole="radio"
          accessibilityState={{ selected: repeatRule === null }}
          onPress={() => selectPreset(null)}
          style={[
            styles.pill,
            {
              backgroundColor:
                repeatRule === null
                  ? theme.colors.olivePillDark
                  : theme.colors.sandPill,
            },
          ]}
        >
          <Text
            style={[
              styles.pillText,
              {
                color:
                  repeatRule === null
                    ? theme.colors.inkOnDark
                    : theme.colors.inkPrimary,
              },
            ]}
          >
            None
          </Text>
        </Pressable>

        {RECURRENCE_PRESETS.map((preset) => {
          const active = parsed?.rrule.toUpperCase() === preset.rrule.toUpperCase();
          return (
            <Pressable
              accessibilityLabel={`Repeat ${preset.label}`}
              accessibilityRole="radio"
              accessibilityState={{ selected: active }}
              key={preset.key}
              onPress={() => selectPreset(preset.rrule)}
              style={[
                styles.pill,
                {
                  backgroundColor: active
                    ? theme.colors.accent
                    : theme.colors.sandPill,
                },
              ]}
            >
              <Text
                style={[
                  styles.pillText,
                  {
                    color: active
                      ? theme.colors.inkOnAccent
                      : theme.colors.inkPrimary,
                  },
                ]}
              >
                {preset.label}
              </Text>
            </Pressable>
          );
        })}

        <TouchableOpacity
          accessibilityLabel="Custom recurrence builder"
          accessibilityRole="button"
          activeOpacity={0.82}
          onPress={() => {
            const nextOpen = !showCustom;
            setShowCustom(nextOpen);
            if (nextOpen && !repeatRule) {
              applyCustomRule(
                customFreq,
                customInterval,
                customWeekdays,
                monthlyKind,
                nthValue,
                nthWeekday
              );
            }
          }}
          style={[
            styles.pill,
            {
              backgroundColor: showCustom
                ? theme.colors.olivePillDark
                : theme.colors.sandPill,
            },
          ]}
        >
          <SlidersHorizontal
            color={
              showCustom
                ? theme.colors.inkOnDark
                : theme.colors.inkPrimary
            }
            size={13}
            strokeWidth={2.2}
          />
          <Text
            style={[
              styles.pillText,
              {
                color: showCustom
                  ? theme.colors.inkOnDark
                  : theme.colors.inkPrimary,
              },
            ]}
          >
            Custom
          </Text>
        </TouchableOpacity>
      </View>

      {showCustom ? (
        <View
          style={[
            styles.customBox,
            {
              backgroundColor: theme.colors.cardCream,
              borderColor: theme.colors.borderWarm,
            },
          ]}
        >
          <View style={styles.intervalRow}>
            <Text style={[styles.subLabel, { color: theme.colors.inkSecondary }]}>
              Every
            </Text>
            <TouchableOpacity
              accessibilityLabel="Decrease interval"
              accessibilityRole="button"
              activeOpacity={0.8}
              onPress={() => {
                const next = Math.max(1, customInterval - 1);
                setCustomInterval(next);
                applyCustomRule(
                  customFreq,
                  next,
                  customWeekdays,
                  monthlyKind,
                  nthValue,
                  nthWeekday
                );
              }}
              style={[styles.stepBtn, { backgroundColor: theme.colors.sandPill }]}
            >
              <Minus color={theme.colors.inkPrimary} size={15} strokeWidth={2.4} />
            </TouchableOpacity>
            <Text style={[styles.intervalVal, { color: theme.colors.inkPrimary }]}>
              {customInterval}
            </Text>
            <TouchableOpacity
              accessibilityLabel="Increase interval"
              accessibilityRole="button"
              activeOpacity={0.8}
              onPress={() => {
                const next = Math.min(365, customInterval + 1);
                setCustomInterval(next);
                applyCustomRule(
                  customFreq,
                  next,
                  customWeekdays,
                  monthlyKind,
                  nthValue,
                  nthWeekday
                );
              }}
              style={[styles.stepBtn, { backgroundColor: theme.colors.sandPill }]}
            >
              <Plus color={theme.colors.inkPrimary} size={15} strokeWidth={2.4} />
            </TouchableOpacity>
          </View>

          <View style={styles.pillRow}>
            {FREQ_OPTIONS.map((opt) => {
              const active = customFreq === opt.key;
              return (
                <Pressable
                  accessibilityLabel={`Frequency ${opt.label}`}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: active }}
                  key={opt.key}
                  onPress={() => {
                    setCustomFreq(opt.key);
                    applyCustomRule(
                      opt.key,
                      customInterval,
                      customWeekdays,
                      monthlyKind,
                      nthValue,
                      nthWeekday
                    );
                  }}
                  style={[
                    styles.smallPill,
                    {
                      backgroundColor: active
                        ? theme.colors.olivePillDark
                        : theme.colors.sandPill,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.pillText,
                      {
                        color: active
                          ? theme.colors.inkOnDark
                          : theme.colors.inkPrimary,
                      },
                    ]}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {customFreq === 'weekly' ? (
            <View style={styles.weekdayRow}>
              {WEEKDAYS.map((day) => {
                const active = customWeekdays.includes(day.code);
                return (
                  <TouchableOpacity
                    accessibilityLabel={`Toggle ${day.code}`}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: active }}
                    activeOpacity={0.8}
                    key={day.code}
                    onPress={() => toggleWeekday(day.code)}
                    style={[
                      styles.dayCircle,
                      {
                        backgroundColor: active
                          ? theme.colors.accent
                          : theme.colors.sandPill,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.pillText,
                        {
                          color: active
                            ? theme.colors.inkOnAccent
                            : theme.colors.inkPrimary,
                        },
                      ]}
                    >
                      {day.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          ) : null}

          {customFreq === 'monthly' ? (
            <View style={styles.monthlyBlock}>
              <View style={styles.pillRow}>
                {(
                  [
                    { key: 'dayOfMonth', label: 'Same day' },
                    { key: 'lastDay', label: 'Last day' },
                    { key: 'nthWeekday', label: 'Nth weekday' },
                  ] as const
                ).map((opt) => {
                  const active = monthlyKind === opt.key;
                  return (
                    <Pressable
                      accessibilityLabel={opt.label}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: active }}
                      key={opt.key}
                      onPress={() => {
                        setMonthlyKind(opt.key);
                        applyCustomRule(
                          customFreq,
                          customInterval,
                          customWeekdays,
                          opt.key,
                          nthValue,
                          nthWeekday
                        );
                      }}
                      style={[
                        styles.smallPill,
                        {
                          backgroundColor: active
                            ? theme.colors.olivePillDark
                            : theme.colors.sandPill,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.pillText,
                          {
                            color: active
                              ? theme.colors.inkOnDark
                              : theme.colors.inkPrimary,
                          },
                        ]}
                      >
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {monthlyKind === 'nthWeekday' ? (
                <View style={styles.monthlyBlock}>
                  <View style={styles.pillRow}>
                    {NTH_OPTIONS.map((opt) => {
                      const active = nthValue === opt.value;
                      return (
                        <Pressable
                          accessibilityLabel={opt.label}
                          accessibilityRole="radio"
                          accessibilityState={{ selected: active }}
                          key={opt.value}
                          onPress={() => {
                            setNthValue(opt.value);
                            applyCustomRule(
                              customFreq,
                              customInterval,
                              customWeekdays,
                              monthlyKind,
                              opt.value,
                              nthWeekday
                            );
                          }}
                          style={[
                            styles.smallPill,
                            {
                              backgroundColor: active
                                ? theme.colors.accent
                                : theme.colors.sandPill,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.pillText,
                              {
                                color: active
                                  ? theme.colors.inkOnAccent
                                  : theme.colors.inkPrimary,
                              },
                            ]}
                          >
                            {opt.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  <View style={styles.weekdayRow}>
                    {WEEKDAYS.map((day) => {
                      const active = nthWeekday === day.code;
                      return (
                        <TouchableOpacity
                          accessibilityLabel={`Nth ${day.code}`}
                          accessibilityRole="radio"
                          accessibilityState={{ selected: active }}
                          activeOpacity={0.8}
                          key={day.code}
                          onPress={() => {
                            setNthWeekday(day.code);
                            applyCustomRule(
                              customFreq,
                              customInterval,
                              customWeekdays,
                              monthlyKind,
                              nthValue,
                              day.code
                            );
                          }}
                          style={[
                            styles.dayCircle,
                            {
                              backgroundColor: active
                                ? theme.colors.olivePillDark
                                : theme.colors.sandPill,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.pillText,
                              {
                                color: active
                                  ? theme.colors.inkOnDark
                                  : theme.colors.inkPrimary,
                              },
                            ]}
                          >
                            {day.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              ) : null}
            </View>
          ) : null}
        </View>
      ) : null}

      {repeatRule ? (
        <View style={styles.optionsBlock}>
          <View style={styles.pillRow}>
            {(
              [
                { key: 'due', label: 'From due date' },
                { key: 'completion', label: 'After completion' },
              ] as const
            ).map((opt) => {
              const active = currentMode === opt.key;
              return (
                <Pressable
                  accessibilityLabel={`Repeat mode ${opt.label}`}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: active }}
                  key={opt.key}
                  onPress={() => handleModeSwitch(opt.key)}
                  style={[
                    styles.smallPill,
                    {
                      backgroundColor: active
                        ? theme.colors.olivePillDark
                        : theme.colors.sandPill,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.pillText,
                      {
                        color: active
                          ? theme.colors.inkOnDark
                          : theme.colors.inkPrimary,
                      },
                    ]}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.endDateRow}>
            <TouchableOpacity
              accessibilityLabel="Set repeat end date"
              accessibilityRole="button"
              activeOpacity={0.82}
              onPress={() => setShowEndPicker(true)}
              style={[styles.endDateBtn, { backgroundColor: theme.colors.sandPill }]}
            >
              <Calendar color={theme.colors.inkPrimary} size={14} strokeWidth={2} />
              <Text style={[styles.pillText, { color: theme.colors.inkPrimary }]}>
                {repeatEndAt
                  ? `Ends ${format(new Date(repeatEndAt), 'dd MMM yyyy')}`
                  : 'No end date (Add end date)'}
              </Text>
            </TouchableOpacity>

            {repeatEndAt ? (
              <TouchableOpacity
                accessibilityLabel="Clear repeat end date"
                accessibilityRole="button"
                activeOpacity={0.8}
                onPress={() => onChange(repeatRule, null)}
                style={[styles.clearEndBtn, { backgroundColor: theme.colors.sandPill }]}
              >
                <X color={theme.colors.inkPrimary} size={15} strokeWidth={2.2} />
              </TouchableOpacity>
            ) : null}
          </View>

          {showEndPicker ? (
            <DateTimePicker
              display={Platform.OS === 'ios' ? 'spinner' : 'default'}
              mode="date"
              onChange={handleEndDateChange}
              value={repeatEndAt ? new Date(repeatEndAt) : new Date()}
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: 10,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  labelGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  summaryText: {
    fontSize: 12,
    fontWeight: '700',
    flexShrink: 1,
    textAlign: 'right',
  },
  pillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  pill: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: themeTokens.radius.pill,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  smallPill: {
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: themeTokens.radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  pillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  customBox: {
    borderRadius: themeTokens.radius.tile,
    borderWidth: 1,
    padding: 14,
    gap: 12,
  },
  intervalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  subLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  stepBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  intervalVal: {
    fontSize: 16,
    fontWeight: '700',
    minWidth: 26,
    textAlign: 'center',
  },
  weekdayRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 6,
  },
  dayCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthlyBlock: {
    gap: 10,
  },
  optionsBlock: {
    gap: 8,
  },
  endDateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  endDateBtn: {
    flex: 1,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: themeTokens.radius.pill,
    paddingHorizontal: 14,
  },
  clearEndBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
