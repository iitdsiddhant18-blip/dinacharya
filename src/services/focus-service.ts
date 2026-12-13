export type FocusPhase = 'work' | 'shortBreak' | 'longBreak';
export type FocusTimerStatus = 'idle' | 'running' | 'paused' | 'completed';

export interface FocusTimerConfig {
  workMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  sessionsBeforeLongBreak: number;
}

export interface FocusTimerPreset {
  key: string;
  label: string;
  config: FocusTimerConfig;
}

export interface FocusTimerState {
  phase: FocusPhase;
  status: FocusTimerStatus;
  config: FocusTimerConfig;
  completedWorkSessions: number;
  linkedTaskId: string | null;
  startedAtMs: number | null;
  targetEndMs: number | null;
  pausedRemainingMs: number | null;
}

export const FOCUS_TIMER_PRESETS: readonly FocusTimerPreset[] = [
  {
    key: 'classic',
    label: '25 / 5 Classic',
    config: {
      workMinutes: 25,
      shortBreakMinutes: 5,
      longBreakMinutes: 15,
      sessionsBeforeLongBreak: 4,
    },
  },
  {
    key: 'deep',
    label: '50 / 10 Deep Work',
    config: {
      workMinutes: 50,
      shortBreakMinutes: 10,
      longBreakMinutes: 20,
      sessionsBeforeLongBreak: 4,
    },
  },
  {
    key: 'sprint',
    label: '15 / 3 Quick Sprint',
    config: {
      workMinutes: 15,
      shortBreakMinutes: 3,
      longBreakMinutes: 10,
      sessionsBeforeLongBreak: 4,
    },
  },
] as const;

export const DEFAULT_FOCUS_CONFIG: FocusTimerConfig = FOCUS_TIMER_PRESETS[0].config;

const MINUTE_MS = 60 * 1000;

export function validateFocusConfig(config: FocusTimerConfig): FocusTimerConfig {
  const { workMinutes, shortBreakMinutes, longBreakMinutes, sessionsBeforeLongBreak } =
    config;
  if (!Number.isInteger(workMinutes) || workMinutes < 1 || workMinutes > 180) {
    throw new Error('workMinutes must be an integer between 1 and 180');
  }
  if (
    !Number.isInteger(shortBreakMinutes) ||
    shortBreakMinutes < 1 ||
    shortBreakMinutes > 60
  ) {
    throw new Error('shortBreakMinutes must be an integer between 1 and 60');
  }
  if (
    !Number.isInteger(longBreakMinutes) ||
    longBreakMinutes < 1 ||
    longBreakMinutes > 90
  ) {
    throw new Error('longBreakMinutes must be an integer between 1 and 90');
  }
  if (
    !Number.isInteger(sessionsBeforeLongBreak) ||
    sessionsBeforeLongBreak < 1 ||
    sessionsBeforeLongBreak > 12
  ) {
    throw new Error('sessionsBeforeLongBreak must be an integer between 1 and 12');
  }
  return config;
}

export function getPhaseDurationMs(
  phase: FocusPhase,
  config: FocusTimerConfig
): number {
  switch (phase) {
    case 'work':
      return config.workMinutes * MINUTE_MS;
    case 'shortBreak':
      return config.shortBreakMinutes * MINUTE_MS;
    case 'longBreak':
      return config.longBreakMinutes * MINUTE_MS;
  }
}

export function createInitialFocusTimerState(
  config: FocusTimerConfig = DEFAULT_FOCUS_CONFIG,
  linkedTaskId: string | null = null
): FocusTimerState {
  const validConfig = validateFocusConfig(config);
  return {
    phase: 'work',
    status: 'idle',
    config: { ...validConfig },
    completedWorkSessions: 0,
    linkedTaskId,
    startedAtMs: null,
    targetEndMs: null,
    pausedRemainingMs: getPhaseDurationMs('work', validConfig),
  };
}

export function getTimerRemainingMs(
  state: FocusTimerState,
  nowMs: number = Date.now()
): number {
  if (state.status === 'completed') return 0;
  if (state.status === 'running' && state.targetEndMs !== null) {
    return Math.max(0, state.targetEndMs - nowMs);
  }
  if (state.pausedRemainingMs !== null) {
    return Math.max(0, state.pausedRemainingMs);
  }
  return getPhaseDurationMs(state.phase, state.config);
}

export function getTimerElapsedSeconds(
  state: FocusTimerState,
  nowMs: number = Date.now()
): number {
  const totalMs = getPhaseDurationMs(state.phase, state.config);
  const remainingMs = getTimerRemainingMs(state, nowMs);
  return Math.max(0, Math.round((totalMs - remainingMs) / 1000));
}

export function startOrResumeTimer(
  state: FocusTimerState,
  nowMs: number = Date.now()
): FocusTimerState {
  if (state.status === 'running') {
    return state;
  }
  const remainingMs =
    state.status === 'paused' && state.pausedRemainingMs !== null && state.pausedRemainingMs > 0
      ? state.pausedRemainingMs
      : getPhaseDurationMs(state.phase, state.config);

  return {
    ...state,
    status: 'running',
    startedAtMs: state.startedAtMs ?? nowMs,
    targetEndMs: nowMs + remainingMs,
    pausedRemainingMs: null,
  };
}

export function pauseTimer(
  state: FocusTimerState,
  nowMs: number = Date.now()
): FocusTimerState {
  if (state.status !== 'running') {
    return state;
  }
  const remainingMs = getTimerRemainingMs(state, nowMs);
  if (remainingMs <= 0) {
    return completeCurrentPhase(state);
  }
  return {
    ...state,
    status: 'paused',
    targetEndMs: null,
    pausedRemainingMs: remainingMs,
  };
}

export function resetCurrentPhase(state: FocusTimerState): FocusTimerState {
  return {
    ...state,
    status: 'idle',
    startedAtMs: null,
    targetEndMs: null,
    pausedRemainingMs: getPhaseDurationMs(state.phase, state.config),
  };
}

export function completeCurrentPhase(state: FocusTimerState): FocusTimerState {
  if (state.phase === 'work') {
    const nextCompleted = state.completedWorkSessions + 1;
    const nextPhase: FocusPhase =
      nextCompleted % state.config.sessionsBeforeLongBreak === 0
        ? 'longBreak'
        : 'shortBreak';

    return {
      ...state,
      phase: nextPhase,
      status: 'idle',
      completedWorkSessions: nextCompleted,
      startedAtMs: null,
      targetEndMs: null,
      pausedRemainingMs: getPhaseDurationMs(nextPhase, state.config),
    };
  }

  return {
    ...state,
    phase: 'work',
    status: 'idle',
    startedAtMs: null,
    targetEndMs: null,
    pausedRemainingMs: getPhaseDurationMs('work', state.config),
  };
}

export function switchFocusPhase(
  state: FocusTimerState,
  phase: FocusPhase
): FocusTimerState {
  return {
    ...state,
    phase,
    status: 'idle',
    startedAtMs: null,
    targetEndMs: null,
    pausedRemainingMs: getPhaseDurationMs(phase, state.config),
  };
}

export function formatCountdownClock(remainingMs: number): string {
  const safeSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const mins = Math.floor(safeSeconds / 60);
  const secs = safeSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
