import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { settings } from '@/db/schema';
import type { DinacharyaDb } from '@/db/types';
import {
  ACCENT_COLOR_KEYS,
  THEME_MODES,
  type AccentColorKey,
  type ThemeMode,
} from '@/theme/palettes';
import { generateId } from '@/utils/id';
import {
  normalizeSearchFilter,
  smartListSchema,
  type SmartListRecord,
  type TaskSearchFilter,
} from '@/utils/search-filter';

export const WEEK_START_DAYS = ['monday', 'sunday'] as const;
export type WeekStartDay = (typeof WEEK_START_DAYS)[number];

const HH_MM_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const appPreferencesSchema = z.object({
  themeMode: z.enum(THEME_MODES),
  accentKey: z.enum(ACCENT_COLOR_KEYS),
  defaultReminderOffsetMin: z.number().int().min(0).max(1440),
  weekStartDay: z.enum(WEEK_START_DAYS),
  dailySummaryEnabled: z.boolean(),
  dailySummaryTime: z.string().regex(HH_MM_REGEX, 'Time must be in HH:mm format'),
  eveningReviewEnabled: z.boolean(),
  eveningReviewTime: z.string().regex(HH_MM_REGEX, 'Time must be in HH:mm format'),
  onboardingCompleted: z.boolean(),
});

export type AppPreferences = z.infer<typeof appPreferencesSchema>;

export const DEFAULT_APP_PREFERENCES: AppPreferences = {
  themeMode: 'system',
  accentKey: 'tangerine',
  defaultReminderOffsetMin: 15,
  weekStartDay: 'monday',
  dailySummaryEnabled: true,
  dailySummaryTime: '08:00',
  eveningReviewEnabled: false,
  eveningReviewTime: '21:00',
  onboardingCompleted: false,
};

const KEY_PREFERENCES = 'app.preferences';
const KEY_SMART_LISTS = 'app.smart_lists';

export interface CreateSmartListInput {
  id?: string;
  name: string;
  filter: Partial<TaskSearchFilter>;
}

export function createSettingsRepo(db: DinacharyaDb) {
  function getRaw(key: string): string | null {
    const row = db
      .select({ value: settings.value })
      .from(settings)
      .where(eq(settings.key, key))
      .get();
    return row?.value ?? null;
  }

  function setRaw(key: string, value: string, nowMs: number = Date.now()): void {
    db.insert(settings)
      .values({ key, value, updatedAt: nowMs })
      .onConflictDoUpdate({
        target: settings.key,
        set: { value, updatedAt: nowMs },
      })
      .run();
  }

  return {
    getRaw,
    setRaw,

    getPreferences(): AppPreferences {
      const raw = getRaw(KEY_PREFERENCES);
      if (!raw) {
        return { ...DEFAULT_APP_PREFERENCES };
      }
      try {
        const parsedJson = JSON.parse(raw) as unknown;
        const result = appPreferencesSchema.safeParse({
          ...DEFAULT_APP_PREFERENCES,
          ...(typeof parsedJson === 'object' && parsedJson !== null ? parsedJson : {}),
        });
        return result.success ? result.data : { ...DEFAULT_APP_PREFERENCES };
      } catch {
        return { ...DEFAULT_APP_PREFERENCES };
      }
    },

    updatePreferences(
      patch: Partial<AppPreferences>,
      nowMs: number = Date.now()
    ): AppPreferences {
      const current = this.getPreferences();
      const validated = appPreferencesSchema.parse({
        ...current,
        ...patch,
      });
      setRaw(KEY_PREFERENCES, JSON.stringify(validated), nowMs);
      return validated;
    },

    setThemeMode(mode: ThemeMode, nowMs: number = Date.now()): AppPreferences {
      return this.updatePreferences({ themeMode: mode }, nowMs);
    },

    setAccentKey(accentKey: AccentColorKey, nowMs: number = Date.now()): AppPreferences {
      return this.updatePreferences({ accentKey }, nowMs);
    },

    markOnboardingCompleted(
      completed: boolean = true,
      nowMs: number = Date.now()
    ): AppPreferences {
      return this.updatePreferences({ onboardingCompleted: completed }, nowMs);
    },

    listSmartLists(): SmartListRecord[] {
      const raw = getRaw(KEY_SMART_LISTS);
      if (!raw) return [];
      try {
        const parsed = JSON.parse(raw) as unknown;
        const validated = z.array(smartListSchema).safeParse(parsed);
        return validated.success ? validated.data : [];
      } catch {
        return [];
      }
    },

    saveSmartList(
      input: CreateSmartListInput,
      nowMs: number = Date.now()
    ): SmartListRecord {
      const filter = normalizeSearchFilter(input.filter);
      const record = smartListSchema.parse({
        id: input.id ?? generateId(),
        name: input.name,
        filter,
        createdAt: nowMs,
        updatedAt: nowMs,
      });

      const current = this.listSmartLists();
      const lower = record.name.toLowerCase();
      if (current.some((s) => s.id !== record.id && s.name.toLowerCase() === lower)) {
        throw new Error('A Smart List with this name already exists');
      }

      const next = [...current.filter((s) => s.id !== record.id), record];
      setRaw(KEY_SMART_LISTS, JSON.stringify(next), nowMs);
      return record;
    },

    deleteSmartList(id: string, nowMs: number = Date.now()): void {
      const current = this.listSmartLists();
      const next = current.filter((s) => s.id !== id);
      setRaw(KEY_SMART_LISTS, JSON.stringify(next), nowMs);
    },
  };
}
