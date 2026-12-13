import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Rect } from 'react-native-svg';
import { useAppTheme } from '@/hooks/use-app-theme';
import type { WeekStartDay } from '@/repositories/settings-repo';
import {
  DEFAULT_HEATMAP_WEEKS,
  type HeatmapCell,
} from '@/services/habit-service';
import { getHeatmapCellFill } from '@/utils/habit-calendar-ui';

interface HabitHeatmapSvgProps {
  cells: HeatmapCell[];
  weeks?: number;
  habitColor: string;
  weekStartDay: WeekStartDay;
  compact?: boolean;
}

export function HabitHeatmapSvg({
  cells,
  weeks = DEFAULT_HEATMAP_WEEKS,
  habitColor,
  weekStartDay,
  compact = false,
}: HabitHeatmapSvgProps) {
  const theme = useAppTheme();

  const cellSize = compact ? 10 : 17;
  const gap = compact ? 3 : 5;
  const step = cellSize + gap;
  const svgWidth = weeks * step - gap;
  const svgHeight = 7 * step - gap;

  const rowLabels =
    weekStartDay === 'sunday'
      ? ['Sun', '', 'Tue', '', 'Thu', '', 'Sat']
      : ['Mon', '', 'Wed', '', 'Fri', '', ''];

  const safeColor = /^#[0-9A-Fa-f]{6}$/.test(habitColor)
    ? habitColor
    : theme.colors.accent;

  return (
    <View style={styles.container}>
      <View style={styles.gridRow}>
        {!compact ? (
          <View style={[styles.dayLabelsCol, { height: svgHeight }]}>
            {rowLabels.map((label, idx) => (
              <View
                key={`row-label-${idx}`}
                style={[styles.dayLabelSlot, { height: cellSize, marginBottom: idx < 6 ? gap : 0 }]}
              >
                {label ? (
                  <Text style={[styles.dayLabelText, { color: theme.colors.inkSecondary }]}>
                    {label}
                  </Text>
                ) : null}
              </View>
            ))}
          </View>
        ) : null}

        <Svg
          accessibilityLabel={`${weeks}-week habit activity heatmap`}
          height={svgHeight}
          width={svgWidth}
        >
          {cells.map((cell) => {
            const x = cell.weekIndex * step;
            const y = cell.dayRow * step;
            const fill = getHeatmapCellFill(cell.status, safeColor, theme.colors);
            return (
              <Rect
                key={cell.dateKey}
                fill={fill}
                height={cellSize}
                rx={compact ? 2.5 : 3.5}
                ry={compact ? 2.5 : 3.5}
                width={cellSize}
                x={x}
                y={y}
              />
            );
          })}
        </Svg>
      </View>

      <View style={styles.legendRow}>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: safeColor }]} />
          <Text style={[styles.legendText, { color: theme.colors.inkSecondary }]}>
            Done
          </Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: '#5A7D8C' }]} />
          <Text style={[styles.legendText, { color: theme.colors.inkSecondary }]}>
            Freeze
          </Text>
        </View>
        <View style={styles.legendItem}>
          <View
            style={[styles.legendDot, { backgroundColor: theme.colors.sandPill }]}
          />
          <Text style={[styles.legendText, { color: theme.colors.inkSecondary }]}>
            Missed
          </Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 8,
  },
  gridRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dayLabelsCol: {
    justifyContent: 'flex-start',
  },
  dayLabelSlot: {
    justifyContent: 'center',
  },
  dayLabelText: {
    fontSize: 10,
    fontWeight: '600',
    lineHeight: 12,
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  legendDot: {
    width: 9,
    height: 9,
    borderRadius: 3,
  },
  legendText: {
    fontSize: 11,
    fontWeight: '600',
  },
});
