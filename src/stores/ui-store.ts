import { create } from 'zustand';

export type TaskFilterScope = 'today' | 'overdue' | 'completed';
export type UpcomingWindowDays = 7 | 30;

export interface UndoToastState {
  taskId: string;
  title: string;
  createdAt: number;
}

interface UiState {
  activeScope: TaskFilterScope;
  selectedProjectId: string | null;
  upcomingDays: UpcomingWindowDays;
  undoToast: UndoToastState | null;
  setActiveScope: (scope: TaskFilterScope) => void;
  setSelectedProjectId: (projectId: string | null) => void;
  setUpcomingDays: (days: UpcomingWindowDays) => void;
  showUndoDelete: (taskId: string, title: string) => void;
  clearUndoToast: () => void;
}

export const useUiStore = create<UiState>((set) => ({
  activeScope: 'today',
  selectedProjectId: null,
  upcomingDays: 7,
  undoToast: null,
  setActiveScope: (scope) => set({ activeScope: scope }),
  setSelectedProjectId: (projectId) => set({ selectedProjectId: projectId }),
  setUpcomingDays: (days) => set({ upcomingDays: days }),
  showUndoDelete: (taskId, title) =>
    set({
      undoToast: {
        taskId,
        title,
        createdAt: Date.now(),
      },
    }),
  clearUndoToast: () => set({ undoToast: null }),
}));
