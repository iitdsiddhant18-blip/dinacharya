import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import * as Haptics from 'expo-haptics';
import {
  CalendarDays,
  CalendarRange,
  CheckCircle2,
  Flame,
  SlidersHorizontal,
} from 'lucide-react-native';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { themeTokens } from '@/theme/tokens';

const TAB_CONFIG: Record<
  string,
  {
    label: string;
    Icon: typeof CheckCircle2;
  }
> = {
  today: { label: 'Today', Icon: CheckCircle2 },
  upcoming: { label: 'Upcoming', Icon: CalendarRange },
  calendar: { label: 'Calendar', Icon: CalendarDays },
  habits: { label: 'Habits', Icon: Flame },
  more: { label: 'More', Icon: SlidersHorizontal },
};

export function FloatingTabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const bottomOffset = Math.max(insets.bottom, 12) + 8;

  return (
    <View pointerEvents="box-none" style={[styles.wrapper, { bottom: bottomOffset }]}>
      <View accessibilityRole="tablist" style={styles.dock}>
        {state.routes.map((route, index) => {
          const isFocused = state.index === index;
          const config = TAB_CONFIG[route.name] ?? {
            label: descriptors[route.key]?.options.title ?? route.name,
            Icon: CheckCircle2,
          };
          const IconComponent = config.Icon;

          const onPress = () => {
            const event = navigation.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });
            if (!isFocused && !event.defaultPrevented) {
              void Haptics.selectionAsync();
              navigation.navigate(route.name, route.params);
            }
          };

          const onLongPress = () => {
            navigation.emit({
              type: 'tabLongPress',
              target: route.key,
            });
          };

          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityLabel={`${config.label} tab`}
              accessibilityState={{ selected: isFocused }}
              onPress={onPress}
              onLongPress={onLongPress}
              style={({ pressed }) => [
                isFocused ? styles.activePill : styles.inactiveCircle,
                pressed && styles.pressed,
              ]}
            >
              <IconComponent
                size={20}
                color={themeTokens.colors.accentPrimary}
                strokeWidth={1.9}
              />
              {isFocused ? (
                <Text numberOfLines={1} style={styles.activeLabel}>
                  {config.label}
                </Text>
              ) : null}
            </Pressable>
          );
        })}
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
    backgroundColor: themeTokens.colors.accentPrimary,
    borderRadius: themeTokens.radius.pill,
    height: 64,
    paddingHorizontal: 8,
    width: '100%',
    maxWidth: 420,
    shadowColor: '#051A18',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.28,
    shadowRadius: 18,
    elevation: 10,
  },
  activePill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: themeTokens.colors.surfacePure,
    borderRadius: themeTokens.radius.pill,
    height: 48,
    paddingHorizontal: 16,
    minWidth: 104,
  },
  inactiveCircle: {
    width: 48,
    height: 48,
    borderRadius: themeTokens.radius.pill,
    backgroundColor: themeTokens.colors.surfacePure,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeLabel: {
    color: themeTokens.colors.accentPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.85,
  },
});
