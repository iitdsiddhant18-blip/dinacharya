import React, { useState } from 'react';
import { StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Line, Rect, Text as SvgText } from 'react-native-svg';
import { useAppTheme } from '@/hooks/use-app-theme';
import { computeBarChartMetrics } from '@/utils/focus-analytics-ui';

export interface BarChartDatum {
  label: string;
  value: number;
}

interface BarChartSvgProps {
  title: string;
  subtitle?: string;
  data: readonly BarChartDatum[];
  barColor: string;
  unitLabel?: string;
  chartHeight?: number;
}

const TOP_PADDING = 18;
const BOTTOM_PADDING = 24;
const LEFT_AXIS_WIDTH = 30;
const RIGHT_PADDING = 8;

export function BarChartSvg({
  title,
  subtitle,
  data,
  barColor,
  unitLabel = '',
  chartHeight = 136,
}: BarChartSvgProps) {
  const theme = useAppTheme();
  const [containerWidth, setContainerWidth] = useState(300);

  const handleLayout = (event: LayoutChangeEvent) => {
    const nextWidth = Math.floor(event.nativeEvent.layout.width);
    if (nextWidth > 80 && Math.abs(nextWidth - containerWidth) > 2) {
      setContainerWidth(nextWidth);
    }
  };

  const values = data.map((d) => d.value);
  const { maxValue, bars } = computeBarChartMetrics(values, chartHeight);

  const svgWidth = Math.max(200, containerWidth);
  const plotWidth = Math.max(80, svgWidth - LEFT_AXIS_WIDTH - RIGHT_PADDING);
  const svgHeight = TOP_PADDING + chartHeight + BOTTOM_PADDING;
  const baselineY = TOP_PADDING + chartHeight;
  const midY = TOP_PADDING + chartHeight / 2;

  const count = Math.max(1, data.length);
  const slotWidth = plotWidth / count;
  const barWidth = Math.max(4, Math.min(24, slotWidth * 0.56));
  const showValueLabels = data.length <= 7;

  const yTicks =
    maxValue > 0
      ? [
          { y: TOP_PADDING + 4, label: `${maxValue}${unitLabel}` },
          {
            y: midY + 4,
            label:
              maxValue >= 2
                ? `${Math.round(maxValue / 2)}${unitLabel}`
                : '',
          },
          { y: baselineY, label: `0${unitLabel}` },
        ]
      : [{ y: baselineY, label: `0${unitLabel}` }];

  const shouldRenderXLabel = (index: number): boolean => {
    if (data.length <= 7) return true;
    if (index === 0 || index === data.length - 1) return true;
    return index % 6 === 0 && index < data.length - 3;
  };

  return (
    <View onLayout={handleLayout} style={styles.container}>
      <View style={styles.headerRow}>
        <Text style={[styles.title, { color: theme.colors.inkPrimary }]}>
          {title}
        </Text>
        {subtitle ? (
          <Text
            style={[styles.subtitle, { color: theme.colors.inkSecondary }]}
          >
            {subtitle}
          </Text>
        ) : null}
      </View>

      <Svg
        accessibilityLabel={`${title} bar chart`}
        height={svgHeight}
        width={svgWidth}
      >
        <Line
          stroke={theme.colors.borderWarm}
          strokeDasharray="3,3"
          strokeWidth={1}
          x1={LEFT_AXIS_WIDTH}
          x2={svgWidth - RIGHT_PADDING}
          y1={TOP_PADDING}
          y2={TOP_PADDING}
        />
        <Line
          stroke={theme.colors.borderWarm}
          strokeDasharray="3,3"
          strokeWidth={1}
          x1={LEFT_AXIS_WIDTH}
          x2={svgWidth - RIGHT_PADDING}
          y1={midY}
          y2={midY}
        />
        <Line
          stroke={theme.colors.borderWarm}
          strokeWidth={1.2}
          x1={LEFT_AXIS_WIDTH}
          x2={svgWidth - RIGHT_PADDING}
          y1={baselineY}
          y2={baselineY}
        />

        {yTicks.map((tick, idx) =>
          tick.label ? (
            <SvgText
              key={`y-tick-${idx}`}
              fill={theme.colors.inkSecondary}
              fontSize={10}
              fontWeight="600"
              textAnchor="end"
              x={LEFT_AXIS_WIDTH - 6}
              y={tick.y}
            >
              {tick.label}
            </SvgText>
          ) : null
        )}

        {bars.map((bar, index) => {
          const item = data[index];
          const centerX = LEFT_AXIS_WIDTH + index * slotWidth + slotWidth / 2;
          const x = centerX - barWidth / 2;
          const y = baselineY - bar.height;

          return (
            <React.Fragment key={`${item?.label ?? index}-${index}`}>
              {bar.height > 0 ? (
                <Rect
                  fill={barColor}
                  height={bar.height}
                  rx={Math.min(6, barWidth / 2)}
                  ry={Math.min(6, barWidth / 2)}
                  width={barWidth}
                  x={x}
                  y={y}
                />
              ) : null}

              {showValueLabels && bar.value > 0 ? (
                <SvgText
                  fill={theme.colors.inkSecondary}
                  fontSize={10}
                  fontWeight="700"
                  textAnchor="middle"
                  x={centerX}
                  y={Math.max(11, y - 4)}
                >
                  {`${bar.value}${unitLabel}`}
                </SvgText>
              ) : null}

              {item && shouldRenderXLabel(index) ? (
                <SvgText
                  fill={theme.colors.inkSecondary}
                  fontSize={10}
                  fontWeight="600"
                  textAnchor="middle"
                  x={centerX}
                  y={baselineY + 16}
                >
                  {item.label}
                </SvgText>
              ) : null}
            </React.Fragment>
          );
        })}
      </Svg>

      {maxValue === 0 ? (
        <Text
          style={[styles.emptyHint, { color: theme.colors.inkSecondary }]}
        >
          No activity recorded in this window yet.
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 6,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 8,
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 12,
    fontWeight: '600',
  },
  emptyHint: {
    fontSize: 12,
    fontWeight: '500',
    textAlign: 'center',
    marginTop: 2,
  },
});
