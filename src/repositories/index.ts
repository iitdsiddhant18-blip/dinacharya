import { db } from '@/db/client';
import { createChecklistRepo } from './checklist-repo';
import { createProjectRepo } from './project-repo';
import { createTagRepo } from './tag-repo';
import { taskQueries } from './task-queries';
import { createTaskRepo, sortTodayTasks } from './task-repo';

export const taskRepo = createTaskRepo(db);
export const projectRepo = createProjectRepo(db);
export const tagRepo = createTagRepo(db);
export const checklistRepo = createChecklistRepo(db);

export {
  createChecklistRepo,
  createProjectRepo,
  createTagRepo,
  createTaskRepo,
  sortTodayTasks,
  taskQueries,
};
export type { CreateChecklistItemInput, ProgressCounts } from './checklist-repo';
export type { CreateProjectInput, UpdateProjectInput } from './project-repo';
export type { CreateTagInput, UpdateTagInput } from './tag-repo';
export type {
  CreateTaskInput,
  ReorderResult,
  SubtaskProgress,
  UpdateTaskInput,
} from './task-repo';
