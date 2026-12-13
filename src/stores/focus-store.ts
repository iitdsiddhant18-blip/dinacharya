import { create } from 'zustand';
import {
  completeCurrentPhase,
  createInitialFocusTimerState,
  DEFAULT_FOCUS_CONFIG,
  pauseTimer,
  resetCurrentPhase,
  startOrResumeTimer,
  switchFocusPhase,
  type FocusPhase,
  type FocusTimerConfig,
  type FocusTimerState,
} from '@/services/focus-service';

interface FocusStoreState {
  timer: FocusTimerState;
  scheduledNotificationId: string | null;
  setConfig: (config: FocusTimerConfig) => void;
  setLinkedTaskId: (taskId: string | null) => void;
  startOrResume: (nowMs?: number) => void;
  pause: (nowMs?: number) => void;
  reset: () => void;
  switchPhase: (phase: FocusPhase) => void;
  completePhase: () => void;
  setScheduledNotificationId: (id: string | null) => void;
}

export const useFocusStore = create<FocusStoreState>((set) => ({
  timer: createInitialFocusTimerState(DEFAULT_FOCUS_CONFIG, null),
  scheduledNotificationId: null,
  setConfig: (config) =>
    set((state) => ({
      timer: createInitialFocusTimerState(config, state.timer.linkedTaskId),
      scheduledNotificationId: null,
    })),
  setLinkedTaskId: (taskId) =>
    set((state) => ({
      timer: {
        ...state.timer,
        linkedTaskId: taskId,
      },
    })),
  startOrResume: (nowMs = Date.now()) =>
    set((state) => ({
      timer: startOrResumeTimer(state.timer, nowMs),
    })),
  pause: (nowMs = Date.now()) =>
    set((state) => ({
      timer: pauseTimer(state.timer, nowMs),
    })),
  reset: () =>
    set((state) => ({
      timer: resetCurrentPhase(state.timer),
      scheduledNotificationId: null,
    })),
  switchPhase: (phase) =>
    set((state) => ({
      timer: switchFocusPhase(state.timer, phase),
      scheduledNotificationId: null,
    })),
  completePhase: () =>
    set((state) => ({
      timer: completeCurrentPhase(state.timer),
      scheduledNotificationId: null,
    })),
  setScheduledNotificationId: (id) => set({ scheduledNotificationId: id }),
}));
