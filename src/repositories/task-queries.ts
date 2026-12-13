import { and, asc, desc, eq, isNotNull, isNull, like, ne } from 'drizzle-orm';
import { db } from '@/db/client';
import {
  attachments,
  checklistItems,
  focusSessions,
  habitLogs,
  habits,
  locations,
  projects,
  settings,
  tags,
  tasks,
  taskTags,
} from '@/db/schema';

export const taskQueries = {
  allActiveTasks() {
    return db.select().from(tasks).where(isNull(tasks.deletedAt));
  },

  completedTasks() {
    return db
      .select()
      .from(tasks)
      .where(
        and(isNull(tasks.deletedAt), isNull(tasks.parentId), eq(tasks.status, 'done'))
      )
      .orderBy(desc(tasks.completedAt), desc(tasks.updatedAt));
  },

  taskById(id: string) {
    return db
      .select()
      .from(tasks)
      .where(and(eq(tasks.id, id), isNull(tasks.deletedAt)));
  },

  subtasksByParent(parentId: string) {
    return db
      .select()
      .from(tasks)
      .where(and(eq(tasks.parentId, parentId), isNull(tasks.deletedAt)))
      .orderBy(asc(tasks.sortOrder), asc(tasks.createdAt));
  },

  activeProjects() {
    return db
      .select()
      .from(projects)
      .where(and(isNull(projects.deletedAt), eq(projects.isArchived, false)))
      .orderBy(asc(projects.sortOrder), asc(projects.createdAt));
  },

  archivedProjects() {
    return db
      .select()
      .from(projects)
      .where(and(isNull(projects.deletedAt), eq(projects.isArchived, true)))
      .orderBy(asc(projects.sortOrder), asc(projects.createdAt));
  },

  projectById(id: string) {
    return db
      .select()
      .from(projects)
      .where(and(eq(projects.id, id), isNull(projects.deletedAt)));
  },

  activeTags() {
    return db
      .select()
      .from(tags)
      .where(isNull(tags.deletedAt))
      .orderBy(asc(tags.name), asc(tags.createdAt));
  },

  allTaskTags() {
    return db.select().from(taskTags);
  },

  activeChecklistItems() {
    return db
      .select()
      .from(checklistItems)
      .where(isNull(checklistItems.deletedAt))
      .orderBy(asc(checklistItems.sortOrder), asc(checklistItems.createdAt));
  },

  checklistItemsByTask(taskId: string) {
    return db
      .select()
      .from(checklistItems)
      .where(and(eq(checklistItems.taskId, taskId), isNull(checklistItems.deletedAt)))
      .orderBy(asc(checklistItems.sortOrder), asc(checklistItems.createdAt));
  },

  activeHabits() {
    return db.select().from(habits).where(isNull(habits.deletedAt));
  },

  archivedHabits() {
    return db
      .select()
      .from(habits)
      .where(and(isNull(habits.deletedAt), eq(habits.targetPerPeriod, 0)))
      .orderBy(asc(habits.createdAt), asc(habits.name));
  },

  habitById(id: string) {
    return db
      .select()
      .from(habits)
      .where(and(eq(habits.id, id), isNull(habits.deletedAt)));
  },

  allHabitLogs() {
    return db
      .select()
      .from(habitLogs)
      .where(and(isNull(habitLogs.deletedAt), ne(habitLogs.count, 0)))
      .orderBy(asc(habitLogs.date), asc(habitLogs.createdAt));
  },

  allActiveHabitLogs() {
    return this.allHabitLogs();
  },

  habitLogsByHabit(habitId: string) {
    return db
      .select()
      .from(habitLogs)
      .where(
        and(
          eq(habitLogs.habitId, habitId),
          isNull(habitLogs.deletedAt),
          ne(habitLogs.count, 0)
        )
      )
      .orderBy(asc(habitLogs.date), asc(habitLogs.createdAt));
  },

  habitMetadata() {
    return db.select().from(settings).where(like(settings.key, 'habit.meta.%'));
  },

  allFocusSessions() {
    return db
      .select()
      .from(focusSessions)
      .where(isNull(focusSessions.deletedAt))
      .orderBy(desc(focusSessions.startedAt), desc(focusSessions.createdAt));
  },

  focusSessionsByTask(taskId: string) {
    return db
      .select()
      .from(focusSessions)
      .where(
        and(eq(focusSessions.taskId, taskId), isNull(focusSessions.deletedAt))
      )
      .orderBy(desc(focusSessions.startedAt), desc(focusSessions.createdAt));
  },

  focusMetadata() {
    return db.select().from(settings).where(like(settings.key, 'focus.meta.%'));
  },

  activeLocations() {
    return db
      .select()
      .from(locations)
      .where(isNull(locations.deletedAt))
      .orderBy(asc(locations.name), asc(locations.createdAt));
  },

  locationById(id: string) {
    return db
      .select()
      .from(locations)
      .where(and(eq(locations.id, id), isNull(locations.deletedAt)));
  },

  locationMetadata() {
    return db
      .select()
      .from(settings)
      .where(like(settings.key, 'location.meta.%'));
  },

  allActiveAttachments() {
    return db
      .select()
      .from(attachments)
      .where(isNull(attachments.deletedAt))
      .orderBy(asc(attachments.createdAt), asc(attachments.name));
  },

  attachmentsByTask(taskId: string) {
    return db
      .select()
      .from(attachments)
      .where(and(eq(attachments.taskId, taskId), isNull(attachments.deletedAt)))
      .orderBy(asc(attachments.createdAt), asc(attachments.name));
  },

  trashedTasks() {
    return db
      .select({ id: tasks.id })
      .from(tasks)
      .where(isNotNull(tasks.deletedAt));
  },

  trashedTaskRecords() {
    return db
      .select()
      .from(tasks)
      .where(isNotNull(tasks.deletedAt))
      .orderBy(desc(tasks.deletedAt));
  },
};
