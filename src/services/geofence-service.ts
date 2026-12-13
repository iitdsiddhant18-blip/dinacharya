import type { LocationRecord, TaskRecord } from '@/db/types';
import {
  NOTIFICATION_CHANNELS,
  TASK_REMINDER_CATEGORY_ID,
  type NotificationDriver,
} from '@/services/notification-driver';

export const MIN_GEOFENCE_RADIUS_METERS = 50;
export const MAX_GEOFENCE_RADIUS_METERS = 5000;
export const DEFAULT_GEOFENCE_RADIUS_METERS = 150;
export const GEOFENCE_COOLDOWN_MS = 15 * 60 * 1000;

export type GeofenceTriggerMode = 'enter' | 'exit' | 'both';
export type GeofenceTransitionType = 'enter' | 'exit';

export interface GeofenceRegionSpec {
  identifier: string;
  latitude: number;
  longitude: number;
  radius: number;
  notifyOnEnter: boolean;
  notifyOnExit: boolean;
}

export interface GeofenceTriggerOutcome {
  locationId: string;
  transition: GeofenceTransitionType;
  triggeredTaskIds: string[];
  suppressedByCooldownCount: number;
}

const EARTH_RADIUS_METERS = 6_371_000;

export function validateCoordinates(latitude: number, longitude: number): void {
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
    throw new Error('Latitude must be between -90 and 90');
  }
  if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    throw new Error('Longitude must be between -180 and 180');
  }
}

export function validateGeofenceRadius(radiusMeters: number): number {
  if (
    !Number.isFinite(radiusMeters) ||
    radiusMeters < MIN_GEOFENCE_RADIUS_METERS ||
    radiusMeters > MAX_GEOFENCE_RADIUS_METERS
  ) {
    throw new Error(
      `Geofence radius must be between ${MIN_GEOFENCE_RADIUS_METERS}m and ${MAX_GEOFENCE_RADIUS_METERS}m`
    );
  }
  return Math.round(radiusMeters);
}

/**
 * Computes great-circle distance in meters between two WGS84 coordinates.
 */
export function computeHaversineMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  validateCoordinates(lat1, lon1);
  validateCoordinates(lat2, lon2);

  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const rLat1 = toRad(lat1);
  const rLat2 = toRad(lat2);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(rLat1) * Math.cos(rLat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_METERS * c;
}

export function isPointInsideGeofence(
  pointLat: number,
  pointLon: number,
  centerLat: number,
  centerLon: number,
  radiusMeters: number
): boolean {
  const validRadius = validateGeofenceRadius(radiusMeters);
  return computeHaversineMeters(pointLat, pointLon, centerLat, centerLon) <= validRadius;
}

export function buildActiveGeofenceRegions(
  locations: readonly Pick<
    LocationRecord,
    'id' | 'lat' | 'lng' | 'radiusM' | 'deletedAt'
  >[],
  activeTasks: readonly Pick<
    TaskRecord,
    'locationId' | 'status' | 'deletedAt' | 'parentId'
  >[],
  triggerModeByLocation?: ReadonlyMap<string, GeofenceTriggerMode>
): GeofenceRegionSpec[] {
  const referencedLocationIds = new Set<string>();
  for (const task of activeTasks) {
    if (
      task.deletedAt === null &&
      task.status === 'todo' &&
      task.parentId === null &&
      task.locationId
    ) {
      referencedLocationIds.add(task.locationId);
    }
  }

  const regions: GeofenceRegionSpec[] = [];
  for (const loc of locations) {
    if (loc.deletedAt !== null || !referencedLocationIds.has(loc.id)) {
      continue;
    }
    const mode = triggerModeByLocation?.get(loc.id) ?? 'enter';
    regions.push({
      identifier: loc.id,
      latitude: loc.lat,
      longitude: loc.lng,
      radius: validateGeofenceRadius(loc.radiusM),
      notifyOnEnter: mode === 'enter' || mode === 'both',
      notifyOnExit: mode === 'exit' || mode === 'both',
    });
  }

  return regions;
}

export async function dispatchGeofenceTransition(params: {
  location: Pick<LocationRecord, 'id' | 'name' | 'deletedAt'>;
  transition: GeofenceTransitionType;
  triggerMode: GeofenceTriggerMode;
  tasks: readonly TaskRecord[];
  driver: NotificationDriver;
  nowMs?: number;
  cooldownTracker?: Map<string, number>;
  cooldownMs?: number;
}): Promise<GeofenceTriggerOutcome> {
  const nowMs = params.nowMs ?? Date.now();
  const cooldownMs = params.cooldownMs ?? GEOFENCE_COOLDOWN_MS;
  const tracker = params.cooldownTracker ?? new Map<string, number>();

  if (params.location.deletedAt !== null) {
    return {
      locationId: params.location.id,
      transition: params.transition,
      triggeredTaskIds: [],
      suppressedByCooldownCount: 0,
    };
  }

  const modeMatches =
    params.triggerMode === 'both' || params.triggerMode === params.transition;
  if (!modeMatches) {
    return {
      locationId: params.location.id,
      transition: params.transition,
      triggeredTaskIds: [],
      suppressedByCooldownCount: 0,
    };
  }

  const matchingTasks = params.tasks.filter(
    (t) =>
      t.deletedAt === null &&
      t.status === 'todo' &&
      t.parentId === null &&
      t.locationId === params.location.id
  );

  const triggeredTaskIds: string[] = [];
  let suppressedByCooldownCount = 0;

  if (matchingTasks.length > 0) {
    await params.driver.ensureSetup();
  }

  const verb = params.transition === 'enter' ? 'Arrived at' : 'Leaving';

  for (const task of matchingTasks) {
    const cooldownKey = `${task.id}:${params.location.id}:${params.transition}`;
    const lastFired = tracker.get(cooldownKey);
    if (lastFired !== undefined && nowMs - lastFired < cooldownMs) {
      suppressedByCooldownCount++;
      continue;
    }

    const triggerAt = nowMs + 1000;
    await params.driver.schedule({
      title: `${verb} ${params.location.name}`,
      body: task.title,
      triggerAt,
      channelId: NOTIFICATION_CHANNELS.reminders,
      categoryIdentifier: TASK_REMINDER_CATEGORY_ID,
      data: {
        kind: 'task-reminder',
        taskId: task.id,
        triggerAt,
      },
    });

    tracker.set(cooldownKey, nowMs);
    triggeredTaskIds.push(task.id);
  }

  return {
    locationId: params.location.id,
    transition: params.transition,
    triggeredTaskIds,
    suppressedByCooldownCount,
  };
}
