import { Bell, BellOff } from 'lucide-react-native';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useAppTheme } from '@/hooks/use-app-theme';
import { useThemeStore } from '@/stores/theme-store';
import { themeTokens } from '@/theme/tokens';
import {
  formatReminderOffsetLabel,
  REMINDER_OFFSET_OPTIONS,
} from '@/utils/reminder-helpers';

interface ReminderPickerProps {
  dueAt: number | null;
  hasTime: boolean;
  reminderOffsetMin: number | null;
  onChange: (offsetMin: number | null) => void;
}

export function ReminderPicker({
  dueAt,
  hasTime,
  reminderOffsetMin,
  onChange,
}: ReminderPickerProps) {
  const theme = useAppTheme();
  const defaultOffset = useThemeStore(
    (s) => s.preferences.defaultReminderOffsetMin
  );

  const disabled = dueAt === null;
  const summaryLabel = disabled
    ? 'Set a due date first'
    : formatReminderOffsetLabel(reminderOffsetMin, false);

  return (
    <View style={styles.section}>
      <View style={styles.headerRow}>
        <View style={styles.labelGroup}>
          {reminderOffsetMin !== null && !disabled ? (
            <Bell color={theme.colors.accent} size={14} strokeWidth={2.2} />
          ) : (
            <BellOff color={theme.colors.inkSecondary} size={14} strokeWidth={2.2} />
          )}
          <Text style={[styles.fieldLabel, { color: theme.colors.inkSecondary }]}>
            Reminder
          </Text>
        </View>
        <Text style={[styles.summaryText, { color: theme.colors.inkPrimary }]}>
          {summaryLabel}
        </Text>
      </View>

      {disabled ? (
        <Text style={[styles.hintText, { color: theme.colors.inkSecondary }]}>
          Pick a schedule date above to enable a local reminder.
        </Text>
      ) : (
        <>
          <View style={styles.pillRow}>
            {REMINDER_OFFSET_OPTIONS.map((opt) => {
              const active = reminderOffsetMin === opt.value;
              const isOff = opt.value === null;
              const bg = active
                ? isOff
                  ? theme.colors.olivePillDark
                  : theme.colors.accent
                : theme.colors.sandPill;
              const ink = active
                ? isOff
                  ? theme.colors.inkOnDark
                  : theme.colors.inkOnAccent
                : theme.colors.inkPrimary;

              return (
                <Pressable
                  key={String(opt.value)}
                  accessibilityRole="radio"
                  accessibilityLabel={`Reminder ${opt.label}`}
                  accessibilityState={{ selected: active }}
                  onPress={() => onChange(opt.value)}
                  style={[styles.pill, { backgroundColor: bg }]}
                >
                  <Text style={[styles.pillText, { color: ink }]}>
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={[styles.hintText, { color: theme.colors.inkSecondary }]}>
            {hasTime
              ? `Default lead time in Settings: ${formatReminderOffsetLabel(defaultOffset, false)}.`
              : 'All-day tasks remind relative to 9:00 AM local time.'}
          </Text>
        </>
      )}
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
  },
  pillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  pill: {
    minHeight: 40,
    borderRadius: themeTokens.radius.pill,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  hintText: {
    fontSize: 12,
    lineHeight: 17,
  },
});
