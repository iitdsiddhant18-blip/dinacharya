import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { taskQueries } from '@/repositories';

export function useTrashTasks() {
  const { data: trashedTasks = [] } = useLiveQuery(taskQueries.trashedTaskRecords());
  return trashedTasks;
}
