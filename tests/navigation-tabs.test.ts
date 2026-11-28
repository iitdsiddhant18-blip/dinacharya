/**
 * @jest-environment node
 */
import fs from 'node:fs';
import path from 'node:path';
import { DOCK_TABS } from '@/components/ui/tab-config';

const ROOT = process.cwd();

function walkSourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkSourceFiles(full, out);
    } else if (full.endsWith('.ts') || full.endsWith('.tsx')) {
      out.push(full);
    }
  }
  return out;
}

describe('Part 1d: Expo Router UI custom tab architecture & permanent navigation guardrails', () => {
  // 1. Happy path: 5-tab manifest matches multi-screen IA with unique names & hrefs
  it('defines all 5 unique dock tabs in the expected multi-screen order', () => {
    expect(DOCK_TABS.map((t) => t.name)).toEqual([
      'today',
      'upcoming',
      'calendar',
      'habits',
      'more',
    ]);
    const hrefs = new Set(DOCK_TABS.map((t) => String(t.href)));
    expect(hrefs.size).toBe(5);
    for (const tab of DOCK_TABS) {
      expect(tab.label.trim().length).toBeGreaterThan(0);
      expect(String(tab.href)).toBe(`/(tabs)/${tab.name}`);
      expect(tab.Icon).toBeDefined();
    }
  });

  // 2. Happy path: every dock tab maps to a real route file on disk
  it('verifies every configured dock tab corresponds to an existing screen file under src/app/(tabs)/', () => {
    for (const tab of DOCK_TABS) {
      const routeFile = path.join(ROOT, 'src', 'app', '(tabs)', `${tab.name}.tsx`);
      expect(fs.existsSync(routeFile)).toBe(true);
    }
  });

  // 3. Happy path: (tabs)/_layout.tsx uses expo-router/ui primitives cleanly
  it('wires src/app/(tabs)/_layout.tsx to expo-router/ui (Tabs, TabSlot, TabList, TabTrigger)', () => {
    const layoutSource = fs.readFileSync(
      path.join(ROOT, 'src', 'app', '(tabs)', '_layout.tsx'),
      'utf8'
    );
    expect(layoutSource).toContain("from 'expo-router/ui'");
    expect(layoutSource).toContain('<Tabs>');
    expect(layoutSource).toContain('<TabSlot/>');
    expect(layoutSource).toContain('<TabList');
    expect(layoutSource).toContain('<TabTrigger');
    expect(layoutSource).not.toContain("from 'expo-router'");
  });

  // 4. Negative guardrail: zero @react-navigation/* imports anywhere under src/
  it('enforces zero @react-navigation/* imports across the entire src/ directory', () => {
    const files = walkSourceFiles(path.join(ROOT, 'src'));
    const offenders: string[] = [];
    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      if (content.includes('@react-navigation/')) {
        offenders.push(path.relative(ROOT, file));
      }
    }
    expect(offenders).toEqual([]);
  });

  // 5. Negative guardrail: @react-navigation/bottom-tabs permanently removed from package.json
  it('ensures @react-navigation/bottom-tabs is absent from package.json dependencies', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    expect(pkg.dependencies?.['@react-navigation/bottom-tabs']).toBeUndefined();
    expect(pkg.devDependencies?.['@react-navigation/bottom-tabs']).toBeUndefined();
  });

  // 6. Negative guardrail: FloatingTabBar uses TabTrigger without legacy navigation.emit or callback styles
  it('ensures FloatingTabBar has zero navigation.emit calls and zero callback Pressable styles', () => {
    const tabBarSource = fs.readFileSync(
      path.join(ROOT, 'src', 'components', 'ui', 'FloatingTabBar.tsx'),
      'utf8'
    );
    expect(tabBarSource).toContain("from 'expo-router/ui'");
    expect(tabBarSource).toContain('<TabTrigger');
    expect(tabBarSource).not.toContain('.emit(');
    expect(tabBarSource).not.toMatch(/style=\{\(\s*\{\s*pressed/);
  });
});
