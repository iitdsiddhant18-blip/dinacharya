import { db } from '@/db/client';
import { createAttachmentRepo } from './attachment-repo';
import { createChecklistRepo } from './checklist-repo';
import {
  buildFocusMetaMap,
  createFocusRepo,
  FOCUS_META_KEY_PREFIX,
  mapFocusSessionRecord,
  parseFocusMetaValue,
} from './focus-repo';
import {
  buildHabitMetaMap,
  createHabitRepo,
  HABIT_META_KEY_PREFIX,
  mapHabitLogRecord,
  parseHabitMetaValue,
} from './habit-repo';
import {
  buildLocationMetaMap,
  createLocationRepo,
  LOCATION_META_KEY_PREFIX,
  parseLocationMetaValue,
} from './location-repo';
import { createProjectRepo } from './project-repo';
import { createReminderRepo } from './reminder-repo';
import { createSearchRepo } from './search-repo';
import { createSettingsRepo } from './settings-repo';
import { createTagRepo } from './tag-repo';
import { taskQueries } from './task-queries';
import { createTaskRepo, sortTodayTasks } from './task-repo';

export const taskRepo = createTaskRepo(db);
export const projectRepo = createProjectRepo(db);
export const tagRepo = createTagRepo(db);
export const checklistRepo = createChecklistRepo(db);
export const reminderRepo = createReminderRepo(db);
export const settingsRepo = createSettingsRepo(db);
export const searchRepo = createSearchRepo(db);
export const habitRepo = createHabitRepo(db);
export const focusRepo = createFocusRepo(db);
export const locationRepo = createLocationRepo(db);
export const attachmentRepo = createAttachmentRepo(db);

export {
  buildFocusMetaMap,
  buildHabitMetaMap,
  buildLocationMetaMap,
  createAttachmentRepo,
  createChecklistRepo,
  createFocusRepo,
  createHabitRepo,
  createLocationRepo,
  createProjectRepo,
  createReminderRepo,
  createSearchRepo,
  createSettingsRepo,
  createTagRepo,
  createTaskRepo,
  FOCUS_META_KEY_PREFIX,
  HABIT_META_KEY_PREFIX,
  LOCATION_META_KEY_PREFIX,
  mapFocusSessionRecord,
  mapHabitLogRecord,
  parseFocusMetaValue,
  parseHabitMetaValue,
  parseLocationMetaValue,
  sortTodayTasks,
  taskQueries,
};
export type {
  AttachmentInputType,
  CreateAttachmentInput,
} from './attachment-repo';
export type { CreateChecklistItemInput, ProgressCounts } from './checklist-repo';
export type {
  FocusSessionMeta,
  LogFocusSessionInput,
  NormalizedFocusSession,
} from './focus-repo';
export type {
  CreateHabitInput,
  HabitMeta,
  ToggleCheckInResult,
  UpdateHabitInput,
} from './habit-repo';
export type {
  CreateLocationInput,
  LocationMeta,
  UpdateLocationInput,
} from './location-repo';
export type { CreateProjectInput, UpdateProjectInput } from './project-repo';
export type { CreateReminderInput } from './reminder-repo';
export type { SearchResult } from './search-repo';
export type {
  AppPreferences,
  CreateSmartListInput,
  WeekStartDay,
} from './settings-repo';
export type { CreateTagInput, UpdateTagInput } from './tag-repo';
export type {
  BulkCompleteResult,
  CompleteTaskResult,
  CreateTaskInput,
  PurgeTrashResult,
  ReorderResult,
  SubtaskProgress,
  UpdateTaskInput,
} from './task-repo';
