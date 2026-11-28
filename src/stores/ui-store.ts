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
  selectionMode: boolean;
  selectedTaskIds: string[];
  setActiveScope: (scope: TaskFilterScope) => void;
  setSelectedProjectId: (projectId: string | null) => void;
  setUpcomingDays: (days: UpcomingWindowDays) => void;
  showUndoDelete: (taskId: string, title: string) => void;
  clearUndoToast: () => void;
  enterSelectionMode: (initialTaskId: string) => void;
  toggleTaskSelection: (taskId: string) => void;
  selectAllTasks: (taskIds: readonly string[]) => void;
  clearSelection: () => void;
}

export const useUiStore = create<UiState>((set) => ({
  activeScope: 'today',
  selectedProjectId: null,
  upcomingDays: 7,
  undoToast: null,
  selectionMode: false,
  selectedTaskIds: [],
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
  enterSelectionMode: (initialTaskId) =>
    set({
      selectionMode: true,
      selectedTaskIds: [initialTaskId],
    }),
  toggleTaskSelection: (taskId) =>
    set((state) => {
      const exists = state.selectedTaskIds.includes(taskId);
      const next = exists
        ? state.selectedTaskIds.filter((id) => id !== taskId)
        : [...state.selectedTaskIds, taskId];
      return {
        selectedTaskIds: next,
        selectionMode: next.length > 0,
      };
    }),
  selectAllTasks: (taskIds) =>
    set({
      selectionMode: taskIds.length > 0,
      selectedTaskIds: Array.from(new Set(taskIds)),
    }),
  clearSelection: () =>
    set({
      selectionMode: false,
      selectedTaskIds: [],
    }),
}));
