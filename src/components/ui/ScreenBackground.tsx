import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import { StyleSheet, type ViewProps } from 'react-native';
import { themeTokens } from '@/theme/tokens';

interface ScreenBackgroundProps extends ViewProps {
  children: React.ReactNode;
}

export function ScreenBackground({ children, style, ...rest }: ScreenBackgroundProps) {
  return (
    <LinearGradient
      colors={[
        themeTokens.colors.bgGradientTop,
        themeTokens.colors.bgGradientMid,
        themeTokens.colors.bgGradientBottom,
      ]}
      locations={[0, 0.5, 1]}
      start={{ x: 0, y: 0 }}
      end={{ x: 0, y: 1 }}
      style={[styles.container, style]}
      {...rest}
    >
      {children}
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
