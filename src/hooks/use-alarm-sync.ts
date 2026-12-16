import { useEffect } from 'react';
import { AppState } from 'react-native';
import { alarmRuntime } from '@/services/alarm-runtime';

export function useAlarmNativeSync(): void {
  useEffect(() => {
    void alarmRuntime.syncNativeEventsAndReconcile();

    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void alarmRuntime.syncNativeEventsAndReconcile();
      }
    });

    return () => {
      subscription.remove();
    };
  }, []);
}
