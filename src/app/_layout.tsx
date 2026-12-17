import '../global.css';

import { router, Stack, usePathname } from 'expo-router';
import { ShareIntentProvider, useShareIntentContext } from 'expo-share-intent';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { DatabaseProvider } from '@/db/provider';
import { AppLockGate } from '@/components/security/AppLockGate';
import { useAlarmNativeSync } from '@/hooks/use-alarm-sync';
import { useCloudSyncAutoSync } from '@/hooks/use-cloud-sync';
import { useNotificationListeners } from '@/hooks/use-notification-listeners';
import { geofenceRuntime, initGeofenceRuntime } from '@/services/geofence-runtime';
import { initNotificationRuntime } from '@/services/notification-runtime';
import { initWidgetRuntime } from '@/services/widget-runtime';

void SplashScreen.preventAutoHideAsync();
initNotificationRuntime();
initGeofenceRuntime();
initWidgetRuntime();

function RuntimeServicesHost() {
  const pathname = usePathname();
  const { hasShareIntent } = useShareIntentContext();

  useNotificationListeners();
  useCloudSyncAutoSync();
  useAlarmNativeSync();

  useEffect(() => {
    void geofenceRuntime.syncGeofences();
  }, []);

  useEffect(() => {
    if (hasShareIntent && pathname !== '/share') {
      router.push('/share');
    }
  }, [hasShareIntent, pathname]);

  return null;
}

export default function RootLayout() {
  useEffect(() => {
    void SplashScreen.hideAsync();
  }, []);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <StatusBar style="dark" />
        <ShareIntentProvider options={{ resetOnBackground: false }}>
          <DatabaseProvider>
            <AppLockGate>
              <RuntimeServicesHost />
              <Stack screenOptions={{ headerShown: false }}>
                <Stack.Screen name="index" />
                <Stack.Screen name="login" />
                <Stack.Screen name="onboarding" />
                <Stack.Screen name="(tabs)" />
                <Stack.Screen name="task/new" />
                <Stack.Screen name="task/[id]" />
                <Stack.Screen name="projects" />
                <Stack.Screen name="project/[id]" />
                <Stack.Screen name="habit/[id]" />
                <Stack.Screen name="focus" />
                <Stack.Screen name="analytics" />
                <Stack.Screen name="alarms" />
                <Stack.Screen name="locations" />
                <Stack.Screen name="share" />
                <Stack.Screen name="search" />
                <Stack.Screen name="trash" />
                <Stack.Screen name="settings" />
              </Stack>
            </AppLockGate>
          </DatabaseProvider>
        </ShareIntentProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
