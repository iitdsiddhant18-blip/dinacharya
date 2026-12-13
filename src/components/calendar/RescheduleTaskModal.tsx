import DateTimePicker, {
  type DateTimePickerEvent,
} from '@react-native-community/datetimepicker';
import { addDays, format } from 'date-fns';
import { Calendar, Clock3, X } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import type { TaskRecord } from '@/db/types';
import { useAppTheme } from '@/hooks/use-app-theme';
import { computeRescheduledDueAt } from '@/services/calendar-service';
import { toLocalDateKey } from '@/services/habit-service';
import { themeTokens } from '@/theme/tokens';

const QUICK_HOURS = [
  { hour: 9, label: '9:00 AM' },
  { hour: 11, label: '11:00 AM' },
  { hour: 14, label: '2:00 PM' },
  { hour: 17, label: '5:00 PM' },
  { hour: 20, label: '8:00 PM' },
] as const;

type SlotSelection = 'allDay' | 'keep' | number;

interface RescheduleTaskModalProps {
  task: TaskRecord | null;
  referenceMs: number;
  onClose: () => void;
  onReschedule: (
    task: TaskRecord,
    payload: { dueAt: number; hasTime: boolean }
  ) => void;
}

export function RescheduleTaskModal({
  task,
  referenceMs,
  onClose,
  onReschedule,
}: RescheduleTaskModalProps) {
  const theme = useAppTheme();

  const [targetDateKey, setTargetDateKey] = useState(() => toLocalDateKey(referenceMs));
  const [slot, setSlot] = useState<SlotSelection>('allDay');
  const [showDatePicker, setShowDatePicker] = useState(false);

  useEffect(() => {
    if (!task) return;
    setTargetDateKey(
      task.dueAt !== null ? toLocalDateKey(task.dueAt) : toLocalDateKey(referenceMs)
    );
    setSlot(task.hasTime && task.dueAt !== null ? 'keep' : 'allDay');
    setShowDatePicker(false);
  }, [task, referenceMs]);

  if (!task) {
    return null;
  }

  const refDate = new Date(referenceMs);
  const quickDates = [
    { label: 'Today', key: toLocalDateKey(refDate) },
    { label: 'Tomorrow', key: toLocalDateKey(addDays(refDate, 1)) },
    { label: '+3 Days', key: toLocalDateKey(addDays(refDate, 3)) },
    { label: 'Next Week', key: toLocalDateKey(addDays(refDate, 7)) },
  ];

  const handleDateChange = (event: DateTimePickerEvent, selectedDate?: Date) => {
    if (Platform.OS === 'android') {
      setShowDatePicker(false);
    }
    if (event.type === 'dismissed' || !selectedDate) {
      return;
    }
    setTargetDateKey(toLocalDateKey(selectedDate));
  };

  const preview = computeRescheduledDueAt({
    targetDateKey,
    currentDueAt: task.dueAt,
    hasTime: slot === 'allDay' ? false : task.hasTime,
    overrideHour: typeof slot === 'number' ? slot : undefined,
    overrideMinute: typeof slot === 'number' ? 0 : undefined,
  });

  const previewText = preview.hasTime
    ? format(new Date(preview.dueAt), 'EEE, d MMM · h:mm a')
    : `${format(new Date(preview.dueAt), 'EEE, d MMM')} · All day`;

  const pickerDateValue = new Date(preview.dueAt);

  return (
    <Modal animationType="fade" onRequestClose={onClose} transparent visible>
      <View style={styles.backdrop}>
        <Pressable onPress={onClose} style={styles.dismiss} />
        <View style={[styles.sheet, { backgroundColor: theme.colors.canvasPrimary }]}>
          <View style={styles.header}>
            <View style={styles.headerTextWrap}>
              <Text style={[styles.eyebrow, { color: theme.colors.inkSecondary }]}>
                Reschedule task
              </Text>
              <Text
                numberOfLines={1}
                style={[styles.title, { color: theme.colors.inkPrimary }]}
              >
                {task.title}
              </Text>
            </View>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Close reschedule dialog"
              activeOpacity={0.8}
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: theme.colors.sandPill }]}
            >
              <X color={theme.colors.inkPrimary} size={18} strokeWidth={2.2} />
            </TouchableOpacity>
          </View>

          <ScrollView
            contentContainerStyle={styles.body}
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.section}>
              <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>
                Move to date
              </Text>
              <View style={styles.chipsWrap}>
                {quickDates.map((d) => {
                  const active = targetDateKey === d.key;
                  return (
                    <TouchableOpacity
                      key={d.label}
                      accessibilityRole="radio"
                      accessibilityLabel={`Reschedule to ${d.label}`}
                      accessibilityState={{ selected: active }}
                      activeOpacity={0.85}
                      onPress={() => setTargetDateKey(d.key)}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: active
                            ? theme.colors.accent
                            : theme.colors.sandPill,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          {
                            color: active
                              ? theme.colors.inkOnAccent
                              : theme.colors.inkPrimary,
                          },
                        ]}
                      >
                        {d.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}

                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Pick custom date"
                  activeOpacity={0.85}
                  onPress={() => setShowDatePicker(true)}
                  style={[styles.chip, { backgroundColor: theme.colors.cardCream }]}
                >
                  <Calendar color={theme.colors.inkPrimary} size={14} strokeWidth={2} />
                  <Text style={[styles.chipText, { color: theme.colors.inkPrimary }]}>
                    Pick Date
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            {showDatePicker ? (
              <DateTimePicker
                display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                mode="date"
                onChange={handleDateChange}
                value={pickerDateValue}
              />
            ) : null}

            <View style={styles.section}>
              <Text style={[styles.label, { color: theme.colors.inkSecondary }]}>
                Time slot
              </Text>
              <View style={styles.chipsWrap}>
                <TouchableOpacity
                  accessibilityRole="radio"
                  accessibilityLabel="All day"
                  accessibilityState={{ selected: slot === 'allDay' }}
                  activeOpacity={0.85}
                  onPress={() => setSlot('allDay')}
                  style={[
                    styles.chip,
                    {
                      backgroundColor:
                        slot === 'allDay'
                          ? theme.colors.accent
                          : theme.colors.sandPill,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      {
                        color:
                          slot === 'allDay'
                            ? theme.colors.inkOnAccent
                            : theme.colors.inkPrimary,
                      },
                    ]}
                  >
                    All day
                  </Text>
                </TouchableOpacity>

                {task.hasTime && task.dueAt !== null ? (
                  <TouchableOpacity
                    accessibilityRole="radio"
                    accessibilityLabel="Keep existing time"
                    accessibilityState={{ selected: slot === 'keep' }}
                    activeOpacity={0.85}
                    onPress={() => setSlot('keep')}
                    style={[
                      styles.chip,
                      {
                        backgroundColor:
                          slot === 'keep'
                            ? theme.colors.accent
                            : theme.colors.sandPill,
                      },
                    ]}
                  >
                    <Clock3
                      color={
                        slot === 'keep'
                          ? theme.colors.inkOnAccent
                          : theme.colors.inkPrimary
                      }
                      size={13}
                      strokeWidth={2}
                    />
                    <Text
                      style={[
                        styles.chipText,
                        {
                          color:
                            slot === 'keep'
                              ? theme.colors.inkOnAccent
                              : theme.colors.inkPrimary,
                        },
                      ]}
                    >
                      Keep {format(new Date(task.dueAt), 'h:mm a')}
                    </Text>
                  </TouchableOpacity>
                ) : null}

                {QUICK_HOURS.map((q) => {
                  const selected = slot === q.hour;
                  return (
                    <TouchableOpacity
                      key={q.hour}
                      accessibilityRole="radio"
                      accessibilityLabel={`Set time to ${q.label}`}
                      accessibilityState={{ selected }}
                      activeOpacity={0.85}
                      onPress={() => setSlot(q.hour)}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: selected
                            ? theme.colors.accent
                            : theme.colors.sandPill,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          {
                            color: selected
                              ? theme.colors.inkOnAccent
                              : theme.colors.inkPrimary,
                          },
                        ]}
                      >
                        {q.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            <View
              style={[
                styles.previewBar,
                {
                  backgroundColor: theme.colors.cardCream,
                  borderColor: theme.colors.borderWarm,
                },
              ]}
            >
              <Text style={[styles.previewLabel, { color: theme.colors.inkSecondary }]}>
                New schedule
              </Text>
              <Text style={[styles.previewValue, { color: theme.colors.inkPrimary }]}>
                {previewText}
              </Text>
            </View>

            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Confirm reschedule"
              activeOpacity={0.85}
              onPress={() => {
                onReschedule(task, preview);
                onClose();
              }}
              style={[styles.confirmBtn, { backgroundColor: theme.colors.accent }]}
            >
              <Text style={[styles.confirmText, { color: theme.colors.inkOnAccent }]}>
                Reschedule Task
              </Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </View>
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
    maxHeight: '84%',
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
    gap: 12,
  },
  headerTextWrap: {
    flex: 1,
    gap: 2,
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  title: {
    fontFamily: themeTokens.fonts.display,
    fontSize: 20,
    fontWeight: '700',
  },
  closeBtn: {
    width: themeTokens.touchTargetMin,
    height: themeTokens.touchTargetMin,
    borderRadius: themeTokens.radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    gap: 16,
    paddingBottom: 6,
  },
  section: {
    gap: 8,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    borderRadius: themeTokens.radius.pill,
  },
  chipText: {
    fontSize: 13,
    fontWeight: '700',
  },
  previewBar: {
    borderRadius: themeTokens.radius.tile,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  previewLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  previewValue: {
    fontSize: 14,
    fontWeight: '700',
  },
  confirmBtn: {
    minHeight: 54,
    borderRadius: themeTokens.radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmText: {
    fontSize: 16,
    fontWeight: '700',
  },
});
