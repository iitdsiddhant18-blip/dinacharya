/**
 * @jest-environment node
 */
import fs from 'node:fs';
import path from 'node:path';
import { parseSharedContent } from '@/services/voice-share-service';
import {
  buildWidgetTaskDeepLink,
  DINACHARYA_TODAY_WIDGET_NAME,
  extractWidgetCompleteTaskId,
  normalizeExpoShareIntent,
  resolveWidgetPriorityColor,
  truncateWidgetTitle,
  WIDGET_ACTION_COMPLETE_TASK,
  WIDGET_NEW_TASK_DEEP_LINK,
} from '@/utils/share-widget-helpers';

function walkFiles(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else if (full.endsWith('.ts') || full.endsWith('.tsx')) out.push(full);
  }
  return out;
}

describe('Part 5b-ii: Android Share Sheet Intake, Home Widget helpers & architectural guardrails', () => {
  // 1. Happy path: normalizes ShareIntent payload and parses URL/metadata through parseSharedContent
  it('normalizes expo-share-intent payload and parses shared link draft', () => {
    const normalized = normalizeExpoShareIntent({
      text: 'Read release notes for Expo SDK 58 p1 tomorrow',
      webUrl: 'https://expo.dev/blog/sdk-58',
      meta: { title: 'Expo SDK 58 Release !high' },
    });

    expect(normalized).toEqual({
      text: 'Read release notes for Expo SDK 58 p1 tomorrow',
      subject: 'Expo SDK 58 Release !high',
      url: 'https://expo.dev/blog/sdk-58',
    });

    const fixedNow = new Date(2026, 11, 13, 10, 0, 0, 0).getTime();
    const draft = parseSharedContent(normalized, { referenceMs: fixedNow });
    expect(draft.isValid).toBe(true);
    expect(draft.title).toBe('Expo SDK 58 Release');
    expect(draft.priority).toBe(3);
    expect(draft.extractedUrl).toBe('https://expo.dev/blog/sdk-58');
    expect(draft.notes).toContain('https://expo.dev/blog/sdk-58');
  });

  // 2. Happy path: falls back cleanly to route params when ShareIntent is null
  it('falls back to route params when ShareIntent context has no payload', () => {
    const normalized = normalizeExpoShareIntent(null, {
      text: 'Check https://developer.android.com/guide tomorrow',
      subject: 'Android Widget Docs',
    });

    expect(normalized).toEqual({
      text: 'Check https://developer.android.com/guide tomorrow',
      subject: 'Android Widget Docs',
      url: '',
    });

    const fixedNow = new Date(2026, 11, 13, 10, 0, 0, 0).getTime();
    const draft = parseSharedContent(normalized, { referenceMs: fixedNow });
    expect(draft.isValid).toBe(true);
    expect(draft.title).toBe('Android Widget Docs');
    expect(draft.extractedUrl).toBe('https://developer.android.com/guide');
  });

  // 3. Happy path: builds exact dinacharya:// deep links for task detail & new task capture
  it('builds exact widget deep links for task rows and + add action', () => {
    expect(buildWidgetTaskDeepLink('task-42')).toBe('dinacharya://task/task-42');
    expect(WIDGET_NEW_TASK_DEEP_LINK).toBe('dinacharya://task/new');
  });

  // 4. Happy path: extracts COMPLETE_TASK payload cleanly
  it('extracts valid task ID when widget emits COMPLETE_TASK clickAction', () => {
    expect(
      extractWidgetCompleteTaskId(WIDGET_ACTION_COMPLETE_TASK, { taskId: 'task-99' })
    ).toBe('task-99');
  });

  // 5. Happy path: truncates long widget titles cleanly and resolves priority ring colors
  it('truncates oversized widget task titles and maps priority ring colors', () => {
    expect(truncateWidgetTitle('Call Amma at 6pm')).toBe('Call Amma at 6pm');

    const longTitle =
      'Prepare quarterly presentation slides and review all team feedback before Monday';
    const truncated = truncateWidgetTitle(longTitle, 42);
    expect(truncated.length).toBeLessThanOrEqual(42);
    expect(truncated.endsWith('...')).toBe(true);

    expect(resolveWidgetPriorityColor(3)).toBe('#FF5D22');
    expect(resolveWidgetPriorityColor(2)).toBe('#74B49B');
    expect(resolveWidgetPriorityColor(1)).toBe('#7D8871');
    expect(resolveWidgetPriorityColor(0)).toBe('#9CA396');
  });

  // 6. Happy path: verifies /share route, widget component, root layout wiring, and deduplicated app.json plugins
  it('verifies Part 5b-ii routes, root provider wiring, and deduplicated app.json plugins', () => {
    const root = process.cwd();
    expect(fs.existsSync(path.join(root, 'src', 'app', 'share.tsx'))).toBe(true);
    expect(
      fs.existsSync(path.join(root, 'src', 'widgets', 'DinacharyaTodayWidget.tsx'))
    ).toBe(true);

    const layoutSrc = fs.readFileSync(
      path.join(root, 'src', 'app', '_layout.tsx'),
      'utf8'
    );
    expect(layoutSrc).toContain('ShareIntentProvider');
    expect(layoutSrc).toContain('initWidgetRuntime');
    expect(layoutSrc).toContain('name="share"');

    const appJson = JSON.parse(
      fs.readFileSync(path.join(root, 'app.json'), 'utf8')
    ) as { expo: { android: { package: string }; plugins: unknown[] } };

    expect(appJson.expo.android.package).toBe('com.siddharya314.dinacharya');
    const pluginNames = appJson.expo.plugins.map((p) =>
      Array.isArray(p) ? String(p[0]) : String(p)
    );
    expect(new Set(pluginNames).size).toBe(pluginNames.length);

    const shareEntry = appJson.expo.plugins.find(
      (p) => Array.isArray(p) && p[0] === 'expo-share-intent'
    ) as [string, { androidIntentFilters?: string[] }] | undefined;
    expect(shareEntry?.[1]?.androidIntentFilters).toContain('text/*');

    const widgetEntry = appJson.expo.plugins.find(
      (p) => Array.isArray(p) && p[0] === 'react-native-android-widget'
    ) as [string, { widgets?: { name: string }[] }] | undefined;
    expect(
      widgetEntry?.[1]?.widgets?.some(
        (w) => w.name === DINACHARYA_TODAY_WIDGET_NAME
      )
    ).toBe(true);
  });

  // 7. Negative guardrail: null/empty share inputs produce empty normalized strings and invalid draft
  it('handles empty/null ShareIntent and routeParams safely', () => {
    const normalized = normalizeExpoShareIntent(null, {});
    expect(normalized).toEqual({ text: '', subject: '', url: '' });

    const draft = parseSharedContent(normalized);
    expect(draft.isValid).toBe(false);
    expect(draft.title).toBe('');
  });

  // 8. Negative guardrail: ignores unrelated widget click actions and malformed taskId payloads
  it('returns null for non-complete widget actions or malformed taskId payloads', () => {
    expect(extractWidgetCompleteTaskId('OPEN_APP', { taskId: 'task-1' })).toBeNull();
    expect(extractWidgetCompleteTaskId(undefined, { taskId: 'task-1' })).toBeNull();
    expect(
      extractWidgetCompleteTaskId(WIDGET_ACTION_COMPLETE_TASK, { taskId: 123 })
    ).toBeNull();
    expect(
      extractWidgetCompleteTaskId(WIDGET_ACTION_COMPLETE_TASK, { taskId: '   ' })
    ).toBeNull();
  });

  // 9. Architectural guardrail: zero direct @/db/(client|schema) or @react-navigation/* imports in UI/widgets
  it('enforces zero direct DB imports and zero @react-navigation/* imports across app, components & widgets', () => {
    const root = process.cwd();
    const uiFiles = [
      ...walkFiles(path.join(root, 'src', 'app')),
      ...walkFiles(path.join(root, 'src', 'components')),
      ...walkFiles(path.join(root, 'src', 'widgets')),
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

  // 10. Architectural guardrail: zero callback-form Pressable style props across app, components & widgets
  it('enforces zero callback-form Pressable style props across app, components & widgets', () => {
    const root = process.cwd();
    const uiFiles = [
      ...walkFiles(path.join(root, 'src', 'app')),
      ...walkFiles(path.join(root, 'src', 'components')),
      ...walkFiles(path.join(root, 'src', 'widgets')),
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
