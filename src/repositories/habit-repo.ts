import { and, asc, eq, gt, gte, isNull, lt, lte, ne } from 'drizzle-orm';
import { habitLogs, habits, settings } from '@/db/schema';
import type { DinacharyaDb, HabitLogRecord, HabitRecord } from '@/db/types';
import {
  computeHabitStreak,
  DEFAULT_WEEKLY_FREEZE_LIMIT,
  getIsoWeekRange,
  isValidDateKey,
  MAX_HABIT_NAME_LENGTH,
  parseHabitSchedule,
  serializeHabitSchedule,
  toLocalDateKey,
  type HabitLogEntry,
  type HabitScheduleSpec,
  type HabitStreakSummary,
} from '@/services/habit-service';
import { generateId } from '@/utils/id';

export const HABIT_META_KEY_PREFIX = 'habit.meta.';
const DEFAULT_HABIT_ICON = 'flame';
const HEX_COLOR_REGEX = /^#[0-9A-Fa-f]{6}$/;
const HH_MM_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

export interface HabitMeta {
  icon: string;
  reminderTime: string | null;
}

export interface CreateHabitInput {
  id?: string;
  name: string;
  color: string;
  icon: string;
  schedule: HabitScheduleSpec;
  reminderTime?: string | null; // optional HH:mm
}

export interface UpdateHabitInput {
  name?: string;
  color?: string;
  icon?: string;
  schedule?: HabitScheduleSpec;
  reminderTime?: string | null;
}

export interface ToggleCheckInResult {
  completed: boolean;
  dateKey: string;
}

function getHabitMetaKey(habitId: string): string {
  return `${HABIT_META_KEY_PREFIX}${habitId}`;
}

export function parseHabitMetaValue(raw: string | null | undefined): HabitMeta {
  if (!raw) {
    return { icon: DEFAULT_HABIT_ICON, reminderTime: null };
  }
  try {
    const parsed = JSON.parse(raw) as Partial<HabitMeta>;
    const icon =
      typeof parsed.icon === 'string' && parsed.icon.trim().length > 0
        ? parsed.icon.trim()
        : DEFAULT_HABIT_ICON;
    const reminderTime =
      typeof parsed.reminderTime === 'string' && HH_MM_REGEX.test(parsed.reminderTime)
        ? parsed.reminderTime
        : null;
    return { icon, reminderTime };
  } catch {
    return { icon: DEFAULT_HABIT_ICON, reminderTime: null };
  }
}

export function buildHabitMetaMap(
  metaRows: readonly { key: string; value: string }[]
): Map<string, HabitMeta> {
  const map = new Map<string, HabitMeta>();
  for (const row of metaRows) {
    if (!row.key.startsWith(HABIT_META_KEY_PREFIX)) continue;
    const habitId = row.key.slice(HABIT_META_KEY_PREFIX.length);
    if (habitId) {
      map.set(habitId, parseHabitMetaValue(row.value));
    }
  }
  return map;
}

export function mapHabitLogRecord(
  row: Pick<HabitLogRecord, 'date' | 'count'>
): HabitLogEntry {
  if (row.count < 0) {
    return { dateKey: row.date, status: 'freeze' };
  }
  return {
    dateKey: row.date,
    status: 'done',
    count: row.count,
  };
}

function validateHabitName(rawName: string): string {
  const trimmed = rawName.trim();
  if (!trimmed) {
    throw new Error('Habit name is required');
  }
  if (trimmed.length > MAX_HABIT_NAME_LENGTH) {
    throw new Error(`Habit name cannot exceed ${MAX_HABIT_NAME_LENGTH} characters`);
  }
  return trimmed;
}

function validateHabitColor(rawColor: string): string {
  const trimmed = rawColor.trim();
  if (!HEX_COLOR_REGEX.test(trimmed)) {
    throw new Error('Habit color must be a valid 6-digit hex color');
  }
  return trimmed;
}

function normalizeHabitIcon(rawIcon: string): string {
  const trimmed = rawIcon.trim();
  return trimmed || DEFAULT_HABIT_ICON;
}

function validateReminderTime(rawTime: string | null | undefined): string | null {
  if (rawTime === undefined || rawTime === null) {
    return null;
  }
  const trimmed = rawTime.trim();
  if (!trimmed) {
    return null;
  }
  if (!HH_MM_REGEX.test(trimmed)) {
    throw new Error('Reminder time must be in HH:mm format');
  }
  return trimmed;
}

function validateWeeklyFreezeLimit(limit: number): number {
  if (!Number.isInteger(limit) || limit < 0 || limit > 3) {
    throw new Error('Weekly freeze limit must be an integer between 0 and 3');
  }
  return limit;
}

export function createHabitRepo(db: DinacharyaDb) {
  function upsertMeta(
    tx: Pick<DinacharyaDb, 'insert'>,
    habitId: string,
    meta: HabitMeta,
    nowMs: number
  ): void {
    const key = getHabitMetaKey(habitId);
    const value = JSON.stringify(meta);
    tx.insert(settings)
      .values({ key, value, updatedAt: nowMs })
      .onConflictDoUpdate({
        target: settings.key,
        set: { value, updatedAt: nowMs },
      })
      .run();
  }

  return {
    listActive(): HabitRecord[] {
      return db
        .select()
        .from(habits)
        .where(and(isNull(habits.deletedAt), gt(habits.targetPerPeriod, 0)))
        .orderBy(asc(habits.createdAt), asc(habits.name))
        .all();
    },

    listArchived(): HabitRecord[] {
      return db
        .select()
        .from(habits)
        .where(and(isNull(habits.deletedAt), eq(habits.targetPerPeriod, 0)))
        .orderBy(asc(habits.createdAt), asc(habits.name))
        .all();
    },

    getById(id: string): HabitRecord | undefined {
      return db
        .select()
        .from(habits)
        .where(and(eq(habits.id, id), isNull(habits.deletedAt)))
        .get();
    },

    getMeta(habitId: string): HabitMeta {
      const row = db
        .select({ value: settings.value })
        .from(settings)
        .where(eq(settings.key, getHabitMetaKey(habitId)))
        .get();
      return parseHabitMetaValue(row?.value);
    },

    create(input: CreateHabitInput, nowMs: number = Date.now()): HabitRecord {
      const name = validateHabitName(input.name);
      const color = validateHabitColor(input.color);
      const icon = normalizeHabitIcon(input.icon);
      const frequency = serializeHabitSchedule(input.schedule);
      const reminderTime = validateReminderTime(input.reminderTime);
      const id = input.id ?? generateId();

      const record: HabitRecord = {
        id,
        name,
        color,
        frequency,
        targetPerPeriod: 1,
        createdAt: nowMs,
        updatedAt: nowMs,
        deletedAt: null,
        syncState: 'dirty',
      };

      db.transaction((tx) => {
        tx.insert(habits).values(record).run();
        upsertMeta(tx, id, { icon, reminderTime }, nowMs);
      });

      return record;
    },

    update(
      id: string,
      patch: UpdateHabitInput,
      nowMs: number = Date.now()
    ): HabitRecord {
      const existing = this.getById(id);
      if (!existing) {
        throw new Error(`Habit not found: ${id}`);
      }

      const nextName =
        patch.name !== undefined ? validateHabitName(patch.name) : existing.name;
      const nextColor =
        patch.color !== undefined ? validateHabitColor(patch.color) : existing.color;
      const nextFrequency =
        patch.schedule !== undefined
          ? serializeHabitSchedule(patch.schedule)
          : existing.frequency;

      const hasMetaPatch =
        patch.icon !== undefined || patch.reminderTime !== undefined;
      const currentMeta = hasMetaPatch ? this.getMeta(id) : null;
      const nextMeta: HabitMeta | null = currentMeta
        ? {
            icon:
              patch.icon !== undefined
                ? normalizeHabitIcon(patch.icon)
                : currentMeta.icon,
            reminderTime:
              patch.reminderTime !== undefined
                ? validateReminderTime(patch.reminderTime)
                : currentMeta.reminderTime,
          }
        : null;

      const updatedFields = {
        name: nextName,
        color: nextColor,
        frequency: nextFrequency,
        updatedAt: nowMs,
        syncState: 'dirty' as const,
      };

      db.transaction((tx) => {
        tx.update(habits).set(updatedFields).where(eq(habits.id, id)).run();
        if (nextMeta) {
          upsertMeta(tx, id, nextMeta, nowMs);
        }
      });

      return {
        ...existing,
        ...updatedFields,
      };
    },

    archive(id: string, nowMs: number = Date.now()): HabitRecord {
      const existing = this.getById(id);
      if (!existing) {
        throw new Error(`Habit not found: ${id}`);
      }

      const updatedFields = {
        targetPerPeriod: 0,
        updatedAt: nowMs,
        syncState: 'dirty' as const,
      };

      db.update(habits).set(updatedFields).where(eq(habits.id, id)).run();
      return {
        ...existing,
        ...updatedFields,
      };
    },

    unarchive(id: string, nowMs: number = Date.now()): HabitRecord {
      const existing = this.getById(id);
      if (!existing) {
        throw new Error(`Habit not found: ${id}`);
      }

      const updatedFields = {
        targetPerPeriod: 1,
        updatedAt: nowMs,
        syncState: 'dirty' as const,
      };

      db.update(habits).set(updatedFields).where(eq(habits.id, id)).run();
      return {
        ...existing,
        ...updatedFields,
      };
    },

    softDelete(id: string, nowMs: number = Date.now()): void {
      const existing = this.getById(id);
      if (!existing) {
        throw new Error(`Habit not found: ${id}`);
      }

      db.transaction((tx) => {
        tx.update(habits)
          .set({
            deletedAt: nowMs,
            updatedAt: nowMs,
            syncState: 'dirty',
          })
          .where(and(eq(habits.id, id), isNull(habits.deletedAt)))
          .run();

        tx.update(habitLogs)
          .set({
            deletedAt: nowMs,
            updatedAt: nowMs,
            syncState: 'dirty',
          })
          .where(and(eq(habitLogs.habitId, id), isNull(habitLogs.deletedAt)))
          .run();
      });
    },

    listLogsForHabit(habitId: string): HabitLogEntry[] {
      const existingHabit = this.getById(habitId);
      if (!existingHabit) {
        return [];
      }

      const rows = db
        .select({
          date: habitLogs.date,
          count: habitLogs.count,
        })
        .from(habitLogs)
        .where(
          and(
            eq(habitLogs.habitId, habitId),
            isNull(habitLogs.deletedAt),
            ne(habitLogs.count, 0)
          )
        )
        .orderBy(asc(habitLogs.date), asc(habitLogs.createdAt))
        .all();

      return rows.map(mapHabitLogRecord);
    },

    listAllLogs(): (HabitLogEntry & { habitId: string })[] {
      const rows = db
        .select({
          habitId: habitLogs.habitId,
          date: habitLogs.date,
          count: habitLogs.count,
        })
        .from(habitLogs)
        .innerJoin(habits, eq(habitLogs.habitId, habits.id))
        .where(
          and(
            isNull(habitLogs.deletedAt),
            isNull(habits.deletedAt),
            ne(habitLogs.count, 0)
          )
        )
        .orderBy(asc(habitLogs.date), asc(habitLogs.createdAt))
        .all();

      return rows.map((row) => ({
        habitId: row.habitId,
        ...mapHabitLogRecord(row),
      }));
    },

    toggleCheckIn(
      habitId: string,
      dateKey: string,
      nowMs: number = Date.now()
    ): ToggleCheckInResult {
      const habit = this.getById(habitId);
      if (!habit) {
        throw new Error(`Habit not found: ${habitId}`);
      }
      if (!isValidDateKey(dateKey)) {
        throw new Error(`Invalid dateKey: "${dateKey}"`);
      }

      const todayKey = toLocalDateKey(nowMs);
      if (dateKey > todayKey) {
        throw new Error('Cannot log a habit for a future date');
      }

      const activeForDate = db
        .select()
        .from(habitLogs)
        .where(
          and(
            eq(habitLogs.habitId, habitId),
            eq(habitLogs.date, dateKey),
            isNull(habitLogs.deletedAt)
          )
        )
        .all();

      const hasCompleted = activeForDate.some((row) => row.count > 0);
      if (hasCompleted) {
        db.update(habitLogs)
          .set({
            deletedAt: nowMs,
            updatedAt: nowMs,
            syncState: 'dirty',
          })
          .where(
            and(
              eq(habitLogs.habitId, habitId),
              eq(habitLogs.date, dateKey),
              isNull(habitLogs.deletedAt)
            )
          )
          .run();
        return { completed: false, dateKey };
      }

      db.transaction((tx) => {
        if (activeForDate.length > 0) {
          // Convert an active freeze log in place cleanly
          tx.update(habitLogs)
            .set({
              count: 1,
              updatedAt: nowMs,
              syncState: 'dirty',
            })
            .where(eq(habitLogs.id, activeForDate[0].id))
            .run();

          for (const extra of activeForDate.slice(1)) {
            tx.update(habitLogs)
              .set({
                deletedAt: nowMs,
                updatedAt: nowMs,
                syncState: 'dirty',
              })
              .where(eq(habitLogs.id, extra.id))
              .run();
          }
          return;
        }

        tx.insert(habitLogs)
          .values({
            id: generateId(),
            habitId,
            date: dateKey,
            count: 1,
            createdAt: nowMs,
            updatedAt: nowMs,
            deletedAt: null,
            syncState: 'dirty',
          })
          .run();
      });

      return { completed: true, dateKey };
    },

    logFreezeDay(
      habitId: string,
      dateKey: string,
      nowMs: number = Date.now(),
      weeklyFreezeLimit: number = DEFAULT_WEEKLY_FREEZE_LIMIT
    ): HabitLogEntry {
      const habit = this.getById(habitId);
      if (!habit) {
        throw new Error(`Habit not found: ${habitId}`);
      }
      if (!isValidDateKey(dateKey)) {
        throw new Error(`Invalid dateKey: "${dateKey}"`);
      }

      const limit = validateWeeklyFreezeLimit(weeklyFreezeLimit);
      const todayKey = toLocalDateKey(nowMs);
      if (dateKey > todayKey) {
        throw new Error('Cannot freeze a future date');
      }

      const activeForDate = db
        .select()
        .from(habitLogs)
        .where(
          and(
            eq(habitLogs.habitId, habitId),
            eq(habitLogs.date, dateKey),
            isNull(habitLogs.deletedAt)
          )
        )
        .all();

      if (activeForDate.some((row) => row.count > 0)) {
        throw new Error('Cannot freeze a day that is already completed');
      }

      if (activeForDate.some((row) => row.count < 0)) {
        return { dateKey, status: 'freeze' };
      }

      const { startKey, endKey } = getIsoWeekRange(dateKey);
      const weekFreezes = db
        .select({ id: habitLogs.id })
        .from(habitLogs)
        .where(
          and(
            eq(habitLogs.habitId, habitId),
            isNull(habitLogs.deletedAt),
            lt(habitLogs.count, 0),
            gte(habitLogs.date, startKey),
            lte(habitLogs.date, endKey)
          )
        )
        .all();

      if (weekFreezes.length >= limit) {
        throw new Error('Weekly freeze limit reached for this habit');
      }

      db.insert(habitLogs)
        .values({
          id: generateId(),
          habitId,
          date: dateKey,
          count: -1,
          createdAt: nowMs,
          updatedAt: nowMs,
          deletedAt: null,
          syncState: 'dirty',
        })
        .run();

      return { dateKey, status: 'freeze' };
    },

    getHabitSummary(habitId: string, referenceDateKey: string): HabitStreakSummary {
      const habit = this.getById(habitId);
      if (!habit) {
        throw new Error(`Habit not found: ${habitId}`);
      }
      const schedule = parseHabitSchedule(habit.frequency);
      const logs = this.listLogsForHabit(habitId);
      return computeHabitStreak(schedule, logs, referenceDateKey);
    },
  };
}
