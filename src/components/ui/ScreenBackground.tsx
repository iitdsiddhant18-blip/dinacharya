import { useAppTheme } from '@/hooks/use-app-theme';
import React from 'react';
import { StyleSheet, View, type ViewProps } from 'react-native';

interface ScreenBackgroundProps extends ViewProps {
  children: React.ReactNode;
  variant?: 'cream' | 'oliveDark';
}

export function ScreenBackground({
  children,
  variant = 'cream',
  style,
  ...rest
}: ScreenBackgroundProps) {
  const theme = useAppTheme();
  const backgroundColor =
    variant === 'oliveDark'
      ? theme.colors.canvasSecondary
      : theme.colors.canvasPrimary;

  return (
    <View style={[styles.container, { backgroundColor }, style]} {...rest}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
