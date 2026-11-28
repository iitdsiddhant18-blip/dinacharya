import { useAppTheme } from '@/hooks/use-app-theme';
import { themeTokens } from '@/theme/tokens';
import React from 'react';
import { StyleSheet, View, type ViewProps } from 'react-native';

export type SurfaceCardTone = 'cream' | 'mint' | 'olive' | 'taupe' | 'deep';

interface SurfaceCardProps extends ViewProps {
  children: React.ReactNode;
  tone?: SurfaceCardTone;
}

export function SurfaceCard({
  children,
  tone = 'cream',
  style,
  ...rest
}: SurfaceCardProps) {
  const theme = useAppTheme();
  const toneColorMap: Record<SurfaceCardTone, string> = {
    cream: theme.colors.cardCream,
    mint: theme.colors.cardMint,
    olive: theme.colors.cardOlive,
    taupe: theme.colors.cardTaupe,
    deep: theme.colors.cardDeep,
  };

  return (
    <View style={[styles.base, { backgroundColor: toneColorMap[tone] }, style]} {...rest}>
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
