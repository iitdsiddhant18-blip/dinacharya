import { db } from '@/db/client';
import { createProjectRepo } from './project-repo';
import { createTaskRepo } from './task-repo';

export const taskRepo = createTaskRepo(db);
export const projectRepo = createProjectRepo(db);

export { createProjectRepo, createTaskRepo };
export type { CreateProjectInput } from './project-repo';
export type { CreateTaskInput, UpdateTaskInput } from './task-repo';
