import { Redirect } from 'expo-router';
import React from 'react';
import { useThemeStore } from '@/stores/theme-store';

export default function IndexRoute() {
  const onboardingCompleted = useThemeStore(
    (s) => s.preferences.onboardingCompleted
  );

  return <Redirect href={onboardingCompleted ? '/(tabs)/today' : '/onboarding'} />;
}
