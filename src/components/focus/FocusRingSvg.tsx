import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, G } from 'react-native-svg';
import { useAppTheme } from '@/hooks/use-app-theme';
import {
  formatCountdownClock,
  type FocusPhase,
} from '@/services/focus-service';
import { themeTokens } from '@/theme/tokens';
import { computeFocusRingGeometry } from '@/utils/focus-analytics-ui';

interface FocusRingSvgProps {
  size?: number;
  strokeWidth?: number;
  remainingMs: number;
  totalMs: number;
  phase: FocusPhase;
  completedWorkSessions: number;
  sessionsBeforeLongBreak: number;
}

const PHASE_LABELS: Record<FocusPhase, string> = {
  work: 'Focus',
  shortBreak: 'Short Break',
  longBreak: 'Long Break',
};

export function FocusRingSvg({
  size = 244,
  strokeWidth = 14,
  remainingMs,
  totalMs,
  phase,
  completedWorkSessions,
  sessionsBeforeLongBreak,
}: FocusRingSvgProps) {
  const theme = useAppTheme();
  const { radius, circumference, strokeDashoffset } = computeFocusRingGeometry({
    size,
    strokeWidth,
    remainingMs,
    totalMs,
  });

  const center = size / 2;
  const ringColor =
    phase === 'work'
      ? theme.colors.accent
      : phase === 'shortBreak'
        ? theme.colors.success
        : '#5FA3B0';

  const safeCycle = Math.max(1, sessionsBeforeLongBreak);
  const currentCycleIndex = (completedWorkSessions % safeCycle) + 1;
  const cycleSubtitle =
    phase === 'work'
      ? `Session ${currentCycleIndex} of ${safeCycle}`
      : `${completedWorkSessions} focus ${completedWorkSessions === 1 ? 'session' : 'sessions'} done`;

  const clockText = formatCountdownClock(remainingMs);

  return (
    <View
      accessible
      accessibilityLabel={`${PHASE_LABELS[phase]} timer ${clockText}, ${cycleSubtitle}`}
      style={[styles.wrapper, { width: size, height: size }]}
    >
      <Svg height={size} width={size}>
        <G origin={`${center}, ${center}`} rotation={-90}>
          <Circle
            cx={center}
            cy={center}
            fill="none"
            r={radius}
            stroke={theme.colors.sandPill}
            strokeWidth={strokeWidth}
          />
          <Circle
            cx={center}
            cy={center}
            fill="none"
            r={radius}
            stroke={ringColor}
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            strokeLinecap="round"
            strokeWidth={strokeWidth}
          />
        </G>
      </Svg>

      <View pointerEvents="none" style={styles.centerOverlay}>
        <View
          style={[
            styles.phaseBadge,
            { backgroundColor: theme.colors.sandPill },
          ]}
        >
          <Text style={[styles.phaseText, { color: theme.colors.inkPrimary }]}>
            {PHASE_LABELS[phase]}
          </Text>
        </View>
        <Text
          style={[
            styles.clockText,
            {
              color: theme.colors.inkPrimary,
              fontFamily: theme.fonts.display,
            },
          ]}
        >
          {clockText}
        </Text>
        <Text
          style={[styles.cycleText, { color: theme.colors.inkSecondary }]}
        >
          {cycleSubtitle}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
  },
  centerOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    gap: 6,
  },
  phaseBadge: {
    borderRadius: themeTokens.radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  phaseText: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  clockText: {
    fontSize: 48,
    fontWeight: '700',
    letterSpacing: -1,
    fontVariant: ['tabular-nums'],
  },
  cycleText: {
    fontSize: 12,
    fontWeight: '600',
  },
});
