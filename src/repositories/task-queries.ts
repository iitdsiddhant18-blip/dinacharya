import { and, desc, eq, isNotNull, isNull } from 'drizzle-orm';
import { db } from '@/db/client';
import { habits, projects, tasks } from '@/db/schema';

export const taskQueries = {
  allActiveTasks() {
    return db.select().from(tasks).where(isNull(tasks.deletedAt));
  },

  completedTasks() {
    return db
      .select()
      .from(tasks)
      .where(and(isNull(tasks.deletedAt), eq(tasks.status, 'done')))
      .orderBy(desc(tasks.completedAt), desc(tasks.updatedAt));
  },

  taskById(id: string) {
    return db
      .select()
      .from(tasks)
      .where(and(eq(tasks.id, id), isNull(tasks.deletedAt)));
  },

  activeProjects() {
    return db.select().from(projects).where(isNull(projects.deletedAt));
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
};
