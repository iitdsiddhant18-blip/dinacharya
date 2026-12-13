import * as Haptics from 'expo-haptics';
import { RotateCcw } from 'lucide-react-native';
import React, { useEffect } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '@/hooks/use-app-theme';
import { taskRepo } from '@/repositories';
import { notificationRuntime } from '@/services/notification-runtime';
import { widgetRuntime } from '@/services/widget-runtime';
import { useUiStore } from '@/stores/ui-store';
import { themeTokens } from '@/theme/tokens';

const AUTO_DISMISS_MS = 4500;

export function UndoSnackbar() {
  const theme = useAppTheme();
  const undoToast = useUiStore((s) => s.undoToast);
  const clearUndoToast = useUiStore((s) => s.clearUndoToast);
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (!undoToast) return;
    const timer = setTimeout(() => {
      clearUndoToast();
    }, AUTO_DISMISS_MS);
    return () => clearTimeout(timer);
  }, [undoToast, clearUndoToast]);

  if (!undoToast) {
    return null;
  }

  const handleUndo = () => {
    try {
      taskRepo.restore(undoToast.taskId);
      void notificationRuntime.syncTask(undoToast.taskId);
      void widgetRuntime.refreshTodayWidget();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } finally {
      clearUndoToast();
    }
  };

  const bottomPosition = Math.max(insets.bottom, 12) + 84;

  return (
    <View pointerEvents="box-none" style={[styles.wrapper, { bottom: bottomPosition }]}>
      <View
        accessibilityLiveRegion="polite"
        style={[styles.bar, { backgroundColor: theme.colors.canvasDeep }]}
      >
        <Text numberOfLines={1} style={[styles.message, { color: theme.colors.inkOnDark }]}>
          Deleted “{undoToast.title}”
        </Text>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={`Undo deleting ${undoToast.title}`}
          activeOpacity={0.82}
          onPress={handleUndo}
          style={[styles.undoBtn, { backgroundColor: theme.colors.accent }]}
        >
          <RotateCcw color={theme.colors.inkOnAccent} size={15} strokeWidth={2.2} />
          <Text style={[styles.undoText, { color: theme.colors.inkOnAccent }]}>
            Undo
          </Text>
        </TouchableOpacity>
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
    zIndex: 40,
  },
  bar: {
    width: '100%',
    maxWidth: 420,
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    borderRadius: themeTokens.radius.pill,
    paddingLeft: 18,
    paddingRight: 8,
    paddingVertical: 6,
    shadowColor: '#121510',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.25,
    shadowRadius: 12,
    elevation: 8,
  },
  message: {
    flex: 1,
    fontSize: 13,
    fontWeight: '500',
  },
  undoBtn: {
    minHeight: 40,
    minWidth: 80,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: themeTokens.radius.pill,
    paddingHorizontal: 14,
  },
  undoText: {
    fontSize: 13,
    fontWeight: '700',
  },
});
