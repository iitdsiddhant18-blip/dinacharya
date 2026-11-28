import React from 'react';
import { StyleSheet, View, type ViewProps } from 'react-native';
import { themeTokens } from '@/theme/tokens';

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
  return (
    <View
      style={[
        styles.container,
        variant === 'oliveDark' ? styles.oliveDark : styles.cream,
        style,
      ]}
      {...rest}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  cream: {
    backgroundColor: themeTokens.colors.canvasCream,
  },
  oliveDark: {
    backgroundColor: themeTokens.colors.canvasOliveDark,
  },
});
