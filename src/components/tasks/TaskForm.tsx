import DateTimePicker, {
  type DateTimePickerEvent,
} from '@react-native-community/datetimepicker';
import { zodResolver } from '@hookform/resolvers/zod';
import { addDays, format } from 'date-fns';
import { router } from 'expo-router';
import {
  ArrowRight,
  Calendar,
  Check,
  Clock3,
  Flag,
  MapPin,
  Pin,
  Plus,
  Tag,
  Trash2,
  X,
} from 'lucide-react-native';
import React, { useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { ProjectIcon } from '@/components/ui/ProjectIcon';
import { RecurrencePicker } from '@/components/tasks/RecurrencePicker';
import { ReminderPicker } from '@/components/tasks/ReminderPicker';
import { DEFAULT_INBOX_PROJECT_ID } from '@/db/seed';
import type { LocationRecord, ProjectRecord, TagRecord } from '@/db/types';
import { tagRepo } from '@/repositories';
import { MAX_TASK_TITLE_LENGTH } from '@/repositories/task-repo';
import { themeTokens } from '@/theme/tokens';
import { ORGANIZATION_COLOR_SWATCHES } from '@/utils/organization';
import {
  buildDueTimestamp,
  PRIORITY_OPTIONS,
  taskFormSchema,
  type TaskFormValues,
} from '@/utils/task-form';

export interface TaskFormRelations {
  projectId: string;
  tagIds: string[];
  repeatRule: string | null;
  repeatEndAt: number | null;
  reminderOffsetMin: number | null;
  locationId: string | null;
}

interface TaskFormProps {
  mode: 'create' | 'edit';
  initialValues?: Partial<TaskFormValues>;
  initialProjectId?: string;
  initialTagIds?: string[];
  initialRepeatRule?: string | null;
  initialRepeatEndAt?: number | null;
  initialReminderOffsetMin?: number | null;
  initialLocationId?: string | null;
  projects: ProjectRecord[];
  tags: TagRecord[];
  locations?: readonly LocationRecord[];
  isSubtask?: boolean;
  onSubmit: (values: TaskFormValues, relations: TaskFormRelations) => void;
  onDelete?: () => void;
  footer?: React.ReactNode;
}

export function TaskForm({
  mode,
  initialValues,
  initialProjectId = DEFAULT_INBOX_PROJECT_ID,
  initialTagIds = [],
  initialRepeatRule = null,
  initialRepeatEndAt = null,
  initialReminderOffsetMin = null,
  initialLocationId = null,
  projects,
  tags,
  locations = [],
  isSubtask = false,
  onSubmit,
  onDelete,
  footer,
}: TaskFormProps) {
  const [pickerMode, setPickerMode] = useState<'date' | 'time' | null>(null);
  const [selectedProjectId, setSelectedProjectId] = useState(initialProjectId);
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>(initialTagIds);
  const [repeatRule, setRepeatRule] = useState<string | null>(initialRepeatRule);
  const [repeatEndAt, setRepeatEndAt] = useState<number | null>(initialRepeatEndAt);
  const [reminderOffsetMin, setReminderOffsetMin] = useState<number | null>(initialReminderOffsetMin);
  const [selectedLocationId, setSelectedLocationId] = useState<string | null>(initialLocationId);
  const [showQuickTag, setShowQuickTag] = useState(false);
  const [quickTagName, setQuickTagName] = useState('');
  const [quickTagError, setQuickTagError] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    setValue,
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

  const [dueAt, hasTime, priority, isPinned, titleValue] = useWatch({
    control,
    name: ['dueAt', 'hasTime', 'priority', 'isPinned', 'title'],
  });

  const safeTitle = titleValue ?? '';
  const currentDueDate = dueAt !== null && dueAt !== undefined ? new Date(dueAt) : new Date();

  const applyQuickDate = (target: Date | null) => {
    if (target === null) {
      setValue('dueAt', null, { shouldValidate: true });
      setValue('hasTime', false, { shouldValidate: true });
      setReminderOffsetMin(null);
      return;
    }
    const existingTime = dueAt !== null && hasTime ? new Date(dueAt) : null;
    const nextDueAt = buildDueTimestamp(target, existingTime, Boolean(hasTime));
    setValue('dueAt', nextDueAt, { shouldValidate: true });
  };

  const handlePickerChange = (
    event: DateTimePickerEvent,
    selectedDate?: Date
  ) => {
    const activeMode = pickerMode;
    if (Platform.OS === 'android') {
      setPickerMode(null);
    }
    if (event.type !== 'set' || !selectedDate || !activeMode) {
      return;
    }

    if (activeMode === 'date') {
      const existingTime = dueAt !== null && hasTime ? new Date(dueAt) : null;
      setValue(
        'dueAt',
        buildDueTimestamp(selectedDate, existingTime, Boolean(hasTime)),
        { shouldValidate: true }
      );
    } else {
      const baseDate = dueAt !== null ? new Date(dueAt) : new Date();
      setValue('dueAt', buildDueTimestamp(baseDate, selectedDate, true), {
        shouldValidate: true,
      });
      setValue('hasTime', true, { shouldValidate: true });
    }
  };

  const clearTime = () => {
    if (dueAt === null || dueAt === undefined) return;
    setValue('dueAt', buildDueTimestamp(new Date(dueAt), null, false), {
      shouldValidate: true,
    });
    setValue('hasTime', false, { shouldValidate: true });
  };

  const toggleTag = (tagId: string) => {
    setSelectedTagIds((prev) =>
      prev.includes(tagId) ? prev.filter((id) => id !== tagId) : [...prev, tagId]
    );
  };

  const handleQuickCreateTag = () => {
    const trimmed = quickTagName.trim();
    if (!trimmed) return;
    try {
      setQuickTagError(null);
      const color =
        ORGANIZATION_COLOR_SWATCHES[tags.length % ORGANIZATION_COLOR_SWATCHES.length];
      const created = tagRepo.create({ name: trimmed, color });
      setSelectedTagIds((prev) => [...prev, created.id]);
      setQuickTagName('');
      setShowQuickTag(false);
    } catch (err) {
      setQuickTagError(err instanceof Error ? err.message : 'Could not create tag');
    }
  };

  const submitForm = handleSubmit((values) => {
    onSubmit(values, {
      projectId: selectedProjectId,
      tagIds: selectedTagIds,
      repeatRule,
      repeatEndAt,
      reminderOffsetMin: values.dueAt !== null && values.dueAt !== undefined ? reminderOffsetMin : null,
      locationId: isSubtask ? null : selectedLocationId,
    });
  });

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
        <View style={styles.section}>
          <Text style={styles.fieldLabel}>Task name</Text>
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
                placeholderTextColor={themeTokens.colors.inkSecondary}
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
              {safeTitle.length}/{MAX_TASK_TITLE_LENGTH}
            </Text>
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.fieldLabel}>Description</Text>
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
                placeholder="Add details, links, or notes..."
                placeholderTextColor={themeTokens.colors.inkSecondary}
                style={styles.notesInput}
                textAlignVertical="top"
                value={value}
              />
            )}
          />
          {errors.notes ? (
            <Text style={styles.errorText}>{errors.notes.message}</Text>
          ) : null}
        </View>

        {!isSubtask && projects.length > 0 ? (
          <View style={styles.section}>
            <Text style={styles.fieldLabel}>Project</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.horizontalRow}
            >
              {projects.map((project) => {
                const active = selectedProjectId === project.id;
                return (
                  <Pressable
                    key={project.id}
                    accessibilityRole="radio"
                    accessibilityLabel={`Project ${project.name}`}
                    accessibilityState={{ selected: active }}
                    onPress={() => setSelectedProjectId(project.id)}
                    style={[styles.sandPill, active && styles.pillActiveDark]}
                  >
                    <ProjectIcon
                      name={project.icon}
                      color={active ? themeTokens.colors.inkOnDark : project.color}
                      size={14}
                    />
                    <Text style={[styles.pillText, active && styles.pillTextOnDark]}>
                      {project.name}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        ) : null}

        <View style={styles.section}>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.fieldLabel}>Tags</Text>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Create a new tag"
              activeOpacity={0.8}
              onPress={() => setShowQuickTag((prev) => !prev)}
              style={styles.inlineLinkBtn}
            >
              <Plus color={themeTokens.colors.inkPrimary} size={13} strokeWidth={2.4} />
              <Text style={styles.inlineLinkText}>New tag</Text>
            </TouchableOpacity>
          </View>

          {showQuickTag ? (
            <View style={styles.quickTagRow}>
              <TextInput
                accessibilityLabel="New tag name"
                placeholder="Tag name..."
                placeholderTextColor={themeTokens.colors.inkSecondary}
                value={quickTagName}
                onChangeText={setQuickTagName}
                onSubmitEditing={handleQuickCreateTag}
                style={styles.quickTagInput}
              />
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Save new tag"
                activeOpacity={0.85}
                onPress={handleQuickCreateTag}
                style={styles.quickTagSaveBtn}
              >
                <Text style={styles.quickTagSaveText}>Add</Text>
              </TouchableOpacity>
            </View>
          ) : null}
          {quickTagError ? <Text style={styles.errorText}>{quickTagError}</Text> : null}

          <View style={styles.pillRow}>
            {tags.length === 0 ? (
              <Text style={styles.helperText}>
                No tags yet. Tap “New tag” to add one.
              </Text>
            ) : (
              tags.map((tag) => {
                const selected = selectedTagIds.includes(tag.id);
                return (
                  <Pressable
                    key={tag.id}
                    accessibilityRole="checkbox"
                    accessibilityLabel={`Tag ${tag.name}`}
                    accessibilityState={{ checked: selected }}
                    onPress={() => toggleTag(tag.id)}
                    style={[styles.sandPill, selected && styles.pillActiveDark]}
                  >
                    <Tag
                      size={13}
                      strokeWidth={2.2}
                      color={selected ? themeTokens.colors.inkOnDark : tag.color}
                    />
                    <Text style={[styles.pillText, selected && styles.pillTextOnDark]}>
                      {tag.name}
                    </Text>
                  </Pressable>
                );
              })
            )}
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.fieldLabel}>Schedule</Text>
          <View style={styles.pillRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="No due date"
              onPress={() => applyQuickDate(null)}
              style={[styles.sandPill, dueAt === null && styles.pillActiveDark]}
            >
              <Text style={[styles.pillText, dueAt === null && styles.pillTextOnDark]}>
                No Date
              </Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Due today"
              onPress={() => applyQuickDate(new Date())}
              style={styles.sandPill}
            >
              <Text style={styles.pillText}>Today</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Due tomorrow"
              onPress={() => applyQuickDate(addDays(new Date(), 1))}
              style={styles.sandPill}
            >
              <Text style={styles.pillText}>Tomorrow</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Pick custom due date"
              onPress={() => setPickerMode('date')}
              style={[styles.sandPill, dueAt !== null && styles.pillActiveDark]}
            >
              <Calendar
                size={14}
                strokeWidth={2}
                color={
                  dueAt !== null
                    ? themeTokens.colors.inkOnDark
                    : themeTokens.colors.inkPrimary
                }
              />
              <Text style={[styles.pillText, dueAt !== null && styles.pillTextOnDark]}>
                {dueAt !== null
                  ? format(new Date(dueAt), 'dd MMM yyyy')
                  : 'Pick Date'}
              </Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.fieldLabel}>Task time</Text>
          <View style={styles.timeRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Set due time"
              onPress={() => setPickerMode('time')}
              style={[styles.timePill, hasTime && styles.pillActiveOrange]}
            >
              <Clock3 color={themeTokens.colors.inkPrimary} size={16} strokeWidth={2} />
              <Text style={styles.pillText}>
                {hasTime && dueAt !== null
                  ? format(new Date(dueAt), 'h:mm a')
                  : 'All-day (Add time)'}
              </Text>
            </Pressable>

            {hasTime ? (
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Clear due time"
                activeOpacity={0.8}
                onPress={clearTime}
                style={styles.clearTimeBtn}
              >
                <X color={themeTokens.colors.inkPrimary} size={16} strokeWidth={2.2} />
              </TouchableOpacity>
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
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Done picking date or time"
                  activeOpacity={0.8}
                  onPress={() => setPickerMode(null)}
                  style={styles.iosDoneBtn}
                >
                  <Text style={styles.iosDoneText}>Done</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : null}
        </View>

        <ReminderPicker
          dueAt={dueAt ?? null}
          hasTime={Boolean(hasTime)}
          reminderOffsetMin={reminderOffsetMin}
          onChange={setReminderOffsetMin}
        />

        {!isSubtask ? (
          <RecurrencePicker
            repeatRule={repeatRule}
            repeatEndAt={repeatEndAt}
            onChange={(rule, endAt) => {
              setRepeatRule(rule);
              setRepeatEndAt(endAt);
            }}
          />
        ) : null}

        {!isSubtask ? (
          <View style={styles.section}>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.fieldLabel}>Location reminder</Text>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Manage saved locations"
                activeOpacity={0.8}
                onPress={() => router.push('/locations')}
                style={styles.inlineLinkBtn}
              >
                <MapPin color={themeTokens.colors.inkPrimary} size={13} strokeWidth={2.2} />
                <Text style={styles.inlineLinkText}>Manage</Text>
              </TouchableOpacity>
            </View>

            {locations.length === 0 ? (
              <Text style={styles.helperText}>
                No saved places yet. Tap “Manage” to add Home, Campus, or Gym.
              </Text>
            ) : (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.horizontalRow}
              >
                <Pressable
                  accessibilityRole="radio"
                  accessibilityLabel="No location trigger"
                  accessibilityState={{ selected: selectedLocationId === null }}
                  onPress={() => setSelectedLocationId(null)}
                  style={[styles.sandPill, selectedLocationId === null && styles.pillActiveDark]}
                >
                  <Text
                    style={[
                      styles.pillText,
                      selectedLocationId === null && styles.pillTextOnDark,
                    ]}
                  >
                    None
                  </Text>
                </Pressable>
                {locations.map((loc) => {
                  const active = selectedLocationId === loc.id;
                  return (
                    <Pressable
                      key={loc.id}
                      accessibilityRole="radio"
                      accessibilityLabel={`Location ${loc.name}`}
                      accessibilityState={{ selected: active }}
                      onPress={() => setSelectedLocationId(loc.id)}
                      style={[styles.sandPill, active && styles.pillActiveDark]}
                    >
                      <MapPin
                        size={13}
                        strokeWidth={2.2}
                        color={active ? themeTokens.colors.inkOnDark : themeTokens.colors.accentOrange}
                      />
                      <Text style={[styles.pillText, active && styles.pillTextOnDark]}>
                        {loc.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            )}
          </View>
        ) : null}

        <View style={styles.section}>
          <Text style={styles.fieldLabel}>Priority</Text>
          <View style={styles.pillRow}>
            {PRIORITY_OPTIONS.map((opt) => {
              const selected = priority === opt.value;
              const isHighSelected = selected && opt.value === 3;
              return (
                <Pressable
                  key={opt.value}
                  accessibilityRole="radio"
                  accessibilityLabel={`Priority ${opt.label}`}
                  accessibilityState={{ selected }}
                  onPress={() =>
                    setValue('priority', opt.value, { shouldValidate: true })
                  }
                  style={[
                    styles.sandPill,
                    selected &&
                      (isHighSelected
                        ? styles.pillActiveOrange
                        : styles.pillActiveDark),
                  ]}
                >
                  <Flag
                    size={14}
                    strokeWidth={2.2}
                    color={
                      selected
                        ? isHighSelected
                          ? themeTokens.colors.inkPrimary
                          : themeTokens.colors.inkOnDark
                        : opt.color
                    }
                  />
                  <Text
                    style={[
                      styles.pillText,
                      selected && !isHighSelected && styles.pillTextOnDark,
                    ]}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={styles.section}>
          <Pressable
            accessibilityRole="switch"
            accessibilityLabel={isPinned ? 'Unpin task from top' : 'Pin task to top'}
            accessibilityState={{ checked: Boolean(isPinned) }}
            onPress={() =>
              setValue('isPinned', !isPinned, { shouldValidate: true })
            }
            style={[styles.pinRow, isPinned && styles.pillActiveDark]}
          >
            <View style={styles.pinLabelGroup}>
              <Pin
                size={16}
                strokeWidth={2}
                color={isPinned ? themeTokens.colors.inkOnDark : themeTokens.colors.inkPrimary}
              />
              <Text style={[styles.pillText, isPinned && styles.pillTextOnDark]}>
                Pin to top of Today
              </Text>
            </View>
            <Text
              style={[
                styles.pinStateText,
                isPinned && styles.pillTextOnDark,
              ]}
            >
              {isPinned ? 'Pinned' : 'Off'}
            </Text>
          </Pressable>
        </View>

        <View style={styles.actionsStack}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={mode === 'create' ? 'Create new task' : 'Save changes'}
            activeOpacity={0.85}
            disabled={isSubmitting}
            onPress={() => {
              void submitForm();
            }}
            style={mode === 'create' ? styles.createCtaBtn : styles.saveCtaBtn}
          >
            <Text style={mode === 'create' ? styles.createCtaText : styles.saveCtaText}>
              {mode === 'create' ? 'Create Task' : 'Save Changes'}
            </Text>
            {mode === 'create' ? (
              <View style={styles.arrowBadge}>
                <ArrowRight color={themeTokens.colors.inkPrimary} size={16} strokeWidth={2.2} />
              </View>
            ) : (
              <Check color={themeTokens.colors.inkOnDark} size={18} strokeWidth={2.4} />
            )}
          </TouchableOpacity>

          {mode === 'edit' && onDelete ? (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Delete task"
              activeOpacity={0.85}
              onPress={onDelete}
              style={styles.deleteBtn}
            >
              <Trash2 color={themeTokens.colors.danger} size={17} strokeWidth={2} />
              <Text style={styles.deleteBtnText}>Move to Trash</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        {footer ? <View style={styles.footerWrap}>{footer}</View> : null}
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
    paddingTop: themeTokens.spacing.sm,
    paddingBottom: 48,
    gap: 22,
  },
  section: {
    gap: 10,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  fieldLabel: {
    color: themeTokens.colors.inkSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  inlineLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: themeTokens.colors.sandPill,
    borderRadius: themeTokens.radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  inlineLinkText: {
    color: themeTokens.colors.inkPrimary,
    fontSize: 12,
    fontWeight: '700',
  },
  quickTagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  quickTagInput: {
    flex: 1,
    minHeight: 44,
    backgroundColor: themeTokens.colors.cardCream,
    borderWidth: 1,
    borderColor: themeTokens.colors.borderWarm,
    borderRadius: themeTokens.radius.pill,
    paddingHorizontal: 14,
    color: themeTokens.colors.inkPrimary,
    fontSize: 14,
  },
  quickTagSaveBtn: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: themeTokens.radius.pill,
    backgroundColor: themeTokens.colors.accentOrange,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickTagSaveText: {
    color: themeTokens.colors.inkPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
  horizontalRow: {
    flexDirection: 'row',
    gap: 8,
  },
  titleInput: {
    backgroundColor: themeTokens.colors.cardCream,
    borderWidth: 1,
    borderColor: themeTokens.colors.borderWarm,
    borderRadius: themeTokens.radius.tile,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontFamily: themeTokens.fonts.display,
    fontSize: 22,
    fontWeight: '700',
    color: themeTokens.colors.inkPrimary,
    minHeight: 56,
  },
  notesInput: {
    backgroundColor: themeTokens.colors.cardCream,
    borderWidth: 1,
    borderColor: themeTokens.colors.borderWarm,
    borderRadius: themeTokens.radius.tile,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 14,
    lineHeight: 21,
    color: themeTokens.colors.inkPrimary,
    minHeight: 96,
  },
  helperRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  helperText: {
    color: themeTokens.colors.inkSecondary,
    fontSize: 12,
  },
  errorText: {
    color: themeTokens.colors.danger,
    fontSize: 12,
    fontWeight: '600',
  },
  pillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  sandPill: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: themeTokens.colors.sandPill,
    borderRadius: themeTokens.radius.pill,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  pillActiveDark: {
    backgroundColor: themeTokens.colors.olivePillDark,
  },
  pillActiveOrange: {
    backgroundColor: themeTokens.colors.accentOrange,
  },
  pillText: {
    color: themeTokens.colors.inkPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
  pillTextOnDark: {
    color: themeTokens.colors.inkOnDark,
  },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  timePill: {
    flex: 1,
    minHeight: themeTokens.touchTargetMin,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: themeTokens.colors.sandPill,
    borderRadius: themeTokens.radius.pill,
    paddingHorizontal: 16,
  },
  clearTimeBtn: {
    width: themeTokens.touchTargetMin,
    height: themeTokens.touchTargetMin,
    borderRadius: themeTokens.radius.pill,
    backgroundColor: themeTokens.colors.sandPill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickerContainer: {
    marginTop: 8,
    backgroundColor: themeTokens.colors.cardCream,
    borderRadius: themeTokens.radius.tile,
    borderWidth: 1,
    borderColor: themeTokens.colors.borderWarm,
    overflow: 'hidden',
  },
  iosDoneBtn: {
    alignItems: 'flex-end',
    padding: 12,
  },
  iosDoneText: {
    color: themeTokens.colors.inkPrimary,
    fontWeight: '700',
  },
  pinRow: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: themeTokens.colors.sandPill,
    borderRadius: themeTokens.radius.pill,
    paddingHorizontal: 18,
  },
  pinLabelGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  pinStateText: {
    color: themeTokens.colors.inkSecondary,
    fontSize: 12,
    fontWeight: '700',
  },
  actionsStack: {
    marginTop: 4,
    gap: 12,
  },
  createCtaBtn: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: themeTokens.colors.accentOrange,
    borderRadius: themeTokens.radius.pill,
    paddingHorizontal: 24,
  },
  createCtaText: {
    color: themeTokens.colors.inkPrimary,
    fontSize: 16,
    fontWeight: '700',
  },
  arrowBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: themeTokens.colors.inkPrimary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveCtaBtn: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: themeTokens.colors.olivePillDark,
    borderRadius: themeTokens.radius.pill,
    paddingHorizontal: 24,
  },
  saveCtaText: {
    color: themeTokens.colors.inkOnDark,
    fontSize: 16,
    fontWeight: '700',
  },
  deleteBtn: {
    minHeight: themeTokens.touchTargetMin,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: themeTokens.colors.cardCream,
    borderWidth: 1,
    borderColor: themeTokens.colors.borderWarm,
    borderRadius: themeTokens.radius.pill,
  },
  deleteBtnText: {
    color: themeTokens.colors.danger,
    fontSize: 14,
    fontWeight: '700',
  },
  footerWrap: {
    marginHorizontal: -themeTokens.spacing.screenHorizontal,
    marginTop: 8,
  },
});
