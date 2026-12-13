/**
 * @jest-environment node
 */
import type { ProjectRecord, TagRecord, TaskRecord, TaskTagRecord } from '@/db/types';
import { computeAnalyticsSummary } from '@/services/analytics-service';
import { exportTasksToCsv } from '@/services/backup-service';
import {
  completeCurrentPhase,
  createInitialFocusTimerState,
  formatCountdownClock,
  getTimerRemainingMs,
  pauseTimer,
  resetCurrentPhase,
  startOrResumeTimer,
  switchFocusPhase,
  validateFocusConfig,
} from '@/services/focus-service';
import { toLocalDateKey } from '@/services/habit-service';

const FIXED_NOW = new Date(2026, 11, 13, 15, 0, 0, 0).getTime(); // Sun Dec 13 2026 15:00 local
const MIN_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MIN_MS;

function makeProject(id: string, name: string, color: string = '#74B49B'): ProjectRecord {
  return {
    id,
    name,
    color,
    icon: 'folder',
    sortOrder: 0,
    isArchived: false,
    createdAt: FIXED_NOW,
    updatedAt: FIXED_NOW,
    deletedAt: null,
    syncState: 'dirty',
  };
}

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
    createdAt: overrides.createdAt ?? FIXED_NOW - 5 * DAY_MS,
    updatedAt: overrides.updatedAt ?? FIXED_NOW,
    deletedAt: overrides.deletedAt ?? null,
    syncState: overrides.syncState ?? 'dirty',
  };
}

describe('Part 4b-i: FocusService, AnalyticsService & RFC 4180 CSV Export', () => {
  // 1. Happy path: initial state & countdown clock formatting
  it('defaults initial Pomodoro state to 25:00 work phase and formats countdown clocks cleanly', () => {
    const state = createInitialFocusTimerState();
    expect(state.phase).toBe('work');
    expect(state.status).toBe('idle');
    expect(getTimerRemainingMs(state, FIXED_NOW)).toBe(25 * MIN_MS);
    expect(formatCountdownClock(25 * MIN_MS)).toBe('25:00');
    expect(formatCountdownClock((4 * 60 + 59) * 1000)).toBe('04:59');
    expect(formatCountdownClock(0)).toBe('00:00');
  });

  // 2. Happy path: background-safe timestamp math without tick intervals
  it('computes exact remaining time at T0 + 7m purely from targetEndMs without interval ticks', () => {
    const initial = createInitialFocusTimerState();
    const running = startOrResumeTimer(initial, FIXED_NOW);
    expect(running.status).toBe('running');
    expect(running.startedAtMs).toBe(FIXED_NOW);
    expect(running.targetEndMs).toBe(FIXED_NOW + 25 * MIN_MS);

    const remainingAfter7m = getTimerRemainingMs(running, FIXED_NOW + 7 * MIN_MS);
    expect(remainingAfter7m).toBe(18 * MIN_MS);
    expect(formatCountdownClock(remainingAfter7m)).toBe('18:00');
  });

  // 3. Happy path: pause and resume preserves exact remaining milliseconds
  it('preserves exact remaining milliseconds across an arbitrary pause gap', () => {
    const running = startOrResumeTimer(createInitialFocusTimerState(), FIXED_NOW);
    const paused = pauseTimer(running, FIXED_NOW + 10 * MIN_MS);
    expect(paused.status).toBe('paused');
    expect(paused.pausedRemainingMs).toBe(15 * MIN_MS);

    // Resume 2 hours later after backgrounding
    const resumed = startOrResumeTimer(paused, FIXED_NOW + 120 * MIN_MS);
    expect(resumed.status).toBe('running');
    expect(resumed.targetEndMs).toBe(FIXED_NOW + 120 * MIN_MS + 15 * MIN_MS);
    expect(getTimerRemainingMs(resumed, FIXED_NOW + 125 * MIN_MS)).toBe(10 * MIN_MS);
  });

  // 4. Happy path: 4-session work -> shortBreak / longBreak cycle
  it('transitions work -> shortBreak on sessions 1-3, work -> longBreak on session 4, then back to work', () => {
    let state = createInitialFocusTimerState();

    for (const expectedSessionCount of [1, 2, 3]) {
      state = completeCurrentPhase(state);
      expect(state.completedWorkSessions).toBe(expectedSessionCount);
      expect(state.phase).toBe('shortBreak');
      state = completeCurrentPhase(state);
      expect(state.phase).toBe('work');
    }

    // 4th completed work session enters longBreak
    state = completeCurrentPhase(state);
    expect(state.completedWorkSessions).toBe(4);
    expect(state.phase).toBe('longBreak');

    state = completeCurrentPhase(state);
    expect(state.phase).toBe('work');
    expect(state.status).toBe('idle');
  });

  // 5. Happy path: switching phases & resetting current phase restores full duration
  it('resets current phase and switches phases cleanly with full duration restored', () => {
    const running = startOrResumeTimer(createInitialFocusTimerState(), FIXED_NOW);
    const paused = pauseTimer(running, FIXED_NOW + 5 * MIN_MS);
    const reset = resetCurrentPhase(paused);
    expect(reset.status).toBe('idle');
    expect(reset.startedAtMs).toBeNull();
    expect(getTimerRemainingMs(reset, FIXED_NOW)).toBe(25 * MIN_MS);

    const switched = switchFocusPhase(reset, 'longBreak');
    expect(switched.phase).toBe('longBreak');
    expect(getTimerRemainingMs(switched, FIXED_NOW)).toBe(15 * MIN_MS);
  });

  // 6. Happy path: computeAnalyticsSummary 7-day buckets, focus minutes, avg & peakDay
  it('computes accurate 7-day task buckets, focus minutes, daily average, and peakDay', () => {
    const projects = [makeProject('inbox', 'Inbox'), makeProject('p-study', 'Study')];
    const doneToday = makeTask({
      id: 't1',
      title: 'Today 1',
      status: 'done',
      completedAt: FIXED_NOW - MIN_MS,
    });
    const doneToday2 = makeTask({
      id: 't2',
      title: 'Today 2',
      status: 'done',
      completedAt: FIXED_NOW - 2 * MIN_MS,
    });
    const done2DaysAgo = makeTask({
      id: 't3',
      title: 'Earlier',
      projectId: 'p-study',
      status: 'done',
      completedAt: FIXED_NOW - 2 * DAY_MS,
    });

    const summary = computeAnalyticsSummary({
      windowDays: 7,
      referenceMs: FIXED_NOW,
      tasks: [doneToday, doneToday2, done2DaysAgo],
      projects,
      habitCount: 1,
      habitLogs: [{ dateKey: toLocalDateKey(FIXED_NOW), status: 'done' }],
      focusSessions: [
        {
          id: 'fs1',
          taskId: 't1',
          startedAt: FIXED_NOW - 30 * MIN_MS,
          endedAt: FIXED_NOW - 5 * MIN_MS,
          durationSeconds: 25 * 60,
          completed: true,
        },
      ],
    });

    expect(summary.dailySeries).toHaveLength(7);
    expect(summary.totalTasksCompletedInWindow).toBe(3);
    expect(summary.totalFocusMinutesInWindow).toBe(25);
    expect(summary.focusSessionsInWindow).toBe(1);
    expect(summary.avgTasksCompletedPerDay).toBe(0.4); // round(3/7 * 10)/10
    expect(summary.peakDay).toEqual({
      dateKey: toLocalDateKey(FIXED_NOW),
      tasksCompleted: 2,
      focusMinutes: 25,
    });
  });

  // 7. Happy path: 30-day window, project breakdown, priority breakdown & habit check-ins
  it('computes 30-day analytics with project breakdown, open priority mix, and habit check-ins', () => {
    const projects = [makeProject('inbox', 'Inbox'), makeProject('p-work', 'Work')];
    const openHigh = makeTask({ id: 'o1', title: 'Urgent', projectId: 'p-work', priority: 3 });
    const openMedOverdue = makeTask({
      id: 'o2',
      title: 'Overdue med',
      priority: 2,
      dueAt: FIXED_NOW - DAY_MS,
    });
    const doneWork = makeTask({
      id: 'd1',
      title: 'Done work',
      projectId: 'p-work',
      status: 'done',
      completedAt: FIXED_NOW - 12 * DAY_MS,
    });

    const summary = computeAnalyticsSummary({
      windowDays: 30,
      referenceMs: FIXED_NOW,
      tasks: [openHigh, openMedOverdue, doneWork],
      projects,
      habitCount: 2,
      habitLogs: [
        { dateKey: toLocalDateKey(FIXED_NOW), status: 'done' },
        { dateKey: toLocalDateKey(FIXED_NOW - 10 * DAY_MS), status: 'done' },
        { dateKey: toLocalDateKey(FIXED_NOW - 11 * DAY_MS), status: 'freeze' },
      ],
      focusSessions: [],
    });

    expect(summary.dailySeries).toHaveLength(30);
    expect(summary.openTopLevelTasks).toBe(2);
    expect(summary.overdueOpenTasks).toBe(1);
    expect(summary.totalTasksCompletedInWindow).toBe(1);
    expect(summary.habitCheckInsInWindow).toBe(2);
    expect(summary.priorityBreakdown).toEqual({ none: 0, low: 0, medium: 1, high: 1 });
    expect(summary.projectBreakdown[0]).toMatchObject({
      projectId: 'p-work',
      openCount: 1,
      completedInWindow: 1,
    });
  });

  // 8. Happy path: empty workspace returns clean zeros with zero NaN/Infinity
  it('returns clean zeros and null peakDay when workspace has zero activity', () => {
    const summary = computeAnalyticsSummary({
      windowDays: 7,
      referenceMs: FIXED_NOW,
      tasks: [],
      projects: [makeProject('inbox', 'Inbox')],
      habitCount: 0,
      habitLogs: [],
      focusSessions: [],
    });

    expect(summary.totalTasksCompletedInWindow).toBe(0);
    expect(summary.totalFocusMinutesInWindow).toBe(0);
    expect(summary.avgTasksCompletedPerDay).toBe(0);
    expect(summary.habitCompletionRateInWindow).toBe(0);
    expect(summary.peakDay).toBeNull();
    expect(Number.isFinite(summary.avgTasksCompletedPerDay)).toBe(true);
  });

  // 9. Happy path: RFC 4180 CSV escaping handles commas, double-quotes & multiline notes
  it('escapes commas, double-quotes, and newlines cleanly per RFC 4180 in CSV export', () => {
    const projects = [makeProject('p-home', 'Home, Garden & Ops')];
    const tags: TagRecord[] = [
      {
        id: 'tg1',
        name: 'urgent',
        color: '#FF5D22',
        createdAt: FIXED_NOW,
        updatedAt: FIXED_NOW,
        deletedAt: null,
        syncState: 'dirty',
      },
      {
        id: 'tg2',
        name: 'errands',
        color: '#74B49B',
        createdAt: FIXED_NOW,
        updatedAt: FIXED_NOW,
        deletedAt: null,
        syncState: 'dirty',
      },
    ];
    const taskTags: TaskTagRecord[] = [
      { taskId: 'task-csv-1', tagId: 'tg1' },
      { taskId: 'task-csv-1', tagId: 'tg2' },
    ];
    const task = makeTask({
      id: 'task-csv-1',
      title: 'Read "Clean Code", Ch. 4',
      notes: 'Line one\nLine two with "quote"',
      projectId: 'p-home',
      priority: 3,
    });

    const csv = exportTasksToCsv({ tasks: [task], projects, tags, taskTags });
    const lines = csv.split('\n');
    expect(lines[0]).toBe(
      'id,title,notes,project,status,priority,due_date,has_time,is_pinned,repeat_rule,tags,created_at,completed_at'
    );
    expect(csv).toContain('"Read ""Clean Code"", Ch. 4"');
    expect(csv).toContain('"Line one\nLine two with ""quote"""');
    expect(csv).toContain('"Home, Garden & Ops"');
    expect(csv).toContain('"urgent, errands"');
  });

  // 10. Negative guardrail: validateFocusConfig rejects out-of-range durations & session counts
  it('rejects invalid FocusTimerConfig values (0, negative, overlong, invalid sessionsBeforeLongBreak)', () => {
    expect(() =>
      validateFocusConfig({
        workMinutes: 0,
        shortBreakMinutes: 5,
        longBreakMinutes: 15,
        sessionsBeforeLongBreak: 4,
      })
    ).toThrow();
    expect(() =>
      validateFocusConfig({
        workMinutes: 25,
        shortBreakMinutes: -5,
        longBreakMinutes: 15,
        sessionsBeforeLongBreak: 4,
      })
    ).toThrow();
    expect(() =>
      validateFocusConfig({
        workMinutes: 999,
        shortBreakMinutes: 5,
        longBreakMinutes: 15,
        sessionsBeforeLongBreak: 4,
      })
    ).toThrow();
    expect(() =>
      validateFocusConfig({
        workMinutes: 25,
        shortBreakMinutes: 5,
        longBreakMinutes: 15,
        sessionsBeforeLongBreak: 0,
      })
    ).toThrow();
  });

  // 11. Negative guardrail: overdue running timer clamps remaining ms safely to 0
  it('clamps overdue running timer remaining time safely to 0 (never negative)', () => {
    const running = startOrResumeTimer(createInitialFocusTimerState(), FIXED_NOW);
    expect(getTimerRemainingMs(running, FIXED_NOW + 60 * MIN_MS)).toBe(0);
    expect(formatCountdownClock(-5000)).toBe('00:00');
  });

  // 12. Negative guardrail: Analytics excludes deleted tasks, subtasks & aborted focus sessions
  it('excludes soft-deleted tasks, subtasks, and incomplete focus sessions from analytics totals', () => {
    const deletedDone = makeTask({
      id: 'd-del',
      title: 'Deleted done',
      status: 'done',
      completedAt: FIXED_NOW,
      deletedAt: FIXED_NOW,
    });
    const subtaskDone = makeTask({
      id: 'd-sub',
      title: 'Subtask done',
      parentId: 'parent-1',
      status: 'done',
      completedAt: FIXED_NOW,
    });
    const summary = computeAnalyticsSummary({
      windowDays: 7,
      referenceMs: FIXED_NOW,
      tasks: [deletedDone, subtaskDone],
      projects: [makeProject('inbox', 'Inbox')],
      habitCount: 1,
      habitLogs: [],
      focusSessions: [
        {
          id: 'aborted',
          taskId: null,
          startedAt: FIXED_NOW - 10 * MIN_MS,
          endedAt: FIXED_NOW - 5 * MIN_MS,
          durationSeconds: 300,
          completed: false,
        },
      ],
    });

    expect(summary.totalTasksCompletedInWindow).toBe(0);
    expect(summary.totalFocusMinutesInWindow).toBe(0);
    expect(summary.focusSessionsInWindow).toBe(0);
    expect(summary.peakDay).toBeNull();
  });

  // 13. Negative guardrail: computeAnalyticsSummary rejects unsupported window sizes
  it('rejects unsupported analytics window sizes such as 14 or 0', () => {
    expect(() =>
      computeAnalyticsSummary({
        windowDays: 14,
        referenceMs: FIXED_NOW,
        tasks: [],
        projects: [],
        habitCount: 0,
        habitLogs: [],
        focusSessions: [],
      })
    ).toThrow('Analytics window must be 7 or 30 days');

    expect(() =>
      computeAnalyticsSummary({
        windowDays: 0,
        referenceMs: FIXED_NOW,
        tasks: [],
        projects: [],
        habitCount: 0,
        habitLogs: [],
        focusSessions: [],
      })
    ).toThrow('Analytics window must be 7 or 30 days');
  });

  // 14. Negative guardrail: CSV export excludes soft-deleted tasks and omits literal "null"/"undefined"
  it('excludes soft-deleted tasks by default in CSV export and leaves null fields blank', () => {
    const active = makeTask({
      id: 'active-1',
      title: 'Clean entry',
      notes: null,
      dueAt: null,
      repeatRule: null,
      completedAt: null,
    });
    const deleted = makeTask({
      id: 'deleted-1',
      title: 'Should not appear',
      deletedAt: FIXED_NOW,
    });

    const csv = exportTasksToCsv({
      tasks: [active, deleted],
      projects: [makeProject('inbox', 'Inbox')],
      tags: [],
      taskTags: [],
    });

    expect(csv).toContain('Clean entry');
    expect(csv).not.toContain('Should not appear');
    expect(csv).not.toContain(',null,');
    expect(csv).not.toContain(',undefined,');
  });
});
