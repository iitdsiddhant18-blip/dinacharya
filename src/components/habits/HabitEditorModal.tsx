import { Check, X } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { HabitIcon } from '@/components/ui/HabitIcon';
import { useAppTheme } from '@/hooks/use-app-theme';
import {
  HABIT_COLOR_SWATCHES,
  HABIT_ICON_NAMES,
  MAX_HABIT_NAME_LENGTH,
  type HabitScheduleKind,
  type HabitScheduleSpec,
} from '@/services/habit-service';
import type { WeekdayCode } from '@/services/recurrence-service';
import { themeTokens } from '@/theme/tokens';

const WEEKDAY_CHOICES: { code: WeekdayCode; short: string; label: string }[] = [
  { code: 'MO', short: 'M', label: 'Monday' },
  { code: 'TU', short: 'T', label: 'Tuesday' },
  { code: 'WE', short: 'W', label: 'Wednesday' },
  { code: 'TH', short: 'T', label: 'Thursday' },
  { code: 'FR', short: 'F', label: 'Friday' },
  { code: 'SA', short: 'S', label: 'Saturday' },
  { code: 'SU', short: 'S', label: 'Sunday' },
];

export interface HabitEditorSaveValues {
  name: string;
  color: string;
  icon: string;
  schedule: HabitScheduleSpec;
}

interface HabitEditorModalProps {
  visible: boolean;
  editingHabit?: {
    id: string;
    name: string;
    color: string;
    icon: string;
    schedule: HabitScheduleSpec;
  } | null;
  onClose: () => void;
  onSave: (values: HabitEditorSaveValues) => void;
}

export function HabitEditorModal({
  visible,
  editingHabit = null,
  onClose,
  onSave,
}: HabitEditorModalProps) {
  const theme = useAppTheme();

  const [name, setName] = useState(editingHabit?.name ?? '');
  const [color, setColor] = useState<string>(
    editingHabit?.color ?? HABIT_COLOR_SWATCHES[0]
  );
  const [icon, setIcon] = useState<string>(editingHabit?.icon ?? 'flame');
  const [scheduleKind, setScheduleKind] = useState<HabitScheduleKind>(
    editingHabit?.schedule.kind ?? 'daily'
  );
  const [weekdays, setWeekdays] = useState<WeekdayCode[]>(
    editingHabit?.schedule.weekdays ? [...editingHabit.schedule.weekdays] : ['MO', 'WE', 'FR']
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setName(editingHabit?.name ?? '');
    setColor(editingHabit?.color ?? HABIT_COLOR_SWATCHES[0]);
    setIcon(editingHabit?.icon ?? 'flame');
    setScheduleKind(editingHabit?.schedule.kind ?? 'daily');
    setWeekdays(
      editingHabit?.schedule.weekdays && editingHabit.schedule.weekdays.length > 0
        ? [...editingHabit.schedule.weekdays]
        : ['MO', 'WE', 'FR']
    );
    setError(null);
  }, [visible, editingHabit]);

  const toggleWeekday = (code: WeekdayCode) => {
    setWeekdays((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  const handleSave = () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Habit name is required');
      return;
    }
    if (trimmed.length > MAX_HABIT_NAME_LENGTH) {
      setError(`Habit name cannot exceed ${MAX_HABIT_NAME_LENGTH} characters`);
      return;
    }

    if (scheduleKind === 'custom' && weekdays.length === 0) {
      setError('Select at least one weekday for custom schedule');
      return;
    }

    const schedule: HabitScheduleSpec =
      scheduleKind === 'custom'
        ? {
            kind: 'custom',
            weekdays: WEEKDAY_CHOICES.map((w) => w.code).filter((c) =>
              weekdays.includes(c)
            ),
          }
        : { kind: scheduleKind };

    setError(null);
    onSave({
      name: trimmed,
      color,
      icon,
      schedule,
    });
  };

  return (
    <Modal animationType="fade" onRequestClose={onClose} transparent visible={visible}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.backdrop}
      >
        <Pressable onPress={onClose} style={styles.dismiss} />
        <View style={[styles.sheet, { backgroundColor: theme.colors.canvasPrimary }]}>
          <View style={styles.header}>
            <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>
              {editingHabit ? 'Edit Habit' : 'New Habit'}
            </Text>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Close habit editor"
              activeOpacity={0.8}
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: theme.colors.sandPill }]}
            >
              <X color={theme.colors.inkPrimary} size={18} strokeWidth={2.2} />
            </TouchableOpacity>
          </View>

          <ScrollView
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.field}>
              <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>
                Habit name
              </Text>
              <TextInput
                accessibilityLabel="Habit name"
                maxLength={MAX_HABIT_NAME_LENGTH}
                onChangeText={setName}
                placeholder="e.g. Morning meditation, Read 20 pages"
                placeholderTextColor={theme.colors.inkSecondary}
                style={[
                  styles.input,
                  {
                    backgroundColor: theme.colors.cardCream,
                    borderColor: theme.colors.borderWarm,
                    color: theme.colors.inkPrimary,
                  },
                ]}
                value={name}
              />
              {error ? (
                <Text style={[styles.errorText, { color: theme.colors.danger }]}>
                  {error}
                </Text>
              ) : null}
            </View>

            <View style={styles.field}>
              <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>
                Schedule
              </Text>
              <View style={styles.scheduleKindRow}>
                {(
                  [
                    { key: 'daily', label: 'Every day' },
                    { key: 'weekdays', label: 'Weekdays' },
                    { key: 'custom', label: 'Custom' },
                  ] as const
                ).map((opt) => {
                  const selected = scheduleKind === opt.key;
                  return (
                    <TouchableOpacity
                      key={opt.key}
                      accessibilityRole="radio"
                      accessibilityLabel={opt.label}
                      accessibilityState={{ selected }}
                      activeOpacity={0.85}
                      onPress={() => setScheduleKind(opt.key)}
                      style={[
                        styles.kindPill,
                        {
                          backgroundColor: selected
                            ? theme.colors.accent
                            : theme.colors.sandPill,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.kindText,
                          {
                            color: selected
                              ? theme.colors.inkOnAccent
                              : theme.colors.inkPrimary,
                          },
                        ]}
                      >
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {scheduleKind === 'custom' ? (
                <View style={styles.weekdayRow}>
                  {WEEKDAY_CHOICES.map((day) => {
                    const active = weekdays.includes(day.code);
                    return (
                      <TouchableOpacity
                        key={day.code}
                        accessibilityRole="checkbox"
                        accessibilityLabel={day.label}
                        accessibilityState={{ checked: active }}
                        activeOpacity={0.85}
                        onPress={() => toggleWeekday(day.code)}
                        style={[
                          styles.weekdayCircle,
                          {
                            backgroundColor: active
                              ? color
                              : theme.colors.sandPill,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.weekdayText,
                            {
                              color: active
                                ? theme.colors.inkPrimary
                                : theme.colors.inkSecondary,
                            },
                          ]}
                        >
                          {day.short}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              ) : null}
            </View>

            <View style={styles.field}>
              <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>
                Color
              </Text>
              <View style={styles.swatchRow}>
                {HABIT_COLOR_SWATCHES.map((swatch) => {
                  const selected = swatch === color;
                  return (
                    <TouchableOpacity
                      key={swatch}
                      accessibilityRole="radio"
                      accessibilityLabel={`Color ${swatch}`}
                      accessibilityState={{ selected }}
                      activeOpacity={0.85}
                      onPress={() => setColor(swatch)}
                      style={[
                        styles.swatch,
                        { backgroundColor: swatch },
                        selected
                          ? { borderWidth: 3, borderColor: theme.colors.inkPrimary }
                          : null,
                      ]}
                    >
                      {selected ? (
                        <Check
                          color={theme.colors.inkOnAccent}
                          size={16}
                          strokeWidth={2.8}
                        />
                      ) : null}
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            <View style={styles.field}>
              <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>
                Icon
              </Text>
              <View style={styles.iconGrid}>
                {HABIT_ICON_NAMES.map((iconName) => {
                  const selected = iconName === icon;
                  return (
                    <TouchableOpacity
                      key={iconName}
                      accessibilityRole="radio"
                      accessibilityLabel={`Icon ${iconName}`}
                      accessibilityState={{ selected }}
                      activeOpacity={0.85}
                      onPress={() => setIcon(iconName)}
                      style={[
                        styles.iconOption,
                        {
                          backgroundColor: selected ? color : theme.colors.sandPill,
                        },
                      ]}
                    >
                      <HabitIcon
                        color={
                          selected
                            ? theme.colors.inkOnAccent
                            : theme.colors.inkPrimary
                        }
                        name={iconName}
                        size={18}
                      />
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={editingHabit ? 'Save habit changes' : 'Create habit'}
              activeOpacity={0.85}
              onPress={handleSave}
              style={[styles.saveBtn, { backgroundColor: theme.colors.accent }]}
            >
              <Text style={[styles.saveBtnText, { color: theme.colors.inkOnAccent }]}>
                {editingHabit ? 'Save Habit' : 'Create Habit'}
              </Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(18, 21, 16, 0.58)',
    justifyContent: 'flex-end',
  },
  dismiss: {
    flex: 1,
  },
  sheet: {
    maxHeight: '86%',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 28,
    gap: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    fontFamily: themeTokens.fonts.display,
    fontSize: 22,
    fontWeight: '700',
  },
  closeBtn: {
    width: themeTokens.touchTargetMin,
    height: themeTokens.touchTargetMin,
    borderRadius: themeTokens.radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    gap: 16,
    paddingBottom: 8,
  },
  field: {
    gap: 8,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  input: {
    minHeight: 50,
    borderWidth: 1,
    borderRadius: themeTokens.radius.tile,
    paddingHorizontal: 14,
    fontSize: 16,
    fontWeight: '600',
  },
  errorText: {
    fontSize: 12,
    fontWeight: '600',
  },
  scheduleKindRow: {
    flexDirection: 'row',
    gap: 8,
  },
  kindPill: {
    flex: 1,
    minHeight: 44,
    borderRadius: themeTokens.radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  kindText: {
    fontSize: 13,
    fontWeight: '700',
  },
  weekdayRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  weekdayCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekdayText: {
    fontSize: 13,
    fontWeight: '700',
  },
  swatchRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  swatch: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  iconOption: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtn: {
    minHeight: 54,
    borderRadius: themeTokens.radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  saveBtnText: {
    fontSize: 16,
    fontWeight: '700',
  },
});
