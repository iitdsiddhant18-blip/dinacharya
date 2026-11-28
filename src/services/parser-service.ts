import * as chrono from 'chrono-node';
import type { ProjectRecord, TagRecord } from '@/db/types';
import {
  buildRepeatRuleFromSpec,
  computeFirstOccurrenceOnOrAfter,
  formatRecurrenceSummary,
  type WeekdayCode,
} from '@/services/recurrence-service';
import { buildDueTimestamp } from '@/utils/task-form';

export interface ParseTaskOptions {
  referenceMs?: number;
  projects?: readonly Pick<ProjectRecord, 'id' | 'name'>[];
  tags?: readonly Pick<TagRecord, 'id' | 'name'>[];
}

export interface ParsedTaskDraft {
  rawInput: string;
  title: string;
  isValid: boolean;
  dueAt: number | null;
  hasTime: boolean;
  priority: number;
  prioritySpecified: boolean;
  projectName: string | null;
  matchedProjectId: string | null;
  tagNames: string[];
  matchedTagIds: string[];
  repeatRule: string | null;
  repeatLabel: string | null;
}

const PRIORITY_TOKEN_MAP: Record<string, number> = {
  high: 3,
  urgent: 3,
  p3: 3,
  '3': 3,
  medium: 2,
  med: 2,
  p2: 2,
  '2': 2,
  low: 1,
  p1: 1,
  '1': 1,
  none: 0,
  p0: 0,
  '0': 0,
};

const WEEKDAY_TOKEN_MAP: Record<string, WeekdayCode> = {
  mon: 'MO',
  monday: 'MO',
  mondays: 'MO',
  tue: 'TU',
  tues: 'TU',
  tuesday: 'TU',
  tuesdays: 'TU',
  wed: 'WE',
  weds: 'WE',
  wednesday: 'WE',
  wednesdays: 'WE',
  thu: 'TH',
  thur: 'TH',
  thurs: 'TH',
  thursday: 'TH',
  thursdays: 'TH',
  fri: 'FR',
  friday: 'FR',
  fridays: 'FR',
  sat: 'SA',
  saturday: 'SA',
  saturdays: 'SA',
  sun: 'SU',
  sunday: 'SU',
  sundays: 'SU',
};

const ORDINAL_MAP: Record<string, 1 | 2 | 3 | 4 | -1> = {
  '1st': 1,
  first: 1,
  '2nd': 2,
  second: 2,
  '3rd': 3,
  third: 3,
  '4th': 4,
  fourth: 4,
  last: -1,
};

const WEEKDAY_WORD_PATTERN =
  '(?:mon(?:days?)?|tue(?:s(?:days?)?)?|wed(?:s|nesdays?)?|thu(?:r(?:s(?:days?)?)?)?|fri(?:days?)?|sat(?:urdays?)?|sun(?:days?)?)';

interface RecurrenceExtractResult {
  remaining: string;
  repeatRule: string | null;
}

function extractRecurrencePhrase(text: string): RecurrenceExtractResult {
  // 1. "every last day of (the) month"
  const lastDayRegex = /\bevery\s+last\s+day\s+of(?:\s+the)?\s+month\b/i;
  if (lastDayRegex.test(text)) {
    return {
      remaining: text.replace(lastDayRegex, ' '),
      repeatRule: buildRepeatRuleFromSpec({
        freq: 'monthly',
        monthlyKind: 'lastDay',
        interval: 1,
      }),
    };
  }

  // 2. "every (1st|2nd|3rd|4th|first|second|third|fourth|last) <weekday>"
  const nthWeekdayRegex = new RegExp(
    `\\bevery\\s+(1st|2nd|3rd|4th|first|second|third|fourth|last)\\s+(${WEEKDAY_WORD_PATTERN})\\b`,
    'i'
  );
  const nthMatch = text.match(nthWeekdayRegex);
  if (nthMatch) {
    const nth = ORDINAL_MAP[nthMatch[1].toLowerCase()];
    const weekday = WEEKDAY_TOKEN_MAP[nthMatch[2].toLowerCase()];
    if (nth && weekday) {
      return {
        remaining: text.replace(nthWeekdayRegex, ' '),
        repeatRule: buildRepeatRuleFromSpec({
          freq: 'monthly',
          monthlyKind: 'nthWeekday',
          nthWeekday: { nth, weekday },
          interval: 1,
        }),
      };
    }
  }

  // 3. "every weekday(s)" / "weekdays"
  const weekdaySetRegex = /\b(?:every\s+weekdays?|weekdays)\b/i;
  if (weekdaySetRegex.test(text)) {
    return {
      remaining: text.replace(weekdaySetRegex, ' '),
      repeatRule: buildRepeatRuleFromSpec({
        freq: 'weekly',
        weekdays: ['MO', 'TU', 'WE', 'TH', 'FR'],
        interval: 1,
      }),
    };
  }

  // 4. "every weekend(s)" / "weekends"
  const weekendSetRegex = /\b(?:every\s+weekends?|weekends)\b/i;
  if (weekendSetRegex.test(text)) {
    return {
      remaining: text.replace(weekendSetRegex, ' '),
      repeatRule: buildRepeatRuleFromSpec({
        freq: 'weekly',
        weekdays: ['SA', 'SU'],
        interval: 1,
      }),
    };
  }

  // 5. "every <weekday>(, <weekday> | and <weekday>)*"
  const multiWeekdayRegex = new RegExp(
    `\\bevery\\s+(${WEEKDAY_WORD_PATTERN}(?:(?:\\s*,\\s*|\\s+and\\s+|\\s*,\\s*and\\s+)${WEEKDAY_WORD_PATTERN})*)\\b`,
    'i'
  );
  const multiMatch = text.match(multiWeekdayRegex);
  if (multiMatch) {
    const tokens = multiMatch[1]
      .toLowerCase()
      .split(/\s*(?:,|\band\b)\s*/i)
      .map((s) => s.trim())
      .filter(Boolean);
    const weekdays = tokens
      .map((tok) => WEEKDAY_TOKEN_MAP[tok])
      .filter((w): w is WeekdayCode => w !== undefined);
    if (weekdays.length > 0) {
      return {
        remaining: text.replace(multiWeekdayRegex, ' '),
        repeatRule: buildRepeatRuleFromSpec({
          freq: 'weekly',
          weekdays,
          interval: 1,
        }),
      };
    }
  }

  // 6. "every <N> (days|weeks|months|years)" or "every other (day|week|month|year)"
  const everyOtherRegex = /\bevery\s+other\s+(day|week|month|year)\b/i;
  const otherMatch = text.match(everyOtherRegex);
  if (otherMatch) {
    const unit = otherMatch[1].toLowerCase();
    const freqMap = {
      day: 'daily',
      week: 'weekly',
      month: 'monthly',
      year: 'yearly',
    } as const;
    return {
      remaining: text.replace(everyOtherRegex, ' '),
      repeatRule: buildRepeatRuleFromSpec({
        freq: freqMap[unit as keyof typeof freqMap],
        interval: 2,
      }),
    };
  }

  const everyNRegex = /\bevery\s+(\d+)\s+(days?|weeks?|months?|years?)\b/i;
  const nMatch = text.match(everyNRegex);
  if (nMatch) {
    const interval = Number(nMatch[1]);
    const unit = nMatch[2].toLowerCase().replace(/s$/, '');
    const freqMap = {
      day: 'daily',
      week: 'weekly',
      month: 'monthly',
      year: 'yearly',
    } as const;
    if (interval >= 1 && interval <= 365 && unit in freqMap) {
      return {
        remaining: text.replace(everyNRegex, ' '),
        repeatRule: buildRepeatRuleFromSpec({
          freq: freqMap[unit as keyof typeof freqMap],
          interval,
        }),
      };
    }
  }

  // 7. "every day/week/month/year" or standalone "daily/weekly/monthly/yearly/annually" (adverbial: must be preceded by title words)
  const simpleFreqRegex =
    /(?:\bevery\s+(day|week|month|year)|(?<=\S\s+)(daily|weekly|monthly|yearly|annually)\b)/i;
  const simpleMatch = text.match(simpleFreqRegex);
  if (simpleMatch) {
    const rawUnit = (simpleMatch[1] ?? simpleMatch[2]).toLowerCase();
    const freqMap = {
      day: 'daily',
      daily: 'daily',
      week: 'weekly',
      weekly: 'weekly',
      month: 'monthly',
      monthly: 'monthly',
      year: 'yearly',
      yearly: 'yearly',
      annually: 'yearly',
    } as const;
    return {
      remaining: text.replace(simpleFreqRegex, ' '),
      repeatRule: buildRepeatRuleFromSpec({
        freq: freqMap[rawUnit as keyof typeof freqMap],
        interval: 1,
      }),
    };
  }

  return { remaining: text, repeatRule: null };
}

function cleanWhitespace(text: string): string {
  return text.replace(/\s+/g, ' ').replace(/^[\s,;-]+|[\s,;-]+$/g, '').trim();
}

export const ParserService = {
  parse(rawInput: string, options: ParseTaskOptions = {}): ParsedTaskDraft {
    const referenceMs = options.referenceMs ?? Date.now();
    const projects = options.projects ?? [];
    const tags = options.tags ?? [];

    let working = rawInput;

    // 1. Extract !priority tokens (only preceded by start-of-string or whitespace)
    let priority = 0;
    let prioritySpecified = false;
    working = working.replace(
      /(^|\s)!(high|urgent|medium|med|low|none|p[0-3]|[0-3])(?=\s|$)/gi,
      (full, prefix: string, level: string) => {
        const mapped = PRIORITY_TOKEN_MAP[level.toLowerCase()];
        if (mapped !== undefined) {
          priority = mapped;
          prioritySpecified = true;
          return prefix;
        }
        return full;
      }
    );

    // 2. Extract #project token (first valid project token; supports #"Two Words" or #word)
    let projectName: string | null = null;
    working = working.replace(
      /(^|\s)#(?:"([^"]+)"|([A-Za-z0-9_-]+))(?=\s|$)/g,
      (full, prefix: string, quoted: string | undefined, bare: string | undefined) => {
        const extracted = (quoted ?? bare ?? '').trim();
        if (!extracted) return full;
        if (projectName === null) {
          projectName = extracted;
        }
        return prefix;
      }
    );

    // 3. Extract @tag tokens (supports multiple tags)
    const tagNamesSet = new Set<string>();
    const tagNames: string[] = [];
    working = working.replace(
      /(^|\s)@(?:"([^"]+)"|([A-Za-z0-9_-]+))(?=\s|$)/g,
      (full, prefix: string, quoted: string | undefined, bare: string | undefined) => {
        const extracted = (quoted ?? bare ?? '').trim();
        if (!extracted) return full;
        const lower = extracted.toLowerCase();
        if (!tagNamesSet.has(lower)) {
          tagNamesSet.add(lower);
          tagNames.push(extracted);
        }
        return prefix;
      }
    );

    // 4. Extract recurrence rules BEFORE chrono.parse so "every Monday" isn't eaten as a single date
    const recResult = extractRecurrencePhrase(working);
    working = recResult.remaining;
    const repeatRule = recResult.repeatRule;

    // 5. Extract date/time with chrono-node (offline)
    let dueAt: number | null = null;
    let hasTime = false;

    const chronoResults = chrono.parse(working, new Date(referenceMs), {
      forwardDate: true,
    });

    const match = chronoResults.find(
      (m) =>
        m.start.isCertain('hour') ||
        m.start.isCertain('day') ||
        m.start.isCertain('weekday') ||
        m.start.isCertain('month') ||
        m.start.isCertain('year')
    );

    if (match) {
      const parsedDate = match.start.date();
      const hasExplicitTime = match.start.isCertain('hour');
      const hasExplicitDate =
        match.start.isCertain('day') ||
        match.start.isCertain('weekday') ||
        match.start.isCertain('month') ||
        match.start.isCertain('year');

      hasTime = hasExplicitTime;

      if (repeatRule && !hasExplicitDate) {
        dueAt = computeFirstOccurrenceOnOrAfter(
          repeatRule,
          referenceMs,
          hasExplicitTime,
          hasExplicitTime ? parsedDate : null
        );
      } else {
        dueAt = buildDueTimestamp(
          parsedDate,
          hasExplicitTime ? parsedDate : null,
          hasExplicitTime
        );
      }

      const before = working
        .slice(0, match.index)
        .replace(/\s+\b(?:on|at|by|due)\s*$/i, ' ');
      const after = working.slice(match.index + match.text.length);
      working = `${before} ${after}`;
    } else if (repeatRule) {
      // Recurring task without explicit date anchors cleanly to first upcoming occurrence
      dueAt = computeFirstOccurrenceOnOrAfter(repeatRule, referenceMs, false, null);
      hasTime = false;
    }

    // Match project & tags case-insensitively against known workspace entities
    const matchedProjectId =
      projectName !== null
        ? (projects.find(
            (p) => p.name.toLowerCase() === projectName!.toLowerCase()
          )?.id ?? null)
        : null;

    const matchedTagIds: string[] = [];
    for (const tagName of tagNames) {
      const found = tags.find(
        (t) => t.name.toLowerCase() === tagName.toLowerCase()
      );
      if (found && !matchedTagIds.includes(found.id)) {
        matchedTagIds.push(found.id);
      }
    }

    const title = cleanWhitespace(working);

    return {
      rawInput,
      title,
      isValid: title.length > 0,
      dueAt,
      hasTime,
      priority,
      prioritySpecified,
      projectName,
      matchedProjectId,
      tagNames,
      matchedTagIds,
      repeatRule,
      repeatLabel: repeatRule ? formatRecurrenceSummary(repeatRule) : null,
    };
  },
};