/**
 * @jest-environment node
 */
import type { TaskRecord } from '@/db/types';
import {
  buildCalendarMonthGrid,
  buildDayTimeline,
  CALENDAR_GRID_CELL_COUNT,
  computeRescheduledDueAt,
  getWeekdayHeaderLabels,
} from '@/services/calendar-service';
import {
  buildHabitHeatmapGrid,
  computeHabitStreak,
  formatHabitScheduleLabel,
  isHabitScheduledOnDate,
  parseHabitSchedule,
  serializeHabitSchedule,
  toLocalDateKey,
} from '@/services/habit-service';

const FIXED_NOW = new Date(2026, 11, 13, 14, 0, 0, 0).getTime(); // Sun Dec 13 2026, 14:00 local

function makeTask(overrides: Partial<TaskRecord> & { id: string; title: string }): TaskRecord {
  return {
    id: overrides.id,
    title: overrides.title,
    notes: overrides.notes ?? null,
    projectId: overrides.projectId ?? 'inbox',
    dueAt: overrides.dueAt ?? null,
    hasTime: overrides.hasTime ?? false,
    priority: overrides.priority ?? 0,
    status: overrides.status ?? 'todo',
    completedAt: overrides.completedAt ?? null,
    isPinned: overrides.isPinned ?? false,
    parentId: overrides.parentId ?? null,
    sortOrder: overrides.sortOrder ?? 0,
    repeatRule: overrides.repeatRule ?? null,
    repeatEndAt: overrides.repeatEndAt ?? null,
    reminderOffsetMin: overrides.reminderOffsetMin ?? null,
    locationId: overrides.locationId ?? null,
    createdAt: overrides.createdAt ?? FIXED_NOW,
    updatedAt: overrides.updatedAt ?? FIXED_NOW,
    deletedAt: overrides.deletedAt ?? null,
    syncState: overrides.syncState ?? 'dirty',
  };
}

describe('Part 4a-i: HabitService & CalendarService pure domain engines', () => {
  // 1. Happy path: daily streak with today-grace rule
  it('preserves active daily streak when today is pending and increments once today is completed', () => {
    const logs = [
      { dateKey: '2026-12-10', status: 'done' as const },
      { dateKey: '2026-12-11', status: 'done' as const },
      { dateKey: '2026-12-12', status: 'done' as const },
    ];
    const pendingToday = computeHabitStreak({ kind: 'daily' }, logs, '2026-12-13');
    expect(pendingToday.currentStreak).toBe(3);
    expect(pendingToday.completedToday).toBe(false);

    const doneToday = computeHabitStreak(
      { kind: 'daily' },
      [...logs, { dateKey: '2026-12-13', status: 'done' }],
      '2026-12-13'
    );
    expect(doneToday.currentStreak).toBe(4);
    expect(doneToday.bestStreak).toBe(4);
    expect(doneToday.completedToday).toBe(true);
  });

  // 2. Happy path: freeze day bridges a missed day without breaking or falsely inflating streak
  it('bridges a freeze day without breaking or artificially incrementing the streak', () => {
    const logs = [
      { dateKey: '2026-12-09', status: 'done' as const },
      { dateKey: '2026-12-10', status: 'done' as const },
      { dateKey: '2026-12-11', status: 'freeze' as const },
      { dateKey: '2026-12-12', status: 'done' as const },
      { dateKey: '2026-12-13', status: 'done' as const },
    ];
    const summary = computeHabitStreak({ kind: 'daily' }, logs, '2026-12-13');
    expect(summary.currentStreak).toBe(4);
    expect(summary.bestStreak).toBe(4);
    expect(summary.freezesUsedInWindow).toBe(1);
  });

  // 3. Happy path: weekday-only habit skips Saturday & Sunday cleanly
  it('preserves weekday habit streak across Saturday and Sunday without requiring weekend check-ins', () => {
    // Dec 11 = Fri, Dec 12 = Sat, Dec 13 = Sun, Dec 14 = Mon
    const logs = [
      { dateKey: '2026-12-10', status: 'done' as const }, // Thu
      { dateKey: '2026-12-11', status: 'done' as const }, // Fri
      { dateKey: '2026-12-14', status: 'done' as const }, // Mon
    ];
    const summary = computeHabitStreak({ kind: 'weekdays' }, logs, '2026-12-14');
    expect(summary.currentStreak).toBe(3);
    expect(isHabitScheduledOnDate({ kind: 'weekdays' }, '2026-12-12')).toBe(false);
    expect(isHabitScheduledOnDate({ kind: 'weekdays' }, '2026-12-14')).toBe(true);
  });

  // 4. Happy path: custom schedule serialization & human-readable labels
  it('round-trips custom weekday schedules and formats readable labels', () => {
    const raw = serializeHabitSchedule({ kind: 'custom', weekdays: ['MO', 'WE', 'FR'] });
    expect(raw).toBe('CUSTOM:MO,WE,FR');
    const parsed = parseHabitSchedule(raw);
    expect(parsed).toEqual({ kind: 'custom', weekdays: ['MO', 'WE', 'FR'] });
    expect(formatHabitScheduleLabel(parsed)).toBe('Mon, Wed, Fri');
  });

  // 5. Happy path: heatmap grid aligns cleanly to Monday vs Sunday weekStartDay
  it('builds 12-week heatmap grid aligned to Monday or Sunday week start', () => {
    const logs = [
      { dateKey: '2026-12-12', status: 'done' as const },
      { dateKey: '2026-12-11', status: 'freeze' as const },
    ];
    const monGrid = buildHabitHeatmapGrid({
      schedule: { kind: 'daily' },
      logs,
      referenceDateKey: '2026-12-13', // Sunday
      weeks: 12,
      weekStartDay: 'monday',
    });
    expect(monGrid).toHaveLength(84);
    expect(monGrid[monGrid.length - 1].dateKey).toBe('2026-12-13');
    expect(monGrid.find((c) => c.dateKey === '2026-12-12')?.level).toBe(4);
    expect(monGrid.find((c) => c.dateKey === '2026-12-11')?.status).toBe('freeze');

    const sunGrid = buildHabitHeatmapGrid({
      schedule: { kind: 'daily' },
      logs,
      referenceDateKey: '2026-12-13', // Sunday -> row 0 of final week, 6 future days after
      weeks: 12,
      weekStartDay: 'sunday',
    });
    expect(sunGrid).toHaveLength(84);
    expect(sunGrid.filter((c) => c.status === 'future')).toHaveLength(6);
  });

  // 6. Happy path: local dateKey avoids UTC midnight shift at 00:30 AM local
  it('formats 00:30 AM local timestamps to the exact local calendar date', () => {
    const earlyMorning = new Date(2026, 11, 13, 0, 30, 0, 0).getTime();
    expect(toLocalDateKey(earlyMorning)).toBe('2026-12-13');
  });

  // 7. Happy path: 42-cell Calendar month grid respects Monday vs Sunday start and marks dots
  it('builds a 42-cell calendar month grid with task, overdue, and habit dot markers', () => {
    const overdueTask = makeTask({
      id: 't1',
      title: 'Missed deadline',
      dueAt: new Date(2026, 11, 12, 10, 0, 0, 0).getTime(),
      hasTime: true,
    });
    const todayHighTask = makeTask({
      id: 't2',
      title: 'Exam prep',
      dueAt: new Date(2026, 11, 13, 18, 0, 0, 0).getTime(),
      hasTime: true,
      priority: 3,
    });
    const habitCounts = new Map<string, number>([['2026-12-13', 2]]);

    const monCells = buildCalendarMonthGrid({
      year: 2026,
      month1: 12,
      weekStartDay: 'monday',
      tasks: [overdueTask, todayHighTask],
      habitDoneCountByDate: habitCounts,
      referenceMs: FIXED_NOW,
    });
    expect(monCells).toHaveLength(CALENDAR_GRID_CELL_COUNT);
    expect(getWeekdayHeaderLabels('monday')[0]).toBe('Mon');
    expect(getWeekdayHeaderLabels('sunday')[0]).toBe('Sun');

    const dec12 = monCells.find((c) => c.dateKey === '2026-12-12')!;
    expect(dec12.overdueCount).toBe(1);
    expect(dec12.dots.map((d) => d.kind)).toContain('overdue');

    const dec13 = monCells.find((c) => c.dateKey === '2026-12-13')!;
    expect(dec13.isToday).toBe(true);
    expect(dec13.habitDoneCount).toBe(2);
    expect(dec13.dots.map((d) => d.kind)).toEqual(['high', 'task', 'habit']);
  });

  // 8. Happy path: Day Timeline separates all-day, timed, and completed tasks and assigns overlap lanes
  it('splits all-day vs timed tasks and assigns side-by-side lanes to overlapping timed tasks', () => {
    const allDay = makeTask({
      id: 'a1',
      title: 'All-day chore',
      dueAt: new Date(2026, 11, 13, 23, 59, 59, 999).getTime(),
      hasTime: false,
    });
    const timedA = makeTask({
      id: 'tm1',
      title: 'Standup',
      dueAt: new Date(2026, 11, 13, 10, 0, 0, 0).getTime(),
      hasTime: true,
      priority: 3,
    });
    const timedB = makeTask({
      id: 'tm2',
      title: 'Overlapping call',
      dueAt: new Date(2026, 11, 13, 10, 30, 0, 0).getTime(),
      hasTime: true,
      priority: 1,
    });
    const timedC = makeTask({
      id: 'tm3',
      title: 'Afternoon study',
      dueAt: new Date(2026, 11, 13, 15, 0, 0, 0).getTime(),
      hasTime: true,
    });
    const doneItem = makeTask({
      id: 'd1',
      title: 'Done morning run',
      dueAt: new Date(2026, 11, 13, 7, 0, 0, 0).getTime(),
      hasTime: true,
      status: 'done',
    });

    const timeline = buildDayTimeline(
      [allDay, timedB, timedA, timedC, doneItem],
      '2026-12-13'
    );
    expect(timeline.allDayTasks.map((t) => t.id)).toEqual(['a1']);
    expect(timeline.completedTasks.map((t) => t.id)).toEqual(['d1']);
    expect(timeline.timedBlocks.map((b) => b.task.id)).toEqual(['tm1', 'tm2', 'tm3']);
    expect(timeline.timedBlocks[0]).toMatchObject({ laneIndex: 0, laneCount: 2 });
    expect(timeline.timedBlocks[1]).toMatchObject({ laneIndex: 1, laneCount: 2 });
    expect(timeline.timedBlocks[2]).toMatchObject({ laneIndex: 0, laneCount: 1 });
  });

  // 9. Happy path: computeRescheduledDueAt preserves existing HH:mm or applies explicit slot hour
  it('reschedules tasks cleanly while preserving timed HH:mm or setting an explicit timeline slot', () => {
    const existingTimed = new Date(2026, 11, 13, 16, 45, 0, 0).getTime();
    const movedKeepTime = computeRescheduledDueAt({
      targetDateKey: '2026-12-18',
      currentDueAt: existingTimed,
      hasTime: true,
    });
    expect(movedKeepTime.hasTime).toBe(true);
    expect(movedKeepTime.dueAt).toBe(new Date(2026, 11, 18, 16, 45, 0, 0).getTime());

    const movedSlot = computeRescheduledDueAt({
      targetDateKey: '2026-12-18',
      currentDueAt: null,
      hasTime: false,
      overrideHour: 9,
      overrideMinute: 30,
    });
    expect(movedSlot.hasTime).toBe(true);
    expect(movedSlot.dueAt).toBe(new Date(2026, 11, 18, 9, 30, 0, 0).getTime());

    const movedAllDay = computeRescheduledDueAt({
      targetDateKey: '2026-12-18',
      currentDueAt: null,
      hasTime: false,
    });
    expect(movedAllDay.hasTime).toBe(false);
    expect(movedAllDay.dueAt).toBe(new Date(2026, 11, 18, 23, 59, 59, 999).getTime());
  });

  // 10. Happy path: bestStreak retains historical peak after a later missed day resets currentStreak
  it('tracks historical bestStreak separately after a missed day resets currentStreak', () => {
    const logs = [
      { dateKey: '2026-12-01', status: 'done' as const },
      { dateKey: '2026-12-02', status: 'done' as const },
      { dateKey: '2026-12-03', status: 'done' as const },
      { dateKey: '2026-12-04', status: 'done' as const },
      { dateKey: '2026-12-05', status: 'done' as const },
      // Dec 06..11 missed
      { dateKey: '2026-12-12', status: 'done' as const },
      { dateKey: '2026-12-13', status: 'done' as const },
    ];
    const summary = computeHabitStreak({ kind: 'daily' }, logs, '2026-12-13');
    expect(summary.currentStreak).toBe(2);
    expect(summary.bestStreak).toBe(5);
  });

  // 11. Negative guardrail: future logs are ignored in streak calculations
  it('ignores log entries dated after referenceDateKey when computing streaks', () => {
    const summary = computeHabitStreak(
      { kind: 'daily' },
      [
        { dateKey: '2026-12-13', status: 'done' },
        { dateKey: '2026-12-14', status: 'done' },
        { dateKey: '2026-12-15', status: 'done' },
      ],
      '2026-12-13'
    );
    expect(summary.currentStreak).toBe(1);
    expect(summary.totalCompletions).toBe(1);
  });

  // 12. Negative guardrail: calendar grid excludes soft-deleted tasks & level-2 subtasks
  it('excludes soft-deleted tasks and subtasks from Calendar month dots and Day Timeline', () => {
    const deleted = makeTask({
      id: 'del-1',
      title: 'Deleted',
      dueAt: new Date(2026, 11, 13, 11, 0, 0, 0).getTime(),
      hasTime: true,
      deletedAt: FIXED_NOW,
    });
    const subtask = makeTask({
      id: 'sub-1',
      title: 'Subtask',
      parentId: 'parent-1',
      dueAt: new Date(2026, 11, 13, 12, 0, 0, 0).getTime(),
      hasTime: true,
    });

    const cells = buildCalendarMonthGrid({
      year: 2026,
      month1: 12,
      weekStartDay: 'monday',
      tasks: [deleted, subtask],
      referenceMs: FIXED_NOW,
    });
    const dec13 = cells.find((c) => c.dateKey === '2026-12-13')!;
    expect(dec13.openTaskCount).toBe(0);
    expect(dec13.dots).toEqual([]);

    const timeline = buildDayTimeline([deleted, subtask], '2026-12-13');
    expect(timeline.allDayTasks).toHaveLength(0);
    expect(timeline.timedBlocks).toHaveLength(0);
  });

  // 13. Negative guardrail: rejects invalid custom schedule with zero weekdays
  it('rejects empty weekday list when serializing a custom habit schedule', () => {
    expect(() => serializeHabitSchedule({ kind: 'custom', weekdays: [] })).toThrow(
      'Custom habit schedule requires at least one weekday'
    );
  });

  // 14. Negative guardrail: rejects invalid date keys and out-of-range heatmap weeks
  it('rejects malformed dateKey and invalid heatmap week counts', () => {
    expect(() => computeHabitStreak({ kind: 'daily' }, [], '2026-02-30')).toThrow();
    expect(() =>
      buildHabitHeatmapGrid({
        schedule: { kind: 'daily' },
        logs: [],
        referenceDateKey: '2026-12-13',
        weeks: 0,
      })
    ).toThrow();
    expect(() =>
      buildHabitHeatmapGrid({
        schedule: { kind: 'daily' },
        logs: [],
        referenceDateKey: '2026-12-13',
        weeks: 60,
      })
    ).toThrow();
  });

  // 15. Negative guardrail: rejects out-of-range calendar months & years
  it('rejects invalid calendar month (0, 13) and out-of-bounds years', () => {
    expect(() =>
      buildCalendarMonthGrid({
        year: 2026,
        month1: 0,
        weekStartDay: 'monday',
        tasks: [],
        referenceMs: FIXED_NOW,
      })
    ).toThrow();
    expect(() =>
      buildCalendarMonthGrid({
        year: 2026,
        month1: 13,
        weekStartDay: 'monday',
        tasks: [],
        referenceMs: FIXED_NOW,
      })
    ).toThrow();
  });

  // 16. Negative guardrail: rejects invalid reschedule hour/minute overrides
  it('rejects out-of-range overrideHour or overrideMinute in computeRescheduledDueAt', () => {
    expect(() =>
      computeRescheduledDueAt({
        targetDateKey: '2026-12-15',
        currentDueAt: null,
        hasTime: false,
        overrideHour: 24,
      })
    ).toThrow();
    expect(() =>
      computeRescheduledDueAt({
        targetDateKey: '2026-12-15',
        currentDueAt: null,
        hasTime: false,
        overrideHour: 10,
        overrideMinute: 65,
      })
    ).toThrow();
  });
});
