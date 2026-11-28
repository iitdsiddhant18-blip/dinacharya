import React from 'react';
import { StyleSheet, View, type ViewProps } from 'react-native';
import { themeTokens } from '@/theme/tokens';

export type SurfaceCardTone = 'cream' | 'mint' | 'olive' | 'taupe' | 'deep';

interface SurfaceCardProps extends ViewProps {
  children: React.ReactNode;
  tone?: SurfaceCardTone;
}

const TONE_STYLES = StyleSheet.create({
  cream: { backgroundColor: themeTokens.colors.cardCream },
  mint: { backgroundColor: themeTokens.colors.cardMint },
  olive: { backgroundColor: themeTokens.colors.cardOlive },
  taupe: { backgroundColor: themeTokens.colors.cardTaupe },
  deep: { backgroundColor: themeTokens.colors.cardDeep },
});

export function SurfaceCard({
  children,
  tone = 'cream',
  style,
  ...rest
}: SurfaceCardProps) {
  return (
    <View style={[styles.base, TONE_STYLES[tone], style]} {...rest}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: themeTokens.radius.card,
    padding: themeTokens.spacing.xl,
  },
});
