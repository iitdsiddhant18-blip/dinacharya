import DateTimePicker, {
  type DateTimePickerEvent,
} from '@react-native-community/datetimepicker';
import { zodResolver } from '@hookform/resolvers/zod';
import { addDays, format } from 'date-fns';
import {
  Calendar,
  Clock3,
  Flag,
  Pin,
  Trash2,
  X,
} from 'lucide-react-native';
import React, { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { GlassCard } from '@/components/ui/GlassCard';
import { MAX_TASK_TITLE_LENGTH } from '@/repositories/task-repo';
import { themeTokens } from '@/theme/tokens';
import {
  buildDueTimestamp,
  PRIORITY_OPTIONS,
  taskFormSchema,
  type TaskFormValues,
} from '@/utils/task-form';

interface TaskFormProps {
  mode: 'create' | 'edit';
  initialValues?: Partial<TaskFormValues>;
  onSubmit: (values: TaskFormValues) => void;
  onDelete?: () => void;
}

export function TaskForm({
  mode,
  initialValues,
  onSubmit,
  onDelete,
}: TaskFormProps) {
  const [pickerMode, setPickerMode] = useState<'date' | 'time' | null>(null);

  const {
    control,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<TaskFormValues>({
    resolver: zodResolver(taskFormSchema),
    defaultValues: {
      title: initialValues?.title ?? '',
      notes: initialValues?.notes ?? '',
      priority: initialValues?.priority ?? 0,
      dueAt: initialValues?.dueAt ?? null,
      hasTime: initialValues?.hasTime ?? false,
      isPinned: initialValues?.isPinned ?? false,
    },
  });

  const dueAt = watch('dueAt');
  const hasTime = watch('hasTime');
  const priority = watch('priority');
  const isPinned = watch('isPinned');
  const titleValue = watch('title') ?? '';

  const currentDueDate = dueAt !== null ? new Date(dueAt) : new Date();

  const applyQuickDate = (target: Date | null) => {
    if (target === null) {
      setValue('dueAt', null, { shouldValidate: true });
      setValue('hasTime', false, { shouldValidate: true });
      return;
    }
    const existingTime = dueAt !== null && hasTime ? new Date(dueAt) : null;
    const nextDueAt = buildDueTimestamp(target, existingTime, hasTime);
    setValue('dueAt', nextDueAt, { shouldValidate: true });
  };

  const handlePickerChange = (event: DateTimePickerEvent, selectedDate?: Date) => {
    const activeMode = pickerMode;
    if (Platform.OS === 'android') {
      setPickerMode(null);
    }
    if (event.type !== 'set' || !selectedDate || !activeMode) {
      return;
    }

    if (activeMode === 'date') {
      const existingTime = dueAt !== null && hasTime ? new Date(dueAt) : null;
      setValue('dueAt', buildDueTimestamp(selectedDate, existingTime, hasTime), {
        shouldValidate: true,
      });
    } else {
      const baseDate = dueAt !== null ? new Date(dueAt) : new Date();
      setValue('dueAt', buildDueTimestamp(baseDate, selectedDate, true), {
        shouldValidate: true,
      });
      setValue('hasTime', true, { shouldValidate: true });
    }
  };

  const clearTime = () => {
    if (dueAt === null) return;
    setValue('dueAt', buildDueTimestamp(new Date(dueAt), null, false), {
      shouldValidate: true,
    });
    setValue('hasTime', false, { shouldValidate: true });
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.flex}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <GlassCard style={styles.sectionCard}>
          <Text style={styles.fieldLabel}>Task Title</Text>
          <Controller
            control={control}
            name="title"
            render={({ field: { onChange, onBlur, value } }) => (
              <TextInput
                accessibilityLabel="Task title"
                autoFocus={mode === 'create'}
                maxLength={MAX_TASK_TITLE_LENGTH}
                onBlur={onBlur}
                onChangeText={onChange}
                placeholder="What needs to get done?"
                placeholderTextColor={themeTokens.colors.textSecondary}
                returnKeyType="done"
                style={styles.titleInput}
                value={value}
              />
            )}
          />
          <View style={styles.helperRow}>
            {errors.title ? (
              <Text style={styles.errorText}>{errors.title.message}</Text>
            ) : (
              <Text style={styles.helperText}>Required</Text>
            )}
            <Text style={styles.helperText}>
              {titleValue.length}/{MAX_TASK_TITLE_LENGTH}
            </Text>
          </View>

          <Text style={[styles.fieldLabel, styles.spacedLabel]}>Notes</Text>
          <Controller
            control={control}
            name="notes"
            render={({ field: { onChange, onBlur, value } }) => (
              <TextInput
                accessibilityLabel="Task notes"
                multiline
                numberOfLines={4}
                onBlur={onBlur}
                onChangeText={onChange}
                placeholder="Add details, links, or checklist notes..."
                placeholderTextColor={themeTokens.colors.textSecondary}
                style={styles.notesInput}
                textAlignVertical="top"
                value={value ?? ''}
              />
            )}
          />
          {errors.notes ? (
            <Text style={styles.errorText}>{errors.notes.message}</Text>
          ) : null}
        </GlassCard>

        <GlassCard style={styles.sectionCard}>
          <Text style={styles.fieldLabel}>Schedule</Text>

          <View style={styles.chipRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="No due date"
              onPress={() => applyQuickDate(null)}
              style={[styles.chip, dueAt === null && styles.chipActive]}
            >
              <Text style={[styles.chipText, dueAt === null && styles.chipTextActive]}>
                No Date
              </Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Due today"
              onPress={() => applyQuickDate(new Date())}
              style={styles.chip}
            >
              <Text style={styles.chipText}>Today</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Due tomorrow"
              onPress={() => applyQuickDate(addDays(new Date(), 1))}
              style={styles.chip}
            >
              <Text style={styles.chipText}>Tomorrow</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Pick custom due date"
              onPress={() => setPickerMode('date')}
              style={[styles.chip, dueAt !== null && styles.chipActive]}
            >
              <Calendar
                size={14}
                strokeWidth={2}
                color={dueAt !== null ? themeTokens.colors.textOnDark : themeTokens.colors.accentPrimary}
              />
              <Text style={[styles.chipText, dueAt !== null && styles.chipTextActive]}>
                {dueAt !== null ? format(new Date(dueAt), 'dd MMM yyyy') : 'Pick Date'}
              </Text>
            </Pressable>
          </View>

          <View style={styles.timeRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Set due time"
              onPress={() => setPickerMode('time')}
              style={[styles.timeButton, hasTime && styles.chipActive]}
            >
              <Clock3
                size={16}
                strokeWidth={2}
                color={hasTime ? themeTokens.colors.textOnDark : themeTokens.colors.accentPrimary}
              />
              <Text style={[styles.chipText, hasTime && styles.chipTextActive]}>
                {hasTime && dueAt !== null
                  ? format(new Date(dueAt), 'h:mm a')
                  : 'Add Time (All-day)'}
              </Text>
            </Pressable>

            {hasTime ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Clear due time"
                onPress={clearTime}
                style={styles.clearTimeBtn}
              >
                <X size={16} color={themeTokens.colors.accentPrimary} strokeWidth={2} />
              </Pressable>
            ) : null}
          </View>

          {errors.hasTime ? (
            <Text style={styles.errorText}>{errors.hasTime.message}</Text>
          ) : null}

          {pickerMode ? (
            <View style={styles.pickerContainer}>
              <DateTimePicker
                display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                mode={pickerMode}
                onChange={handlePickerChange}
                value={currentDueDate}
              />
              {Platform.OS === 'ios' ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Done picking date or time"
                  onPress={() => setPickerMode(null)}
                  style={styles.iosDoneBtn}
                >
                  <Text style={styles.iosDoneText}>Done</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
        </GlassCard>

        <GlassCard style={styles.sectionCard}>
          <Text style={styles.fieldLabel}>Priority</Text>
          <View style={styles.chipRow}>
            {PRIORITY_OPTIONS.map((opt) => {
              const selected = priority === opt.value;
              return (
                <Pressable
                  key={opt.value}
                  accessibilityRole="radio"
                  accessibilityLabel={`Priority ${opt.label}`}
                  accessibilityState={{ selected }}
                  onPress={() => setValue('priority', opt.value, { shouldValidate: true })}
                  style={[styles.chip, selected && styles.chipActive]}
                >
                  <Flag
                    size={14}
                    strokeWidth={2.2}
                    color={selected ? themeTokens.colors.textOnDark : opt.color}
                  />
                  <Text style={[styles.chipText, selected && styles.chipTextActive]}>
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Pressable
            accessibilityRole="switch"
            accessibilityLabel={isPinned ? 'Unpin task from top' : 'Pin task to top'}
            accessibilityState={{ checked: isPinned }}
            onPress={() => setValue('isPinned', !isPinned, { shouldValidate: true })}
            style={[styles.pinToggleRow, isPinned && styles.pinToggleActive]}
          >
            <View style={styles.pinLabelGroup}>
              <Pin
                size={16}
                strokeWidth={2}
                color={isPinned ? themeTokens.colors.textOnDark : themeTokens.colors.accentPrimary}
              />
              <Text style={[styles.pinText, isPinned && styles.chipTextActive]}>
                Pin to top of Today
              </Text>
            </View>
            <Text style={[styles.pinStatus, isPinned && styles.chipTextActive]}>
              {isPinned ? 'Pinned' : 'Off'}
            </Text>
          </Pressable>
        </GlassCard>

        <View style={styles.actionsStack}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={mode === 'create' ? 'Create new task' : 'Save changes'}
            disabled={isSubmitting}
            onPress={() => {
              handleSubmit(onSubmit)();
            }}
            style={({ pressed }) => [styles.primaryBtn, pressed && styles.pressed]}
          >
            <Text style={styles.primaryBtnText}>
              {mode === 'create' ? 'Create Task' : 'Save Changes'}
            </Text>
          </Pressable>

          {mode === 'edit' && onDelete ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Delete task"
              onPress={onDelete}
              style={({ pressed }) => [styles.deleteBtn, pressed && styles.pressed]}
            >
              <Trash2 size={18} color={themeTokens.colors.danger} strokeWidth={2} />
              <Text style={styles.deleteBtnText}>Move to Trash</Text>
            </Pressable>
          ) : null}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: themeTokens.spacing.screenHorizontal,
    paddingTop: themeTokens.spacing.md,
    paddingBottom: 48,
    gap: themeTokens.spacing.lg,
  },
  sectionCard: {
    gap: 10,
  },
  fieldLabel: {
    color: themeTokens.colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  spacedLabel: {
    marginTop: 8,
  },
  titleInput: {
    backgroundColor: themeTokens.colors.surfacePure,
    borderRadius: themeTokens.radius.tile,
    paddingHorizontal: 14,
    paddingVertical: 14,
    fontSize: 16,
    fontWeight: '600',
    color: themeTokens.colors.textPrimary,
    minHeight: 50,
  },
  notesInput: {
    backgroundColor: themeTokens.colors.surfacePure,
    borderRadius: themeTokens.radius.tile,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    lineHeight: 20,
    color: themeTokens.colors.textPrimary,
    minHeight: 104,
  },
  helperRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  helperText: {
    color: themeTokens.colors.textSecondary,
    fontSize: 12,
  },
  errorText: {
    color: themeTokens.colors.danger,
    fontSize: 12,
    fontWeight: '600',
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: themeTokens.colors.surfacePure,
    borderRadius: themeTokens.radius.pill,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  chipActive: {
    backgroundColor: themeTokens.colors.accentPrimary,
  },
  chipText: {
    color: themeTokens.colors.textPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
  chipTextActive: {
    color: themeTokens.colors.textOnDark,
  },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  timeButton: {
    flex: 1,
    minHeight: themeTokens.touchTargetMin,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: themeTokens.colors.surfacePure,
    borderRadius: themeTokens.radius.tile,
    paddingHorizontal: 14,
  },
  clearTimeBtn: {
    width: themeTokens.touchTargetMin,
    height: themeTokens.touchTargetMin,
    borderRadius: themeTokens.radius.tile,
    backgroundColor: themeTokens.colors.surfacePure,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickerContainer: {
    marginTop: 8,
    backgroundColor: themeTokens.colors.surfacePure,
    borderRadius: themeTokens.radius.tile,
    overflow: 'hidden',
  },
  iosDoneBtn: {
    alignItems: 'flex-end',
    padding: 12,
  },
  iosDoneText: {
    color: themeTokens.colors.accentPrimary,
    fontWeight: '600',
  },
  pinToggleRow: {
    marginTop: 6,
    minHeight: themeTokens.touchTargetMin,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: themeTokens.colors.surfacePure,
    borderRadius: themeTokens.radius.tile,
    paddingHorizontal: 14,
  },
  pinToggleActive: {
    backgroundColor: themeTokens.colors.accentSecondary,
  },
  pinLabelGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  pinText: {
    color: themeTokens.colors.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  pinStatus: {
    color: themeTokens.colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  actionsStack: {
    gap: 12,
  },
  primaryBtn: {
    minHeight: 54,
    backgroundColor: themeTokens.colors.accentPrimary,
    borderRadius: themeTokens.radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    color: themeTokens.colors.textOnDark,
    fontSize: 16,
    fontWeight: '600',
  },
  deleteBtn: {
    minHeight: themeTokens.touchTargetMin,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: themeTokens.colors.surfaceGlass,
    borderWidth: 1,
    borderColor: themeTokens.colors.glassBorder,
    borderRadius: themeTokens.radius.pill,
  },
  deleteBtnText: {
    color: themeTokens.colors.danger,
    fontSize: 14,
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.85,
  },
});
