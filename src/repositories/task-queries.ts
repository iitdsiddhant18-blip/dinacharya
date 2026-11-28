import { and, asc, desc, eq, isNotNull, isNull } from 'drizzle-orm';
import { db } from '@/db/client';
import { checklistItems, habits, projects, tags, tasks, taskTags } from '@/db/schema';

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
