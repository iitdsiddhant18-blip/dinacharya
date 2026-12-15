/**
 * @jest-environment node
 */
const mockListAllActive = jest.fn(() => []);
const mockGetById = jest.fn(() => undefined);
const mockToggleDone = jest.fn();
const mockSeedDefaults = jest.fn();

jest.mock('react-native', () => ({
  Platform: {
    OS: 'android',
    select: (options: Record<string, unknown>) => options.android ?? options.default,
  },
  StyleSheet: {
    create: <T,>(styles: T): T => styles,
  },
  AppRegistry: {
    registerHeadlessTask: jest.fn(),
  },
  NativeModules: {
    AndroidWidget: {
      drawWidget: jest.fn(),
      drawWidgetById: jest.fn(),
      getWidgetInfo: jest.fn(async () => []),
    },
  },
}));
jest.mock('@/db/client', () => ({ db: {} }));
jest.mock('@/db/seed', () => ({
  DEFAULT_INBOX_PROJECT_ID: 'inbox',
  seedDefaults: mockSeedDefaults,
}));
jest.mock('@/repositories', () => ({
  taskRepo: {
    listAllActive: mockListAllActive,
    getById: mockGetById,
    toggleDone: mockToggleDone,
  },
}));
jest.mock('@/services/notification-runtime', () => ({
  notificationRuntime: {
    syncTasksAfterBulkChange: jest.fn(async () => undefined),
  },
}));

import fs from 'node:fs';
import path from 'node:path';
import type React from 'react';
import type { WidgetInfo, WidgetRepresentation } from 'react-native-android-widget';
import { NOTIFICATION_CHANNELS } from '@/services/notification-driver';
import { buildTodayWidgetSnapshot } from '@/services/widget-snapshot-service';
import { handleWidgetTaskAction } from '@/services/widget-runtime';
import { renderDinacharyaTodayWidget } from '@/widgets/DinacharyaTodayWidget';

const { buildWidgetTree } = require('react-native-android-widget/lib/commonjs/api/build-widget-tree') as {
  buildWidgetTree: (el: React.JSX.Element) => {
    type: string;
    props: { backgroundColor?: string };
  };
};

function walkFiles(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else if (full.endsWith('.ts') || full.endsWith('.tsx')) out.push(full);
  }
  return out;
}

const SAMPLE_WIDGET_INFO: WidgetInfo = {
  widgetName: 'DinacharyaToday',
  widgetId: 101,
  height: 220,
  width: 320,
  screenInfo: {
    screenHeightDp: 800,
    screenWidthDp: 360,
    density: 3,
    densityDpi: 480,
    fontScale: 1,
  },
};

describe('Phase 8a: Android Widget Blank Fix & Audible Notification/Focus Sounds', () => {
  beforeEach(() => {
    mockSeedDefaults.mockReset();
    mockListAllActive.mockReset();
    mockListAllActive.mockReturnValue([]);
    mockGetById.mockReset();
    mockToggleDone.mockReset();
  });

  // 1. Happy path: package.json uses index.ts entry point registering Android widget handler
  it('configures package.json main=index.ts and registers widget handler in root index.ts', () => {
    const root = process.cwd();
    const pkg = JSON.parse(
      fs.readFileSync(path.join(root, 'package.json'), 'utf8')
    ) as { main: string };
    expect(pkg.main).toBe('index.ts');

    const indexPath = path.join(root, 'index.ts');
    expect(fs.existsSync(indexPath)).toBe(true);
    const indexSrc = fs.readFileSync(indexPath, 'utf8');
    expect(indexSrc).toContain("import 'expo-router/entry'");
    expect(indexSrc).toContain('registerWidgetTaskHandler');
  });

  // 2. Happy path: DinacharyaTodayWidget begins with 'use no memo';, uses opaque colors & builds valid widget tree
  it('starts DinacharyaTodayWidget with "use no memo", opaque backgrounds, and builds valid Android tree', () => {
    const root = process.cwd();
    const widgetSrc = fs.readFileSync(
      path.join(root, 'src', 'widgets', 'DinacharyaTodayWidget.tsx'),
      'utf8'
    );
    expect(widgetSrc.trimStart().startsWith("'use no memo';")).toBe(true);
    expect(widgetSrc).toContain('#ECE9DD');
    expect(widgetSrc).toContain('#1C2019');
    expect(widgetSrc).toContain("width: 'match_parent'");
    expect(widgetSrc).toContain("height: 'match_parent'");

    const fixedNow = new Date(2026, 11, 16, 10, 0, 0, 0).getTime();
    const snapshot = buildTodayWidgetSnapshot([], fixedNow, 5);
    const rep = renderDinacharyaTodayWidget(snapshot) as {
      light: React.JSX.Element;
      dark: React.JSX.Element;
    };

    const lightTree = buildWidgetTree(rep.light);
    const darkTree = buildWidgetTree(rep.dark);
    expect(lightTree.type).toBe('LinearLayoutWidget');
    expect(darkTree.type).toBe('LinearLayoutWidget');
    expect(lightTree.props.backgroundColor).toBeTruthy();
    expect(darkTree.props.backgroundColor).toBeTruthy();
  });

  // 3. Happy path: handleWidgetTaskAction renders non-null widget on WIDGET_ADDED, WIDGET_UPDATE, WIDGET_RESIZED
  it('renders non-null widget on WIDGET_ADDED, WIDGET_UPDATE, and WIDGET_RESIZED', async () => {
    const actions = ['WIDGET_ADDED', 'WIDGET_UPDATE', 'WIDGET_RESIZED'] as const;

    for (const widgetAction of actions) {
      const rendered: WidgetRepresentation[] = [];
      await handleWidgetTaskAction({
        widgetInfo: SAMPLE_WIDGET_INFO,
        widgetAction,
        renderWidget: (comp) => rendered.push(comp),
      });

      expect(rendered).toHaveLength(1);
      const rep = rendered[0] as { light: React.JSX.Element; dark: React.JSX.Element };
      expect(rep.light).toBeTruthy();
      expect(rep.dark).toBeTruthy();
      expect((buildWidgetTree(rep.light) as { type: string }).type).toBe(
        'LinearLayoutWidget'
      );
    }
  });

  // 4. Happy path: cold-start SQLite failure STILL falls back to rendering a visible widget cleanly
  it('still calls renderWidget with an empty fallback widget if reading tasks throws during cold start', async () => {
    mockSeedDefaults.mockImplementation(() => {
      throw new Error('Cold-start DB not initialized');
    });

    const rendered: WidgetRepresentation[] = [];
    await expect(
      handleWidgetTaskAction({
        widgetInfo: SAMPLE_WIDGET_INFO,
        widgetAction: 'WIDGET_ADDED',
        renderWidget: (comp) => rendered.push(comp),
      })
    ).resolves.toBeUndefined();

    expect(rendered).toHaveLength(1);
    const rep = rendered[0] as { light: React.JSX.Element; dark: React.JSX.Element };
    expect((buildWidgetTree(rep.light) as { type: string }).type).toBe(
      'LinearLayoutWidget'
    );
  });

  // 5. Happy path: NOTIFICATION_CHANNELS bumps Android channel IDs to v2
  it('uses fresh v2 Android notification channel IDs for reminders, focus, and summary', () => {
    expect(NOTIFICATION_CHANNELS.reminders).toBe('reminders_v2');
    expect(NOTIFICATION_CHANNELS.focus).toBe('focus_v2');
    expect(NOTIFICATION_CHANNELS.dailySummary).toBe('summary_v2');
    expect(NOTIFICATION_CHANNELS.summary).toBe('summary_v2');
  });

  // 6. Happy path: expo-notification-driver configures sound, MAX importance, vibration & channelId inside trigger
  it('configures audible notification handler, MAX Android channels, vibration & trigger channelId', () => {
    const root = process.cwd();
    const driverSrc = fs.readFileSync(
      path.join(root, 'src', 'services', 'expo-notification-driver.ts'),
      'utf8'
    );

    expect(driverSrc).toContain('shouldPlaySound: true');
    expect(driverSrc).toContain("sound: 'default'");
    expect(driverSrc).toContain('AndroidImportance.MAX');
    expect(driverSrc).toContain('enableVibrate: true');
    expect(driverSrc).toContain('AndroidNotificationVisibility.PUBLIC');
    expect(driverSrc).toContain('AndroidAudioUsage.NOTIFICATION');
    expect(driverSrc).toContain('channelId: request.channelId');
    expect(driverSrc).toContain('presentImmediate');
  });

  // 7. Happy path: notification-runtime provides ensurePermissionForInteractiveFeature and notifyFocusCompletedNow
  it('exposes ensurePermissionForInteractiveFeature and notifyFocusCompletedNow wired to focus_v2', () => {
    const root = process.cwd();
    const runtimeSrc = fs.readFileSync(
      path.join(root, 'src', 'services', 'notification-runtime.ts'),
      'utf8'
    );
    expect(runtimeSrc).toContain('ensurePermissionForInteractiveFeature');
    expect(runtimeSrc).toContain('notifyFocusCompletedNow');
    expect(runtimeSrc).toContain('NOTIFICATION_CHANNELS.focus');
  });

  // 8. Happy path: focus.tsx triggers audible notifyFocusCompletedNow on foreground completion & task forms ask permission
  it('wires foreground audible alert in focus.tsx and contextual permission requests in task forms', () => {
    const root = process.cwd();
    const focusSrc = fs.readFileSync(path.join(root, 'src', 'app', 'focus.tsx'), 'utf8');
    const newSrc = fs.readFileSync(path.join(root, 'src', 'app', 'task', 'new.tsx'), 'utf8');
    const editSrc = fs.readFileSync(path.join(root, 'src', 'app', 'task', '[id].tsx'), 'utf8');

    expect(focusSrc).toContain('notifyFocusCompletedNow');
    expect(newSrc).toContain('ensurePermissionForInteractiveFeature');
    expect(editSrc).toContain('ensurePermissionForInteractiveFeature');
  });

  // 9. Negative guardrail: DinacharyaTodayWidget contains zero React hooks and zero DB imports
  it('ensures DinacharyaTodayWidget.tsx has zero React hooks and zero direct DB imports', () => {
    const root = process.cwd();
    const widgetSrc = fs.readFileSync(
      path.join(root, 'src', 'widgets', 'DinacharyaTodayWidget.tsx'),
      'utf8'
    );
    expect(widgetSrc).not.toMatch(/\b(useState|useEffect|useMemo|useCallback)\b/);
    expect(widgetSrc).not.toMatch(/@\/db\/(client|schema)/);
  });

  // 10. Architectural guardrail: zero direct DB imports, @react-navigation/*, callback Pressable styles, or android/ dir
  it('enforces offline-first UI boundaries, static Pressable styles, and managed workflow without android/', () => {
    const root = process.cwd();
    expect(fs.existsSync(path.join(root, 'android'))).toBe(false);

    const uiFiles = [
      ...walkFiles(path.join(root, 'src', 'app')),
      ...walkFiles(path.join(root, 'src', 'components')),
    ];
    const violations: string[] = [];
    const callbackPressable: string[] = [];

    for (const file of uiFiles) {
      const content = fs.readFileSync(file, 'utf8');
      if (
        /@\/db\/(client|schema)/.test(content) ||
        content.includes('@react-navigation/')
      ) {
        violations.push(path.relative(root, file));
      }
      if (/style=\{\(\s*\{\s*pressed/.test(content)) {
        callbackPressable.push(path.relative(root, file));
      }
    }

    expect(violations).toEqual([]);
    expect(callbackPressable).toEqual([]);
  });
});
