import { and, asc, eq, isNull } from 'drizzle-orm';
import { locations, settings, tasks } from '@/db/schema';
import type { DinacharyaDb, LocationRecord, TaskRecord } from '@/db/types';
import {
  DEFAULT_GEOFENCE_RADIUS_METERS,
  validateCoordinates,
  validateGeofenceRadius,
  type GeofenceTriggerMode,
} from '@/services/geofence-service';
import { generateId } from '@/utils/id';

export const MAX_LOCATION_NAME_LENGTH = 80;
export const LOCATION_META_KEY_PREFIX = 'location.meta.';
const VALID_TRIGGER_MODES = new Set<string>(['enter', 'exit', 'both']);

export interface LocationMeta {
  address: string | null;
  triggerMode: GeofenceTriggerMode;
}

export interface CreateLocationInput {
  id?: string;
  name: string;
  address?: string | null;
  latitude: number;
  longitude: number;
  radiusMeters?: number;
  triggerMode?: GeofenceTriggerMode;
}

export interface UpdateLocationInput {
  name?: string;
  address?: string | null;
  latitude?: number;
  longitude?: number;
  radiusMeters?: number;
  triggerMode?: GeofenceTriggerMode;
}

function getLocationMetaKey(id: string): string {
  return `${LOCATION_META_KEY_PREFIX}${id}`;
}

function validateLocationName(rawName: string): string {
  const trimmed = rawName.trim();
  if (!trimmed) {
    throw new Error('Location name cannot be empty');
  }
  if (trimmed.length > MAX_LOCATION_NAME_LENGTH) {
    throw new Error(
      `Location name cannot exceed ${MAX_LOCATION_NAME_LENGTH} characters`
    );
  }
  return trimmed;
}

function validateTriggerMode(raw: string | undefined): GeofenceTriggerMode {
  const mode = raw ?? 'enter';
  if (!VALID_TRIGGER_MODES.has(mode)) {
    throw new Error('Geofence triggerMode must be enter, exit, or both');
  }
  return mode as GeofenceTriggerMode;
}

export function parseLocationMetaValue(
  raw: string | null | undefined
): LocationMeta | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<LocationMeta>;
    const triggerMode =
      typeof parsed.triggerMode === 'string' &&
      VALID_TRIGGER_MODES.has(parsed.triggerMode)
        ? (parsed.triggerMode as GeofenceTriggerMode)
        : 'enter';
    const address =
      typeof parsed.address === 'string' && parsed.address.trim().length > 0
        ? parsed.address.trim()
        : null;
    return { address, triggerMode };
  } catch {
    return null;
  }
}

export function buildLocationMetaMap(
  rows: readonly { key: string; value: string }[]
): Map<string, LocationMeta> {
  const map = new Map<string, LocationMeta>();
  for (const row of rows) {
    if (!row.key.startsWith(LOCATION_META_KEY_PREFIX)) continue;
    const id = row.key.slice(LOCATION_META_KEY_PREFIX.length);
    const meta = parseLocationMetaValue(row.value);
    if (id && meta) {
      map.set(id, meta);
    }
  }
  return map;
}

export function createLocationRepo(db: DinacharyaDb) {
  function readMeta(id: string): LocationMeta {
    const row = db
      .select({ value: settings.value })
      .from(settings)
      .where(eq(settings.key, getLocationMetaKey(id)))
      .get();
    return parseLocationMetaValue(row?.value) ?? { address: null, triggerMode: 'enter' };
  }

  return {
    listActive(): LocationRecord[] {
      return db
        .select()
        .from(locations)
        .where(isNull(locations.deletedAt))
        .orderBy(asc(locations.name), asc(locations.createdAt))
        .all();
    },

    getById(id: string): LocationRecord | undefined {
      return db
        .select()
        .from(locations)
        .where(and(eq(locations.id, id), isNull(locations.deletedAt)))
        .get();
    },

    getMeta(id: string): LocationMeta {
      return readMeta(id);
    },

    getTriggerMode(id: string): GeofenceTriggerMode {
      return readMeta(id).triggerMode;
    },

    create(
      input: CreateLocationInput,
      nowMs: number = Date.now()
    ): LocationRecord {
      const name = validateLocationName(input.name);
      validateCoordinates(input.latitude, input.longitude);
      const radiusM = validateGeofenceRadius(
        input.radiusMeters ?? DEFAULT_GEOFENCE_RADIUS_METERS
      );
      const triggerMode = validateTriggerMode(input.triggerMode);
      const address =
        typeof input.address === 'string' && input.address.trim().length > 0
          ? input.address.trim()
          : null;

      const id = input.id ?? generateId();
      const record: LocationRecord = {
        id,
        name,
        lat: input.latitude,
        lng: input.longitude,
        radiusM,
        createdAt: nowMs,
        updatedAt: nowMs,
        deletedAt: null,
        syncState: 'dirty',
      };

      const meta: LocationMeta = { address, triggerMode };

      db.transaction((tx) => {
        tx.insert(locations).values(record).run();
        tx.insert(settings)
          .values({
            key: getLocationMetaKey(id),
            value: JSON.stringify(meta),
            updatedAt: nowMs,
          })
          .onConflictDoUpdate({
            target: settings.key,
            set: { value: JSON.stringify(meta), updatedAt: nowMs },
          })
          .run();
      });

      return record;
    },

    update(
      id: string,
      patch: UpdateLocationInput,
      nowMs: number = Date.now()
    ): LocationRecord {
      const existing = this.getById(id);
      if (!existing) {
        throw new Error(`Location not found: ${id}`);
      }

      const existingMeta = readMeta(id);
      const nextName =
        patch.name !== undefined ? validateLocationName(patch.name) : existing.name;
      const nextLat = patch.latitude !== undefined ? patch.latitude : existing.lat;
      const nextLng = patch.longitude !== undefined ? patch.longitude : existing.lng;
      validateCoordinates(nextLat, nextLng);

      const nextRadius =
        patch.radiusMeters !== undefined
          ? validateGeofenceRadius(patch.radiusMeters)
          : existing.radiusM;
      const nextTriggerMode =
        patch.triggerMode !== undefined
          ? validateTriggerMode(patch.triggerMode)
          : existingMeta.triggerMode;
      const nextAddress =
        patch.address !== undefined
          ? typeof patch.address === 'string' && patch.address.trim().length > 0
            ? patch.address.trim()
            : null
          : existingMeta.address;

      const updatedFields = {
        name: nextName,
        lat: nextLat,
        lng: nextLng,
        radiusM: nextRadius,
        updatedAt: nowMs,
        syncState: 'dirty' as const,
      };
      const nextMeta: LocationMeta = {
        address: nextAddress,
        triggerMode: nextTriggerMode,
      };

      db.transaction((tx) => {
        tx.update(locations).set(updatedFields).where(eq(locations.id, id)).run();
        tx.insert(settings)
          .values({
            key: getLocationMetaKey(id),
            value: JSON.stringify(nextMeta),
            updatedAt: nowMs,
          })
          .onConflictDoUpdate({
            target: settings.key,
            set: { value: JSON.stringify(nextMeta), updatedAt: nowMs },
          })
          .run();
      });

      return {
        ...existing,
        ...updatedFields,
      };
    },

    setTaskLocation(
      taskId: string,
      locationId: string | null,
      nowMs: number = Date.now()
    ): TaskRecord {
      const existingTask = db
        .select()
        .from(tasks)
        .where(and(eq(tasks.id, taskId), isNull(tasks.deletedAt)))
        .get();
      if (!existingTask) {
        throw new Error(`Task not found: ${taskId}`);
      }

      if (locationId !== null) {
        const existingLoc = this.getById(locationId);
        if (!existingLoc) {
          throw new Error(`Location not found: ${locationId}`);
        }
      }

      db.update(tasks)
        .set({
          locationId,
          updatedAt: nowMs,
          syncState: 'dirty',
        })
        .where(eq(tasks.id, taskId))
        .run();

      return {
        ...existingTask,
        locationId,
        updatedAt: nowMs,
        syncState: 'dirty',
      };
    },

    softDelete(id: string, nowMs: number = Date.now()): void {
      const existing = this.getById(id);
      if (!existing) {
        throw new Error(`Location not found: ${id}`);
      }

      db.transaction((tx) => {
        tx.update(tasks)
          .set({
            locationId: null,
            updatedAt: nowMs,
            syncState: 'dirty',
          })
          .where(and(eq(tasks.locationId, id), isNull(tasks.deletedAt)))
          .run();

        tx.update(locations)
          .set({
            deletedAt: nowMs,
            updatedAt: nowMs,
            syncState: 'dirty',
          })
          .where(eq(locations.id, id))
          .run();

        tx.delete(settings).where(eq(settings.key, getLocationMetaKey(id))).run();
      });
    },
  };
}
