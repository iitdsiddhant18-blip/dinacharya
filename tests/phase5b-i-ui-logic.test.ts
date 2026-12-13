/**
 * @jest-environment node
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  formatAudioDuration,
  formatCoordinatesLabel,
  formatFileSize,
  formatGeofenceTriggerLabel,
} from '@/utils/phase5-ui-helpers';

function walkFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else if (full.endsWith('.ts') || full.endsWith('.tsx')) out.push(full);
  }
  return out;
}

describe('Part 5b-i: Phase 5 UI helpers, native plugin config & architectural guardrails', () => {
  // 1. Happy path: file size formatter handles bytes, KB, and MB
  it('formats byte, kilobyte, and megabyte attachment sizes cleanly', () => {
    expect(formatFileSize(512)).toBe('512 B');
    expect(formatFileSize(2048)).toBe('2.0 KB');
    expect(formatFileSize(150 * 1024)).toBe('150 KB');
    expect(formatFileSize(2.5 * 1024 * 1024)).toBe('2.5 MB');
  });

  // 2. Happy path: audio duration formatter outputs mm:ss
  it('formats audio memo durations as m:ss cleanly', () => {
    expect(formatAudioDuration(0)).toBe('0:00');
    expect(formatAudioDuration(7)).toBe('0:07');
    expect(formatAudioDuration(65)).toBe('1:05');
    expect(formatAudioDuration(125.9)).toBe('2:05');
  });

  // 3. Happy path: coordinate & geofence trigger formatters
  it('formats WGS84 coordinates and geofence trigger labels accurately', () => {
    expect(formatCoordinatesLabel(13.1357, 77.5681)).toBe(
      '13.1357° N, 77.5681° E'
    );
    expect(formatCoordinatesLabel(-33.8688, -122.4194)).toBe(
      '33.8688° S, 122.4194° W'
    );
    expect(formatGeofenceTriggerLabel('enter')).toBe('On arrive');
    expect(formatGeofenceTriggerLabel('exit')).toBe('On leave');
    expect(formatGeofenceTriggerLabel('both')).toBe('Arrive & leave');
  });

  // 4. Happy path: /locations route exists and root _layout.tsx mounts AppLockGate & geofence init
  it('verifies locations route, AppLockGate, and geofenceRuntime are wired in root _layout.tsx', () => {
    const root = process.cwd();
    const layout = fs.readFileSync(
      path.join(root, 'src', 'app', '_layout.tsx'),
      'utf8'
    );
    expect(fs.existsSync(path.join(root, 'src', 'app', 'locations.tsx'))).toBe(
      true
    );
    expect(layout).toContain('name="locations"');
    expect(layout).toContain('AppLockGate');
    expect(layout).toContain('initGeofenceRuntime');
  });

  // 5. Happy path: app.json declares all 5 new native plugins while preserving package ID & sqlite FTS
  it('verifies app.json declares all 5 Phase 5b-i plugins and preserves core Android config', () => {
    const root = process.cwd();
    const raw = fs.readFileSync(path.join(root, 'app.json'), 'utf8');
    const parsed = JSON.parse(raw) as {
      expo: { android: { package: string }; plugins: unknown[] };
    };
    const pluginNames = parsed.expo.plugins.map((entry) =>
      Array.isArray(entry) ? String(entry[0]) : String(entry)
    );

    expect(parsed.expo.android.package).toBe('com.siddharya314.dinacharya');
    expect(pluginNames).toContain('expo-sqlite');
    expect(pluginNames).toContain('expo-notifications');
    expect(pluginNames).toContain('expo-local-authentication');
    expect(pluginNames).toContain('expo-location');
    expect(pluginNames).toContain('expo-image-picker');
    expect(pluginNames).toContain('expo-audio');
    expect(pluginNames).toContain('expo-speech-recognition');
  });

  // 6. Negative guardrail: invalid/null file sizes, durations, and NaN coordinates never produce NaN strings
  it('handles null, negative, and NaN helper inputs gracefully without NaN output', () => {
    expect(formatFileSize(null)).toBe('Unknown size');
    expect(formatFileSize(0)).toBe('Unknown size');
    expect(formatFileSize(-100)).toBe('Unknown size');
    expect(formatAudioDuration(-5)).toBe('0:00');
    expect(formatAudioDuration(Number.NaN)).toBe('0:00');
    expect(formatCoordinatesLabel(Number.NaN, 77)).toBe('Invalid coordinates');
  });

  // 7. Negative guardrail: geofenceRuntime.syncGeofences never prompts blindly for location permission
  it('ensures geofenceRuntime.syncGeofences checks background permission without blindly prompting on launch', () => {
    const root = process.cwd();
    const src = fs.readFileSync(
      path.join(root, 'src', 'services', 'geofence-runtime.ts'),
      'utf8'
    );
    const syncIdx = src.indexOf('async syncGeofences');
    expect(syncIdx).toBeGreaterThan(-1);
    const syncSnippet = src.slice(syncIdx, syncIdx + 900);
    expect(syncSnippet).toContain('getBackgroundPermissionsAsync');
    expect(syncSnippet).not.toContain('requestBackgroundPermissionsAsync');
  });

  // 8. Negative guardrail: no duplicate plugin entries exist in app.json
  it('ensures app.json has no duplicate Expo config plugin entries', () => {
    const root = process.cwd();
    const parsed = JSON.parse(
      fs.readFileSync(path.join(root, 'app.json'), 'utf8')
    ) as { expo: { plugins: unknown[] } };
    const names = parsed.expo.plugins.map((entry) =>
      Array.isArray(entry) ? String(entry[0]) : String(entry)
    );
    expect(new Set(names).size).toBe(names.length);
  });

  // 9. Architectural guardrail: zero direct @/db/(client|schema) or @react-navigation/* imports in UI
  it('enforces zero direct DB imports and zero @react-navigation/* imports across src/app and src/components', () => {
    const root = process.cwd();
    const uiFiles = [
      ...walkFiles(path.join(root, 'src', 'app')),
      ...walkFiles(path.join(root, 'src', 'components')),
    ];
    const violations: string[] = [];

    for (const file of uiFiles) {
      const content = fs.readFileSync(file, 'utf8');
      if (
        /@\/db\/(client|schema)/.test(content) ||
        content.includes('@react-navigation/')
      ) {
        violations.push(path.relative(root, file));
      }
    }

    expect(violations).toEqual([]);
  });

  // 10. Architectural guardrail: zero callback-form Pressable styles across all UI files
  it('enforces zero callback-form Pressable style props across src/app and src/components', () => {
    const root = process.cwd();
    const uiFiles = [
      ...walkFiles(path.join(root, 'src', 'app')),
      ...walkFiles(path.join(root, 'src', 'components')),
    ];
    const offenders: string[] = [];

    for (const file of uiFiles) {
      const content = fs.readFileSync(file, 'utf8');
      if (/style=\{\(\s*\{\s*pressed/.test(content)) {
        offenders.push(path.relative(root, file));
      }
    }

    expect(offenders).toEqual([]);
  });
});
