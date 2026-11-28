import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { useMemo } from 'react';
import type {
  ChecklistItemRecord,
  ProjectRecord,
  TagRecord,
  TaskRecord,
} from '@/db/types';
import { taskQueries } from '@/repositories';

export interface TaskBadges {
  project: ProjectRecord | undefined;
  tags: TagRecord[];
  subtaskDone: number;
  subtaskTotal: number;
  checklistDone: number;
  checklistTotal: number;
}

export function useProjects() {
  const { data: active = [] } = useLiveQuery(taskQueries.activeProjects());
  const { data: archived = [] } = useLiveQuery(taskQueries.archivedProjects());
  const { data: allTasks = [] } = useLiveQuery(taskQueries.allActiveTasks());

  const openCountByProject = useMemo(() => {
    const counts = new Map<string, number>();
    for (const task of allTasks) {
      if (task.parentId === null && task.status === 'todo') {
        counts.set(task.projectId, (counts.get(task.projectId) ?? 0) + 1);
      }
    }
    return counts;
  }, [allTasks]);

  return { active, archived, openCountByProject };
}

export function useProjectById(projectId: string | undefined) {
  const safeId = projectId ?? '';
  const { data = [] } = useLiveQuery(taskQueries.projectById(safeId), [safeId]);
  return safeId ? data[0] : undefined;
}

export function useTags() {
  const { data: tags = [] } = useLiveQuery(taskQueries.activeTags());
  return tags;
}

export function useProjectTasks(projectId: string | undefined) {
  const safeId = projectId ?? '';
  const { data: allTasks = [] } = useLiveQuery(taskQueries.allActiveTasks());

  return useMemo(() => {
    if (!safeId) {
      return { pinned: [] as TaskRecord[], unpinned: [] as TaskRecord[], completed: [] as TaskRecord[] };
    }

    const projectTopLevel = allTasks.filter(
      (t) => t.projectId === safeId && t.parentId === null
    );

    const pinned = projectTopLevel
      .filter((t) => t.status === 'todo' && t.isPinned)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt - b.createdAt);

    const unpinned = projectTopLevel
      .filter((t) => t.status === 'todo' && !t.isPinned)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt - b.createdAt);

    const completed = projectTopLevel
      .filter((t) => t.status === 'done')
      .sort((a, b) => (b.completedAt ?? b.updatedAt) - (a.completedAt ?? a.updatedAt));

    return { pinned, unpinned, completed };
  }, [allTasks, safeId]);
}

export function useTaskDetailRelations(taskId: string | undefined) {
  const safeId = taskId ?? '';
  const { data: subtasks = [] } = useLiveQuery(
    taskQueries.subtasksByParent(safeId),
    [safeId]
  );
  const { data: checklist = [] } = useLiveQuery(
    taskQueries.checklistItemsByTask(safeId),
    [safeId]
  );
  const { data: allTags = [] } = useLiveQuery(taskQueries.activeTags());
  const { data: allTaskTags = [] } = useLiveQuery(taskQueries.allTaskTags());

  return useMemo(() => {
    const tagById = new Map<string, TagRecord>(allTags.map((t) => [t.id, t]));
    const taskTagList: TagRecord[] = [];
    if (safeId) {
      for (const link of allTaskTags) {
        if (link.taskId === safeId) {
          const found = tagById.get(link.tagId);
          if (found) taskTagList.push(found);
        }
      }
    }

    let subtaskDone = 0;
    for (const s of subtasks) {
      if (s.status === 'done') subtaskDone++;
    }

    let checklistDone = 0;
    for (const c of checklist) {
      if (c.isDone) checklistDone++;
    }

    return {
      subtasks: safeId ? subtasks : ([] as TaskRecord[]),
      checklist: safeId ? checklist : ([] as ChecklistItemRecord[]),
      tags: taskTagList,
      subtaskProgress: {
        done: subtaskDone,
        total: safeId ? subtasks.length : 0,
      },
      checklistProgress: {
        done: checklistDone,
        total: safeId ? checklist.length : 0,
      },
    };
  }, [safeId, subtasks, checklist, allTags, allTaskTags]);
}

export function useTaskBadgesMap(): Map<string, TaskBadges> {
  const { data: allTasks = [] } = useLiveQuery(taskQueries.allActiveTasks());
  const { data: activeProjects = [] } = useLiveQuery(taskQueries.activeProjects());
  const { data: archivedProjects = [] } = useLiveQuery(taskQueries.archivedProjects());
  const { data: allTags = [] } = useLiveQuery(taskQueries.activeTags());
  const { data: allTaskTags = [] } = useLiveQuery(taskQueries.allTaskTags());
  const { data: allChecklist = [] } = useLiveQuery(taskQueries.activeChecklistItems());

  return useMemo(() => {
    const projectMap = new Map<string, ProjectRecord>();
    for (const p of activeProjects) projectMap.set(p.id, p);
    for (const p of archivedProjects) projectMap.set(p.id, p);

    const tagMap = new Map<string, TagRecord>(allTags.map((t) => [t.id, t]));
    const tagsByTask = new Map<string, TagRecord[]>();
    for (const link of allTaskTags) {
      const tag = tagMap.get(link.tagId);
      if (!tag) continue;
      const list = tagsByTask.get(link.taskId) ?? [];
      list.push(tag);
      tagsByTask.set(link.taskId, list);
    }

    const subtaskProgressByParent = new Map<string, { done: number; total: number }>();
    for (const t of allTasks) {
      if (t.parentId !== null) {
        const entry = subtaskProgressByParent.get(t.parentId) ?? { done: 0, total: 0 };
        entry.total++;
        if (t.status === 'done') entry.done++;
        subtaskProgressByParent.set(t.parentId, entry);
      }
    }

    const checklistProgressByTask = new Map<string, { done: number; total: number }>();
    for (const item of allChecklist) {
      const entry = checklistProgressByTask.get(item.taskId) ?? { done: 0, total: 0 };
      entry.total++;
      if (item.isDone) entry.done++;
      checklistProgressByTask.set(item.taskId, entry);
    }

    const result = new Map<string, TaskBadges>();
    for (const task of allTasks) {
      if (task.parentId !== null) continue;
      const sub = subtaskProgressByParent.get(task.id) ?? { done: 0, total: 0 };
      const chk = checklistProgressByTask.get(task.id) ?? { done: 0, total: 0 };
      result.set(task.id, {
        project: projectMap.get(task.projectId),
        tags: tagsByTask.get(task.id) ?? [],
        subtaskDone: sub.done,
        subtaskTotal: sub.total,
        checklistDone: chk.done,
        checklistTotal: chk.total,
      });
    }

    return result;
  }, [allTasks, activeProjects, archivedProjects, allTags, allTaskTags, allChecklist]);
}
