import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';
import { notificationRuntime } from '@/services/notification-runtime';
import { extractNotificationResponsePayload } from '@/utils/reminder-helpers';

export function useNotificationListeners(): void {
  const handledKeysRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (Platform.OS === 'web') {
      return;
    }

    const processResponse = async (response: Notifications.NotificationResponse | null) => {
      if (!response) return;
      const extracted = extractNotificationResponsePayload(response);
      if (!extracted) return;

      const dedupeKey = `${extracted.notificationId ?? 'noid'}:${extracted.actionIdentifier}:${extracted.taskId ?? ''}`;
      if (handledKeysRef.current.has(dedupeKey)) {
        return;
      }
      handledKeysRef.current.add(dedupeKey);

      const outcome = await notificationRuntime.handleResponse(response);
      if (outcome.openTaskId) {
        router.push({ pathname: '/task/[id]', params: { id: outcome.openTaskId } });
      }
    };

    // Cold-start tap handling when app was completely killed
    Notifications.getLastNotificationResponseAsync()
      .then((lastResponse) => processResponse(lastResponse))
      .catch(() => {});

    // Live foreground/background response listener
    const responseSub = Notifications.addNotificationResponseReceivedListener(
      (response) => {
        void processResponse(response);
      }
    );

    // Reconcile notifications when returning to foreground (throttled inside runtime)
    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void notificationRuntime.reconcileOnLaunch(false);
      }
    });

    return () => {
      responseSub.remove();
      appStateSub.remove();
    };
  }, []);
}
