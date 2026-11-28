import { create } from 'zustand';
import {
  DEFAULT_APP_PREFERENCES,
  type AppPreferences,
} from '@/repositories/settings-repo';
import type { SmartListRecord } from '@/utils/search-filter';

interface ThemePreferencesState {
  hydrated: boolean;
  preferences: AppPreferences;
  smartLists: SmartListRecord[];
  hydrate: (preferences: AppPreferences, smartLists: SmartListRecord[]) => void;
  setPreferences: (preferences: AppPreferences) => void;
  setSmartLists: (smartLists: SmartListRecord[]) => void;
}

export const useThemeStore = create<ThemePreferencesState>((set) => ({
  hydrated: false,
  preferences: { ...DEFAULT_APP_PREFERENCES },
  smartLists: [],
  hydrate: (preferences, smartLists) =>
    set({
      hydrated: true,
      preferences,
      smartLists,
    }),
  setPreferences: (preferences) => set({ preferences }),
  setSmartLists: (smartLists) => set({ smartLists }),
}));
