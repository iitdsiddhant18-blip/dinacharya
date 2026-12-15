/**
 * @jest-environment node
 */
import fs from 'node:fs';
import path from 'node:path';

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function readPngHeader(filePath: string): { isPng: boolean; width: number; height: number } {
  const buf = fs.readFileSync(filePath);
  const isPng = buf.length >= 24 && buf.subarray(0, 8).equals(PNG_MAGIC);
  const width = isPng ? buf.readUInt32BE(16) : 0;
  const height = isPng ? buf.readUInt32BE(20) : 0;
  return { isPng, width, height };
}

describe('Phase 6a: Custom smiling notebook app icon & Warm Cream splash config', () => {
  const root = process.cwd();
  const appJsonPath = path.join(root, 'app.json');
  const appJson = JSON.parse(fs.readFileSync(appJsonPath, 'utf8')) as {
    expo: {
      icon: string;
      plugins: unknown[];
      android: {
        package: string;
        adaptiveIcon: {
          backgroundColor?: string;
          foregroundImage?: string;
          backgroundImage?: string;
          monochromeImage?: string;
        };
      };
    };
  };

  // 1. Happy path: all 3 icon & splash assets exist as true 1024x1024 PNG files
  it('verifies icon.png, android-icon-foreground.png, and splash-icon.png are valid 1024x1024 PNGs', () => {
    const assetRelPaths = [
      'assets/images/icon.png',
      'assets/images/android-icon-foreground.png',
      'assets/images/splash-icon.png',
    ];

    for (const rel of assetRelPaths) {
      const full = path.join(root, rel);
      expect(fs.existsSync(full)).toBe(true);
      const info = readPngHeader(full);
      expect(info.isPng).toBe(true);
      expect(info.width).toBe(1024);
      expect(info.height).toBe(1024);
    }
  });

  // 2. Happy path: app.json sets Warm Cream (#ECE9DD) on both adaptiveIcon and splash screen
  it('configures Warm Cream (#ECE9DD) background on Android adaptiveIcon and expo-splash-screen', () => {
    expect(appJson.expo.icon).toBe('./assets/images/icon.png');
    expect(appJson.expo.android.adaptiveIcon.backgroundColor).toBe('#ECE9DD');
    expect(appJson.expo.android.adaptiveIcon.foregroundImage).toBe(
      './assets/images/android-icon-foreground.png'
    );

    const splashEntry = appJson.expo.plugins.find(
      (p) => Array.isArray(p) && p[0] === 'expo-splash-screen'
    ) as [string, { backgroundColor?: string; image?: string; imageWidth?: number }] | undefined;

    expect(splashEntry).toBeDefined();
    expect(splashEntry?.[1].backgroundColor).toBe('#ECE9DD');
    expect(splashEntry?.[1].image).toBe('./assets/images/splash-icon.png');
    expect(splashEntry?.[1].imageWidth).toBe(180);
  });

  // 3. Happy path: Android package ID and all 13 existing Expo plugins remain intact
  it('preserves Android package ID and all existing Expo plugins with zero duplicates', () => {
    expect(appJson.expo.android.package).toBe('com.siddharya314.dinacharya');
    const pluginNames = appJson.expo.plugins.map((entry) =>
      Array.isArray(entry) ? String(entry[0]) : String(entry)
    );
    expect(pluginNames.length).toBeGreaterThanOrEqual(13);
    expect(new Set(pluginNames).size).toBe(pluginNames.length);
    expect(pluginNames).toContain('expo-sqlite');
    expect(pluginNames).toContain('expo-notifications');
    expect(pluginNames).toContain('expo-share-intent');
    expect(pluginNames).toContain('react-native-android-widget');
  });

  // 4. Negative guardrail: old starter blue hex colors are completely removed from app.json
  it('ensures old starter blue hex colors (#E6F4FE and #208AEF) are absent from app.json', () => {
    const raw = fs.readFileSync(appJsonPath, 'utf8');
    expect(raw).not.toContain('#E6F4FE');
    expect(raw).not.toContain('#208AEF');
  });

  // 5. Negative guardrail: stale starter adaptiveIcon backgroundImage & monochromeImage are removed
  it('ensures stale adaptiveIcon backgroundImage and monochromeImage references are removed', () => {
    expect(appJson.expo.android.adaptiveIcon.backgroundImage).toBeUndefined();
    expect(appJson.expo.android.adaptiveIcon.monochromeImage).toBeUndefined();
  });

  // 6. Negative guardrail: managed CNG workflow remains clean without a local android/ folder
  it('ensures no local android/ native folder was generated', () => {
    expect(fs.existsSync(path.join(root, 'android'))).toBe(false);
  });
});
