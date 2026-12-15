import { create } from 'zustand';
import type { SyncDirection } from '@/services/cloud-sync-logic';

export type CloudSyncStatus = 'idle' | 'syncing' | 'synced' | 'offline' | 'error';

interface CloudSyncState {
  status: CloudSyncStatus;
  lastSyncedAtMs: number | null;
  lastDirection: SyncDirection | null;
  lastError: string | null;
  pendingChanges: boolean;
  setSyncing: () => void;
  setSynced: (atMs: number, direction: SyncDirection) => void;
  setOffline: (message: string) => void;
  setError: (message: string) => void;
  setPendingChanges: (pending: boolean) => void;
  hydrateCursor: (lastSyncedAtMs: number | null) => void;
  reset: () => void;
}

export const useSyncStore = create<CloudSyncState>((set) => ({
  status: 'idle',
  lastSyncedAtMs: null,
  lastDirection: null,
  lastError: null,
  pendingChanges: false,
  setSyncing: () => set({ status: 'syncing', lastError: null }),
  setSynced: (atMs, direction) =>
    set({
      status: 'synced',
      lastSyncedAtMs: atMs,
      lastDirection: direction,
      lastError: null,
      pendingChanges: false,
    }),
  setOffline: (message) =>
    set({
      status: 'offline',
      lastError: message,
    }),
  setError: (message) =>
    set({
      status: 'error',
      lastError: message,
    }),
  setPendingChanges: (pending) => set({ pendingChanges: pending }),
  hydrateCursor: (lastSyncedAtMs) =>
    set({
      lastSyncedAtMs,
      status: lastSyncedAtMs !== null ? 'synced' : 'idle',
      lastError: null,
    }),
  reset: () =>
    set({
      status: 'idle',
      lastSyncedAtMs: null,
      lastDirection: null,
      lastError: null,
      pendingChanges: false,
    }),
}));
