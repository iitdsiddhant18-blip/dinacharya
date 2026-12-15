import { Redirect } from 'expo-router';
import React from 'react';
import { useAuthStore } from '@/stores/auth-store';
import { useThemeStore } from '@/stores/theme-store';
import { resolveInitialRoute } from '@/utils/auth-helpers';

export default function IndexRoute() {
  const status = useAuthStore((s) => s.status);
  const onboardingCompleted = useThemeStore(
    (s) => s.preferences.onboardingCompleted
  );

  return <Redirect href={resolveInitialRoute(status, onboardingCompleted)} />;
}
