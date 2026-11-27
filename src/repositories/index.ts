import { db } from '@/db/client';
import { createProjectRepo } from './project-repo';
import { taskQueries } from './task-queries';
import { createTaskRepo, sortTodayTasks } from './task-repo';

export const taskRepo = createTaskRepo(db);
export const projectRepo = createProjectRepo(db);

export { createProjectRepo, createTaskRepo, sortTodayTasks, taskQueries };
export type { CreateProjectInput } from './project-repo';
export type { CreateTaskInput, UpdateTaskInput } from './task-repo';
