import { create } from 'zustand';
import type { AuthStatus, AuthUserProfile } from '@/utils/auth-helpers';

interface AuthState {
  hydrated: boolean;
  status: AuthStatus;
  user: AuthUserProfile | null;
  setSignedIn: (user: AuthUserProfile) => void;
  setGuest: () => void;
  setSignedOut: () => void;
  setHydrated: (hydrated: boolean) => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  hydrated: false,
  status: 'signed_out',
  user: null,
  setSignedIn: (user) => set({ status: 'signed_in', user }),
  setGuest: () => set({ status: 'guest', user: null }),
  setSignedOut: () => set({ status: 'signed_out', user: null }),
  setHydrated: (hydrated) => set({ hydrated }),
}));
