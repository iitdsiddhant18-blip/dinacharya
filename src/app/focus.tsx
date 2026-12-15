import { format } from 'date-fns';
import * as Haptics from 'expo-haptics';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import {
  CheckCircle2,
  ChevronLeft,
  Link2,
  Pause,
  Play,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react-native';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  AppState,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FocusRingSvg } from '@/components/focus/FocusRingSvg';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import { useAppTheme } from '@/hooks/use-app-theme';
import { useFocusHistory } from '@/hooks/use-focus-history';
import { useStatusBarStyle } from '@/hooks/use-status-bar';
import { useTaskViews } from '@/hooks/use-tasks';
import { focusRepo } from '@/repositories';
import {
  FOCUS_TIMER_PRESETS,
  getPhaseDurationMs,
  getTimerElapsedSeconds,
  getTimerRemainingMs,
  startOrResumeTimer,
  type FocusPhase,
  type FocusTimerPreset,
} from '@/services/focus-service';
import { toLocalDateKey } from '@/services/habit-service';
import { notificationRuntime } from '@/services/notification-runtime';
import { useFocusStore } from '@/stores/focus-store';
import { themeTokens } from '@/theme/tokens';

const PHASE_OPTIONS: { key: FocusPhase; label: string }[] = [
  { key: 'work', label: 'Focus' },
  { key: 'shortBreak', label: 'Short Break' },
  { key: 'longBreak', label: 'Long Break' },
];

export default function FocusScreen() {
  const theme = useAppTheme();
  useStatusBarStyle(theme.statusBarSecondary);

  const { taskId: paramTaskId } = useLocalSearchParams<{ taskId?: string }>();
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [pickerVisible, setPickerVisible] = useState(false);

  const timer = useFocusStore((s) => s.timer);
  const scheduledNotificationId = useFocusStore(
    (s) => s.scheduledNotificationId
  );
  const setConfig = useFocusStore((s) => s.setConfig);
  const setLinkedTaskId = useFocusStore((s) => s.setLinkedTaskId);
  const startOrResume = useFocusStore((s) => s.startOrResume);
  const pause = useFocusStore((s) => s.pause);
  const reset = useFocusStore((s) => s.reset);
  const switchPhase = useFocusStore((s) => s.switchPhase);
  const completePhase = useFocusStore((s) => s.completePhase);
  const setScheduledNotificationId = useFocusStore(
    (s) => s.setScheduledNotificationId
  );

  const todayKey = toLocalDateKey(nowMs);
  const { sessions, todayMinutes, completedCount } = useFocusHistory(todayKey);
  const { today: todayTasks, upcoming: upcomingTasks } = useTaskViews(nowMs, 30);

  const openTasks = useMemo(() => {
    const map = new Map<string, { id: string; title: string }>();
    for (const task of todayTasks) {
      if (task.status === 'todo') {
        map.set(task.id, { id: task.id, title: task.title });
      }
    }
    for (const task of upcomingTasks) {
      if (task.status === 'todo' && !map.has(task.id)) {
        map.set(task.id, { id: task.id, title: task.title });
      }
    }
    return Array.from(map.values());
  }, [todayTasks, upcomingTasks]);

  const linkedTask = useMemo(() => {
    if (!timer.linkedTaskId) return null;
    return openTasks.find((t) => t.id === timer.linkedTaskId) ?? null;
  }, [openTasks, timer.linkedTaskId]);

  useEffect(() => {
    if (
      typeof paramTaskId === 'string' &&
      paramTaskId.trim().length > 0 &&
      timer.status === 'idle' &&
      timer.startedAtMs === null
    ) {
      setLinkedTaskId(paramTaskId.trim());
    }
  }, [paramTaskId, setLinkedTaskId, timer.startedAtMs, timer.status]);

  useFocusEffect(
    useCallback(() => {
      setNowMs(Date.now());
    }, [])
  );

  useEffect(() => {
    if (timer.status !== 'running') {
      return;
    }
    const interval = setInterval(() => {
      setNowMs(Date.now());
    }, 500);
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        setNowMs(Date.now());
      }
    });
    return () => {
      clearInterval(interval);
      subscription.remove();
    };
  }, [timer.status]);

  const totalMs = getPhaseDurationMs(timer.phase, timer.config);
  const remainingMs = getTimerRemainingMs(timer, nowMs);
  const completingRef = useRef(false);

  const persistCompletedWorkSession = useCallback(
    (startedAt: number, endedAt: number, durationSeconds: number) => {
      if (durationSeconds < 1) return;
      try {
        focusRepo.logSession(
          {
            taskId: linkedTask ? linkedTask.id : null,
            startedAt,
            endedAt,
            durationSeconds,
            completed: true,
          },
          endedAt
        );
      } catch {
        focusRepo.logSession(
          {
            taskId: null,
            startedAt,
            endedAt,
            durationSeconds,
            completed: true,
          },
          endedAt
        );
      }
    },
    [linkedTask]
  );

  useEffect(() => {
    if (timer.status !== 'running') {
      completingRef.current = false;
      return;
    }
    if (remainingMs > 0 || completingRef.current) {
      return;
    }

    completingRef.current = true;
    const endedAt = timer.targetEndMs ?? nowMs;
    const startedAt = timer.startedAtMs ?? Math.max(0, endedAt - totalMs);
    const durationSeconds = Math.max(1, Math.round((endedAt - startedAt) / 1000));
    const completedPhase = timer.phase;
    const completedTaskTitle = linkedTask?.title ?? null;

    if (completedPhase === 'work') {
      persistCompletedWorkSession(startedAt, endedAt, durationSeconds);
    }

    void notificationRuntime.cancelFocusNotification(scheduledNotificationId);
    setScheduledNotificationId(null);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
      () => {}
    );
    void notificationRuntime.notifyFocusCompletedNow(
      completedPhase,
      completedTaskTitle
    );
    completePhase();
  }, [
    completePhase,
    linkedTask?.title,
    nowMs,
    persistCompletedWorkSession,
    remainingMs,
    scheduledNotificationId,
    setScheduledNotificationId,
    timer.phase,
    timer.startedAtMs,
    timer.status,
    timer.targetEndMs,
    totalMs,
  ]);

  const isRunning = timer.status === 'running';
  const isPaused = timer.status === 'paused';
  const presetsLocked = isRunning || isPaused;

  const handleToggleRun = () => {
    const actionNow = Date.now();
    setNowMs(actionNow);

    if (isRunning) {
      pause(actionNow);
      void notificationRuntime.cancelFocusNotification(scheduledNotificationId);
      setScheduledNotificationId(null);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      return;
    }

    const previewNext = startOrResumeTimer(timer, actionNow);
    startOrResume(actionNow);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});

    if (previewNext.targetEndMs !== null) {
      void notificationRuntime
        .scheduleFocusCompletion(
          previewNext.targetEndMs,
          previewNext.phase,
          linkedTask?.title ?? null
        )
        .then((id) => {
          if (id) {
            setScheduledNotificationId(id);
          }
        });
    }
  };

  const handleReset = () => {
    void notificationRuntime.cancelFocusNotification(scheduledNotificationId);
    reset();
    setNowMs(Date.now());
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  };

  const handleFinishEarly = () => {
    if (timer.startedAtMs === null) return;
    const actionNow = Date.now();
    const elapsedSeconds = getTimerElapsedSeconds(timer, actionNow);

    if (timer.phase === 'work' && elapsedSeconds >= 1) {
      persistCompletedWorkSession(timer.startedAtMs, actionNow, elapsedSeconds);
    }

    void notificationRuntime.cancelFocusNotification(scheduledNotificationId);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
      () => {}
    );
    completePhase();
    setNowMs(actionNow);
  };

  const handleSelectPhase = (phase: FocusPhase) => {
    if (phase === timer.phase) return;
    void notificationRuntime.cancelFocusNotification(scheduledNotificationId);
    switchPhase(phase);
    Haptics.selectionAsync().catch(() => {});
  };

  const handleSelectPreset = (preset: FocusTimerPreset) => {
    if (presetsLocked) return;
    void notificationRuntime.cancelFocusNotification(scheduledNotificationId);
    setConfig(preset.config);
    Haptics.selectionAsync().catch(() => {});
  };

  const handleDeleteSession = (sessionId: string) => {
    Alert.alert('Delete focus session?', 'Remove this session from history?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          focusRepo.softDelete(sessionId);
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        },
      },
    ]);
  };

  const todaySessions = useMemo(
    () => sessions.filter((s) => toLocalDateKey(s.startedAt) === todayKey),
    [sessions, todayKey]
  );

  return (
    <ScreenBackground variant="oliveDark">
      <SafeAreaView edges={['top']} style={styles.safe}>
        <View style={styles.header}>
          <TouchableOpacity
            accessibilityLabel="Go back"
            accessibilityRole="button"
            activeOpacity={0.8}
            onPress={() => router.back()}
            style={[
              styles.backBtn,
              {
                backgroundColor: theme.colors.canvasDeep,
                borderColor: theme.colors.borderOnDark,
              },
            ]}
          >
            <ChevronLeft
              color={theme.colors.inkOnDark}
              size={22}
              strokeWidth={2}
            />
          </TouchableOpacity>
          <View style={styles.headerText}>
            <Text
              style={[
                styles.headerTitle,
                {
                  color: theme.colors.inkOnDark,
                  fontFamily: theme.fonts.display,
                },
              ]}
            >
              Focus Timer
            </Text>
            <Text
              style={[
                styles.headerSubtitle,
                { color: theme.colors.inkOnDarkMuted },
              ]}
            >
              {todayMinutes}m focused today · {completedCount} all-time sessions
            </Text>
          </View>
        </View>

        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.pillRow}>
            {PHASE_OPTIONS.map((opt) => {
              const active = timer.phase === opt.key;
              return (
                <Pressable
                  key={opt.key}
                  accessibilityLabel={`${opt.label} phase`}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  onPress={() => handleSelectPhase(opt.key)}
                  style={[
                    styles.phasePill,
                    {
                      backgroundColor: active
                        ? theme.colors.cardCream
                        : theme.colors.canvasDeep,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.phasePillText,
                      {
                        color: active
                          ? theme.colors.inkPrimary
                          : theme.colors.inkOnDark,
                      },
                    ]}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <SurfaceCard style={styles.timerCard} tone="cream">
            <View style={styles.presetRow}>
              {FOCUS_TIMER_PRESETS.map((preset) => {
                const selected =
                  timer.config.workMinutes === preset.config.workMinutes &&
                  timer.config.shortBreakMinutes ===
                    preset.config.shortBreakMinutes;
                return (
                  <Pressable
                    key={preset.key}
                    accessibilityLabel={`Preset ${preset.label}`}
                    accessibilityRole="radio"
                    accessibilityState={{
                      selected,
                      disabled: presetsLocked,
                    }}
                    disabled={presetsLocked}
                    onPress={() => handleSelectPreset(preset)}
                    style={[
                      styles.presetPill,
                      {
                        backgroundColor: selected
                          ? theme.colors.olivePillDark
                          : theme.colors.sandPill,
                        opacity: presetsLocked && !selected ? 0.5 : 1,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.presetText,
                        {
                          color: selected
                            ? theme.colors.inkOnDark
                            : theme.colors.inkPrimary,
                        },
                      ]}
                    >
                      {preset.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <FocusRingSvg
              completedWorkSessions={timer.completedWorkSessions}
              phase={timer.phase}
              remainingMs={remainingMs}
              sessionsBeforeLongBreak={timer.config.sessionsBeforeLongBreak}
              totalMs={totalMs}
            />

            <View style={styles.linkTaskRow}>
              <TouchableOpacity
                accessibilityLabel={
                  linkedTask
                    ? `Linked task ${linkedTask.title}. Tap to change.`
                    : 'Link a task to focus session'
                }
                accessibilityRole="button"
                activeOpacity={0.82}
                onPress={() => setPickerVisible(true)}
                style={[
                  styles.linkTaskBtn,
                  { backgroundColor: theme.colors.sandPill },
                ]}
              >
                <Link2
                  color={theme.colors.inkPrimary}
                  size={15}
                  strokeWidth={2.2}
                />
                <Text
                  numberOfLines={1}
                  style={[
                    styles.linkTaskText,
                    { color: theme.colors.inkPrimary },
                  ]}
                >
                  {linkedTask ? linkedTask.title : 'Link a task (optional)'}
                </Text>
              </TouchableOpacity>
              {linkedTask ? (
                <TouchableOpacity
                  accessibilityLabel="Clear linked task"
                  accessibilityRole="button"
                  activeOpacity={0.8}
                  onPress={() => setLinkedTaskId(null)}
                  style={[
                    styles.clearLinkBtn,
                    { backgroundColor: theme.colors.sandPill },
                  ]}
                >
                  <X color={theme.colors.inkPrimary} size={16} strokeWidth={2.2} />
                </TouchableOpacity>
              ) : null}
            </View>

            <View style={styles.controlsRow}>
              <TouchableOpacity
                accessibilityLabel={isRunning ? 'Pause timer' : 'Start timer'}
                accessibilityRole="button"
                activeOpacity={0.85}
                onPress={handleToggleRun}
                style={[
                  styles.primaryBtn,
                  { backgroundColor: theme.colors.accent },
                ]}
              >
                {isRunning ? (
                  <Pause
                    color={theme.colors.inkOnAccent}
                    size={20}
                    strokeWidth={2.4}
                  />
                ) : (
                  <Play
                    color={theme.colors.inkOnAccent}
                    size={20}
                    strokeWidth={2.4}
                  />
                )}
                <Text
                  style={[
                    styles.primaryBtnText,
                    { color: theme.colors.inkOnAccent },
                  ]}
                >
                  {isRunning ? 'Pause' : isPaused ? 'Resume' : 'Start'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                accessibilityLabel="Reset timer"
                accessibilityRole="button"
                activeOpacity={0.85}
                onPress={handleReset}
                style={[
                  styles.secondaryBtn,
                  { backgroundColor: theme.colors.sandPill },
                ]}
              >
                <RotateCcw
                  color={theme.colors.inkPrimary}
                  size={18}
                  strokeWidth={2.2}
                />
                <Text
                  style={[
                    styles.secondaryBtnText,
                    { color: theme.colors.inkPrimary },
                  ]}
                >
                  Reset
                </Text>
              </TouchableOpacity>

              {timer.startedAtMs !== null ? (
                <TouchableOpacity
                  accessibilityLabel="Finish phase early"
                  accessibilityRole="button"
                  activeOpacity={0.85}
                  onPress={handleFinishEarly}
                  style={[
                    styles.secondaryBtn,
                    { backgroundColor: theme.colors.olivePillDark },
                  ]}
                >
                  <CheckCircle2
                    color={theme.colors.inkOnDark}
                    size={18}
                    strokeWidth={2.2}
                  />
                  <Text
                    style={[
                      styles.secondaryBtnText,
                      { color: theme.colors.inkOnDark },
                    ]}
                  >
                    Finish
                  </Text>
                </TouchableOpacity>
              ) : null}
            </View>
          </SurfaceCard>

          <SurfaceCard style={styles.historyCard} tone="cream">
            <View style={styles.historyHeader}>
              <Text
                style={[styles.historyTitle, { color: theme.colors.inkPrimary }]}
              >
                Today&apos;s Focus Sessions
              </Text>
              <Text
                style={[
                  styles.historyMeta,
                  { color: theme.colors.inkSecondary },
                ]}
              >
                {todayMinutes}m · {todaySessions.length}{' '}
                {todaySessions.length === 1 ? 'session' : 'sessions'}
              </Text>
            </View>

            {todaySessions.length === 0 ? (
              <Text
                style={[styles.emptyText, { color: theme.colors.inkSecondary }]}
              >
                No completed sessions today yet. Start a focus block above to log one.
              </Text>
            ) : (
              <View style={styles.sessionList}>
                {todaySessions.map((session) => {
                  const mins = Math.max(1, Math.round(session.durationSeconds / 60));
                  return (
                    <View
                      key={session.id}
                      style={[
                        styles.sessionRow,
                        { borderColor: theme.colors.borderWarm },
                      ]}
                    >
                      <View style={styles.sessionInfo}>
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.sessionTitle,
                            { color: theme.colors.inkPrimary },
                          ]}
                        >
                          {session.taskTitle ?? 'Standalone Focus Block'}
                        </Text>
                        <Text
                          style={[
                            styles.sessionSub,
                            { color: theme.colors.inkSecondary },
                          ]}
                        >
                          {format(new Date(session.startedAt), 'h:mm a')} · {mins} min
                        </Text>
                      </View>
                      <TouchableOpacity
                        accessibilityLabel="Delete focus session"
                        accessibilityRole="button"
                        activeOpacity={0.8}
                        onPress={() => handleDeleteSession(session.id)}
                        style={styles.deleteSessionBtn}
                      >
                        <Trash2
                          color={theme.colors.danger}
                          size={18}
                          strokeWidth={2}
                        />
                      </TouchableOpacity>
                    </View>
                  );
                })}
              </View>
            )}
          </SurfaceCard>
        </ScrollView>

        <Modal
          animationType="slide"
          onRequestClose={() => setPickerVisible(false)}
          transparent
          visible={pickerVisible}
        >
          <View style={styles.modalBackdrop}>
            <View
              style={[
                styles.modalSheet,
                {
                  backgroundColor: theme.colors.cardCream,
                  borderColor: theme.colors.borderWarm,
                },
              ]}
            >
              <View style={styles.modalHeader}>
                <Text
                  style={[styles.modalTitle, { color: theme.colors.inkPrimary }]}
                >
                  Link Open Task
                </Text>
                <TouchableOpacity
                  accessibilityLabel="Close task picker"
                  accessibilityRole="button"
                  activeOpacity={0.8}
                  onPress={() => setPickerVisible(false)}
                  style={styles.modalCloseBtn}
                >
                  <X color={theme.colors.inkPrimary} size={20} />
                </TouchableOpacity>
              </View>

              <ScrollView style={styles.modalList}>
                <TouchableOpacity
                  accessibilityRole="button"
                  activeOpacity={0.82}
                  onPress={() => {
                    setLinkedTaskId(null);
                    setPickerVisible(false);
                  }}
                  style={[
                    styles.modalOption,
                    { backgroundColor: theme.colors.sandPill },
                  ]}
                >
                  <Text
                    style={[
                      styles.modalOptionText,
                      { color: theme.colors.inkPrimary },
                    ]}
                  >
                    None (Standalone session)
                  </Text>
                </TouchableOpacity>

                {openTasks.length === 0 ? (
                  <Text
                    style={[
                      styles.emptyText,
                      { color: theme.colors.inkSecondary, marginTop: 12 },
                    ]}
                  >
                    No active open tasks available to link right now.
                  </Text>
                ) : (
                  openTasks.map((task) => {
                    const selected = timer.linkedTaskId === task.id;
                    return (
                      <TouchableOpacity
                        key={task.id}
                        accessibilityRole="button"
                        activeOpacity={0.82}
                        onPress={() => {
                          setLinkedTaskId(task.id);
                          setPickerVisible(false);
                        }}
                        style={[
                          styles.modalOption,
                          {
                            backgroundColor: selected
                              ? theme.colors.cardMint
                              : theme.colors.sandPill,
                          },
                        ]}
                      >
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.modalOptionText,
                            { color: theme.colors.inkPrimary },
                          ]}
                        >
                          {task.title}
                        </Text>
                      </TouchableOpacity>
                    );
                  })
                )}
              </ScrollView>
            </View>
          </View>
        </Modal>
      </SafeAreaView>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: themeTokens.spacing.screenHorizontal,
    paddingVertical: themeTokens.spacing.md,
  },
  backBtn: {
    width: themeTokens.touchTargetMin,
    height: themeTokens.touchTargetMin,
    borderRadius: themeTokens.radius.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerText: {
    flex: 1,
  },
  headerTitle: {
    fontSize: 26,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  headerSubtitle: {
    marginTop: 2,
    fontSize: 13,
    fontWeight: '500',
  },
  content: {
    paddingHorizontal: themeTokens.spacing.screenHorizontal,
    paddingBottom: 44,
    gap: 14,
  },
  pillRow: {
    flexDirection: 'row',
    gap: 8,
  },
  phasePill: {
    flex: 1,
    minHeight: 42,
    borderRadius: themeTokens.radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  phasePillText: {
    fontSize: 13,
    fontWeight: '700',
  },
  timerCard: {
    gap: 18,
    padding: 20,
  },
  presetRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    justifyContent: 'center',
  },
  presetPill: {
    minHeight: 36,
    borderRadius: themeTokens.radius.pill,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  presetText: {
    fontSize: 12,
    fontWeight: '700',
  },
  linkTaskRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  linkTaskBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: themeTokens.radius.pill,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  linkTaskText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
  },
  clearLinkBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  controlsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  primaryBtn: {
    flex: 1.4,
    minHeight: themeTokens.touchTargetMin,
    borderRadius: themeTokens.radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryBtnText: {
    fontSize: 15,
    fontWeight: '700',
  },
  secondaryBtn: {
    flex: 1,
    minHeight: themeTokens.touchTargetMin,
    borderRadius: themeTokens.radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 10,
  },
  secondaryBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  historyCard: {
    gap: 12,
    padding: 18,
  },
  historyHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 8,
  },
  historyTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  historyMeta: {
    fontSize: 12,
    fontWeight: '600',
  },
  emptyText: {
    fontSize: 13,
    lineHeight: 19,
  },
  sessionList: {
    gap: 8,
  },
  sessionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: themeTokens.radius.tile,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 10,
  },
  sessionInfo: {
    flex: 1,
    gap: 2,
  },
  sessionTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  sessionSub: {
    fontSize: 12,
    fontWeight: '500',
  },
  deleteSessionBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(18, 22, 16, 0.56)',
    justifyContent: 'flex-end',
    padding: 16,
  },
  modalSheet: {
    maxHeight: '70%',
    borderRadius: themeTokens.radius.card,
    borderWidth: 1,
    padding: 18,
    gap: 12,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  modalCloseBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalList: {
    maxHeight: 360,
  },
  modalOption: {
    minHeight: themeTokens.touchTargetMin,
    borderRadius: themeTokens.radius.tile,
    paddingHorizontal: 14,
    justifyContent: 'center',
    marginBottom: 8,
  },
  modalOptionText: {
    fontSize: 14,
    fontWeight: '600',
  },
});
