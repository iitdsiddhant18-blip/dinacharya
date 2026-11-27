import { create } from 'zustand';

export type TaskFilterScope = 'today' | 'upcoming' | 'overdue' | 'completed';

interface UiState {
  activeScope: TaskFilterScope;
  selectedProjectId: string | null;
  setActiveScope: (scope: TaskFilterScope) => void;
  setSelectedProjectId: (projectId: string | null) => void;
}

export const useUiStore = create<UiState>((set) => ({
  activeScope: 'today',
  selectedProjectId: null,
  setActiveScope: (scope) => set({ activeScope: scope }),
  setSelectedProjectId: (projectId) => set({ selectedProjectId: projectId }),
}));
