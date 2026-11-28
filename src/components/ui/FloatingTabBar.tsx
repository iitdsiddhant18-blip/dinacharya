import * as Haptics from 'expo-haptics';
import { TabTrigger, type TabTriggerSlotProps } from 'expo-router/ui';
import type { LucideIcon } from 'lucide-react-native';
import React from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DOCK_TABS } from '@/components/ui/tab-config';
import { useAppTheme } from '@/hooks/use-app-theme';
import { themeTokens } from '@/theme/tokens';

interface DockTabButtonProps extends TabTriggerSlotProps {
  label: string;
  Icon: LucideIcon;
  ref?: React.Ref<any>;
}

function DockTabButton({
  label,
  Icon,
  isFocused,
  onPress,
  style: _ignoredStyle,
  ref,
  ...slotProps
}: DockTabButtonProps) {
  const theme = useAppTheme();
  const focused = Boolean(isFocused);

  const handlePress = (event: GestureResponderEvent) => {
    if (!focused) {
      Haptics.selectionAsync().catch(() => {});
    }
    onPress?.(event);
  };

  const buttonStyle = focused
    ? [styles.activePill, { backgroundColor: theme.colors.accent }]
    : [styles.inactiveCircle, { backgroundColor: theme.colors.cardCream }];
  const iconColor = focused ? theme.colors.inkOnAccent : theme.colors.inkPrimary;

  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={`${label} tab`}
      accessibilityState={{ selected: focused }}
      onPress={handlePress}
      ref={ref}
      style={buttonStyle}
      {...slotProps}
    >
      <Icon color={iconColor} size={20} strokeWidth={2} />
      {focused ? (
        <Text numberOfLines={1} style={[styles.activeLabel, { color: theme.colors.inkOnAccent }]}>
          {label}
        </Text>
      ) : null}
    </Pressable>
  );
}

export function FloatingTabBar() {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const bottomOffset = Math.max(insets.bottom, 12) + 8;

  return (
    <View pointerEvents="box-none" style={[styles.wrapper, { bottom: bottomOffset }]}>
      <View
        accessibilityRole="tablist"
        style={[
          styles.dock,
          {
            backgroundColor: theme.colors.canvasDeep,
            borderColor: theme.colors.borderOnDark,
            borderWidth: theme.isDark ? 1 : 0,
          },
        ]}
      >
        {DOCK_TABS.map((tab) => (
          <TabTrigger asChild key={tab.name} name={tab.name}>
            <DockTabButton Icon={tab.Icon} label={tab.label} />
          </TabTrigger>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: themeTokens.spacing.screenHorizontal,
    right: themeTokens.spacing.screenHorizontal,
    alignItems: 'center',
  },
  dock: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: themeTokens.radius.pill,
    height: 64,
    paddingHorizontal: 8,
    width: '100%',
    maxWidth: 420,
    shadowColor: '#121510',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.28,
    shadowRadius: 16,
    elevation: 10,
  },
  activePill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    borderRadius: themeTokens.radius.pill,
    height: 48,
    paddingHorizontal: 16,
    minWidth: 100,
  },
  inactiveCircle: {
    width: 48,
    height: 48,
    borderRadius: themeTokens.radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeLabel: {
    fontSize: 13,
    fontWeight: '700',
  },
});
