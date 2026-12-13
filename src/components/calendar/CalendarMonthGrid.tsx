import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useAppTheme } from '@/hooks/use-app-theme';
import type { CalendarDayCell } from '@/services/calendar-service';
import { themeTokens } from '@/theme/tokens';
import { formatMonthTitle } from '@/utils/habit-calendar-ui';

interface CalendarMonthGridProps {
  year: number;
  month1: number;
  cells: CalendarDayCell[];
  weekdayLabels: readonly string[];
  selectedDateKey: string;
  onSelectDate: (dateKey: string) => void;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onJumpToday: () => void;
}

export function CalendarMonthGrid({
  year,
  month1,
  cells,
  weekdayLabels,
  selectedDateKey,
  onSelectDate,
  onPrevMonth,
  onNextMonth,
  onJumpToday,
}: CalendarMonthGridProps) {
  const theme = useAppTheme();

  const rows: CalendarDayCell[][] = [];
  for (let i = 0; i < cells.length; i += 7) {
    rows.push(cells.slice(i, i + 7));
  }

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Previous month"
          activeOpacity={0.8}
          onPress={onPrevMonth}
          style={[styles.navBtn, { backgroundColor: theme.colors.sandPill }]}
        >
          <ChevronLeft color={theme.colors.inkPrimary} size={18} strokeWidth={2.2} />
        </TouchableOpacity>

        <View style={styles.titleCluster}>
          <Text style={[styles.monthTitle, { color: theme.colors.inkPrimary }]}>
            {formatMonthTitle(year, month1)}
          </Text>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Jump to today"
            activeOpacity={0.85}
            onPress={onJumpToday}
            style={[styles.todayPill, { backgroundColor: theme.colors.sandPill }]}
          >
            <Text style={[styles.todayPillText, { color: theme.colors.inkPrimary }]}>
              Today
            </Text>
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Next month"
          activeOpacity={0.8}
          onPress={onNextMonth}
          style={[styles.navBtn, { backgroundColor: theme.colors.sandPill }]}
        >
          <ChevronRight color={theme.colors.inkPrimary} size={18} strokeWidth={2.2} />
        </TouchableOpacity>
      </View>

      <View style={styles.weekdayRow}>
        {weekdayLabels.map((label) => (
          <View key={label} style={styles.weekdayCell}>
            <Text style={[styles.weekdayText, { color: theme.colors.inkSecondary }]}>
              {label}
            </Text>
          </View>
        ))}
      </View>

      <View style={styles.gridRows}>
        {rows.map((week, rowIdx) => (
          <View key={`week-${rowIdx}`} style={styles.weekRow}>
            {week.map((cell) => {
              const selected = cell.dateKey === selectedDateKey;
              const todayRing = !selected && cell.isToday;

              return (
                <TouchableOpacity
                  key={cell.dateKey}
                  accessibilityRole="button"
                  accessibilityLabel={`${cell.dateKey}, ${cell.openTaskCount} open tasks`}
                  accessibilityState={{ selected }}
                  activeOpacity={0.8}
                  onPress={() => onSelectDate(cell.dateKey)}
                  style={[
                    styles.dayCell,
                    selected
                      ? { backgroundColor: theme.colors.accent }
                      : todayRing
                        ? {
                            borderWidth: 1.5,
                            borderColor: theme.colors.accent,
                          }
                        : null,
                    !cell.inCurrentMonth && !selected ? styles.mutedCell : null,
                  ]}
                >
                  <Text
                    style={[
                      styles.dayNumber,
                      {
                        color: selected
                          ? theme.colors.inkOnAccent
                          : cell.inCurrentMonth
                            ? theme.colors.inkPrimary
                            : theme.colors.inkSecondary,
                      },
                      selected || cell.isToday ? styles.dayNumberBold : null,
                    ]}
                  >
                    {cell.dayOfMonth}
                  </Text>

                  <View style={styles.dotRow}>
                    {cell.dots.map((dot, dotIdx) => {
                      const dotColor =
                        dot.kind === 'overdue'
                          ? theme.colors.danger
                          : dot.kind === 'high'
                            ? selected
                              ? theme.colors.inkOnAccent
                              : theme.colors.accent
                            : dot.kind === 'habit'
                              ? theme.colors.cardMint
                              : selected
                                ? theme.colors.inkOnAccent
                                : theme.colors.olivePillDark;

                      return (
                        <View
                          key={`${cell.dateKey}-dot-${dotIdx}`}
                          style={[styles.dot, { backgroundColor: dotColor }]}
                        />
                      );
                    })}
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 10,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  navBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleCluster: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  monthTitle: {
    fontFamily: themeTokens.fonts.display,
    fontSize: 18,
    fontWeight: '700',
  },
  todayPill: {
    minHeight: 32,
    paddingHorizontal: 12,
    borderRadius: themeTokens.radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  todayPillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  weekdayRow: {
    flexDirection: 'row',
    marginTop: 2,
  },
  weekdayCell: {
    flex: 1,
    alignItems: 'center',
  },
  weekdayText: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  gridRows: {
    gap: 4,
  },
  weekRow: {
    flexDirection: 'row',
    gap: 2,
  },
  dayCell: {
    flex: 1,
    minHeight: 46,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4,
    gap: 3,
  },
  mutedCell: {
    opacity: 0.45,
  },
  dayNumber: {
    fontSize: 14,
    fontWeight: '600',
  },
  dayNumberBold: {
    fontWeight: '700',
  },
  dotRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 6,
    gap: 3,
  },
  dot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
});
