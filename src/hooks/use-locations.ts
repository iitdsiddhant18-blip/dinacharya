import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { useMemo } from 'react';
import type { LocationRecord } from '@/db/types';
import {
  buildLocationMetaMap,
  taskQueries,
  type LocationMeta,
} from '@/repositories';

export interface LocationWithMeta extends LocationRecord, LocationMeta {}

export function useLocations(): LocationWithMeta[] {
  const { data: rows = [] } = useLiveQuery(taskQueries.activeLocations());
  const { data: metaRows = [] } = useLiveQuery(taskQueries.locationMetadata());

  return useMemo(() => {
    const metaMap = buildLocationMetaMap(metaRows);
    return rows.map((row) => {
      const meta = metaMap.get(row.id) ?? {
        address: null,
        triggerMode: 'enter' as const,
      };
      return {
        ...row,
        ...meta,
      };
    });
  }, [rows, metaRows]);
}

export function useLocationById(
  id: string | undefined
): LocationWithMeta | undefined {
  const safeId = id ?? '';
  const { data: rows = [] } = useLiveQuery(taskQueries.locationById(safeId), [
    safeId,
  ]);
  const { data: metaRows = [] } = useLiveQuery(taskQueries.locationMetadata());

  return useMemo(() => {
    if (!safeId || rows.length === 0) return undefined;
    const metaMap = buildLocationMetaMap(metaRows);
    const row = rows[0];
    const meta = metaMap.get(row.id) ?? {
      address: null,
      triggerMode: 'enter' as const,
    };
    return {
      ...row,
      ...meta,
    };
  }, [safeId, rows, metaRows]);
}
