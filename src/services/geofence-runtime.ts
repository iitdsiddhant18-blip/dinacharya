import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';
import { locationRepo, taskRepo } from '@/repositories';
import { expoNotificationDriver } from '@/services/expo-notification-driver';
import {
  buildActiveGeofenceRegions,
  dispatchGeofenceTransition,
  type GeofenceTransitionType,
  type GeofenceTriggerMode,
} from '@/services/geofence-service';

export const BACKGROUND_GEOFENCE_TASK = 'DINACHARYA_BACKGROUND_GEOFENCE_TASK';

const cooldownTracker = new Map<string, number>();
let geofenceRuntimeInitialized = false;

export interface GeofenceRuntimeStatus {
  foregroundGranted: boolean;
  backgroundGranted: boolean;
  activeRegionCount: number;
  isRunning: boolean;
}

export function initGeofenceRuntime(): void {
  if (geofenceRuntimeInitialized || Platform.OS === 'web') {
    return;
  }
  geofenceRuntimeInitialized = true;

  if (!TaskManager.isTaskDefined(BACKGROUND_GEOFENCE_TASK)) {
    TaskManager.defineTask(BACKGROUND_GEOFENCE_TASK, async ({ data, error }) => {
      if (error || !data) {
        return;
      }

      const payload = data as {
        eventType?: Location.GeofencingEventType;
        region?: Location.LocationRegion;
      };

      const identifier = payload.region?.identifier;
      if (!identifier) {
        return;
      }

      const transition: GeofenceTransitionType | null =
        payload.eventType === Location.GeofencingEventType.Enter
          ? 'enter'
          : payload.eventType === Location.GeofencingEventType.Exit
            ? 'exit'
            : null;
      if (!transition) {
        return;
      }

      try {
        const location = locationRepo.getById(identifier);
        if (!location) {
          return;
        }

        const notifStatus = await expoNotificationDriver.getPermissionStatus();
        if (notifStatus !== 'granted') {
          return;
        }

        const triggerMode = locationRepo.getTriggerMode(location.id);
        const activeTasks = taskRepo.listAllActive();

        await dispatchGeofenceTransition({
          location,
          transition,
          triggerMode,
          tasks: activeTasks,
          driver: expoNotificationDriver,
          cooldownTracker,
        });
      } catch {
        // Never crash background TaskManager runner
      }
    });
  }
}

function buildTriggerModeMap(): Map<string, GeofenceTriggerMode> {
  const map = new Map<string, GeofenceTriggerMode>();
  for (const loc of locationRepo.listActive()) {
    map.set(loc.id, locationRepo.getTriggerMode(loc.id));
  }
  return map;
}

export const geofenceRuntime = {
  async getStatus(): Promise<GeofenceRuntimeStatus> {
    const locations = locationRepo.listActive();
    const activeTasks = taskRepo.listAllActive();
    const activeRegions = buildActiveGeofenceRegions(
      locations,
      activeTasks,
      buildTriggerModeMap()
    );

    if (Platform.OS === 'web') {
      return {
        foregroundGranted: false,
        backgroundGranted: false,
        activeRegionCount: activeRegions.length,
        isRunning: false,
      };
    }

    try {
      const [fg, bg, isRunning] = await Promise.all([
        Location.getForegroundPermissionsAsync(),
        Location.getBackgroundPermissionsAsync(),
        Location.hasStartedGeofencingAsync(BACKGROUND_GEOFENCE_TASK),
      ]);
      return {
        foregroundGranted: fg.granted,
        backgroundGranted: bg.granted,
        activeRegionCount: activeRegions.length,
        isRunning,
      };
    } catch {
      return {
        foregroundGranted: false,
        backgroundGranted: false,
        activeRegionCount: activeRegions.length,
        isRunning: false,
      };
    }
  },

  async requestPermissions(): Promise<{
    foregroundGranted: boolean;
    backgroundGranted: boolean;
  }> {
    if (Platform.OS === 'web') {
      return { foregroundGranted: false, backgroundGranted: false };
    }

    try {
      const fg = await Location.requestForegroundPermissionsAsync();
      if (!fg.granted) {
        return { foregroundGranted: false, backgroundGranted: false };
      }

      const bg = await Location.requestBackgroundPermissionsAsync();
      if (bg.granted) {
        await this.syncGeofences();
      }
      return { foregroundGranted: true, backgroundGranted: bg.granted };
    } catch {
      return { foregroundGranted: false, backgroundGranted: false };
    }
  },

  async syncGeofences(): Promise<{ activeRegions: number; started: boolean }> {
    if (Platform.OS === 'web') {
      return { activeRegions: 0, started: false };
    }

    try {
      const bgPerm = await Location.getBackgroundPermissionsAsync();
      const isRunning = await Location.hasStartedGeofencingAsync(
        BACKGROUND_GEOFENCE_TASK
      );

      if (!bgPerm.granted) {
        if (isRunning) {
          await Location.stopGeofencingAsync(BACKGROUND_GEOFENCE_TASK);
        }
        return { activeRegions: 0, started: false };
      }

      const locations = locationRepo.listActive();
      const activeTasks = taskRepo.listAllActive();
      const regions = buildActiveGeofenceRegions(
        locations,
        activeTasks,
        buildTriggerModeMap()
      );

      if (regions.length === 0) {
        if (isRunning) {
          await Location.stopGeofencingAsync(BACKGROUND_GEOFENCE_TASK);
        }
        return { activeRegions: 0, started: false };
      }

      await Location.startGeofencingAsync(BACKGROUND_GEOFENCE_TASK, regions);
      return { activeRegions: regions.length, started: true };
    } catch {
      return { activeRegions: 0, started: false };
    }
  },

  async captureCurrentCoordinates(): Promise<{
    latitude: number;
    longitude: number;
  } | null> {
    if (Platform.OS === 'web') {
      return null;
    }

    const fg = await Location.requestForegroundPermissionsAsync();
    if (!fg.granted) {
      return null;
    }

    const servicesEnabled = await Location.hasServicesEnabledAsync();
    if (!servicesEnabled) {
      throw new Error('Location services (GPS) are turned off on this device.');
    }

    const position = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    }).catch(async () => Location.getLastKnownPositionAsync());

    if (!position) {
      throw new Error('Unable to obtain a GPS fix right now.');
    }

    return {
      latitude: position.coords.latitude,
      longitude: position.coords.longitude,
    };
  },
};
