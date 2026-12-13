import '../global.css';

import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { DatabaseProvider } from '@/db/provider';
import { useNotificationListeners } from '@/hooks/use-notification-listeners';
import { initNotificationRuntime } from '@/services/notification-runtime';

void SplashScreen.preventAutoHideAsync();
initNotificationRuntime();

function NotificationListenerHost() {
  useNotificationListeners();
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
        <DatabaseProvider>
          <NotificationListenerHost />
          <Stack screenOptions={{ headerShown: false }}>
            <Stack.Screen name="index" />
            <Stack.Screen name="onboarding" />
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="task/new" />
            <Stack.Screen name="task/[id]" />
            <Stack.Screen name="projects" />
            <Stack.Screen name="project/[id]" />
            <Stack.Screen name="habit/[id]" />
            <Stack.Screen name="focus" />
            <Stack.Screen name="analytics" />
            <Stack.Screen name="search" />
            <Stack.Screen name="trash" />
            <Stack.Screen name="settings" />
          </Stack>
        </DatabaseProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
