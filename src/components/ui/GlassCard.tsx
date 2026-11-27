import React from 'react';
import { StyleSheet, View, type ViewProps } from 'react-native';
import { themeTokens } from '@/theme/tokens';

interface GlassCardProps extends ViewProps {
  children: React.ReactNode;
  variant?: 'primary' | 'subtle';
}

export function GlassCard({
  children,
  variant = 'primary',
  style,
  ...rest
}: GlassCardProps) {
  return (
    <View
      style={[
        styles.base,
        variant === 'primary' ? styles.primary : styles.subtle,
        style,
      ]}
      {...rest}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: themeTokens.radius.card,
    borderWidth: 1,
    borderColor: themeTokens.colors.glassBorder,
    padding: themeTokens.spacing.xl,
  },
  primary: {
    backgroundColor: themeTokens.colors.surfaceGlass,
  },
  subtle: {
    backgroundColor: themeTokens.colors.surfaceGlassSubtle,
  },
});
