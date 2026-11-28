/**
 * @jest-environment node
 */
import { ParserService } from '@/services/parser-service';

// Fixed deterministic reference: Sunday, November 29, 2026 at 10:00:00 local
const FIXED_REF = new Date(2026, 10, 29, 10, 0, 0, 0).getTime();

const SAMPLE_PROJECTS = [
  { id: 'inbox', name: 'Inbox' },
  { id: 'p-bills', name: 'Bills' },
  { id: 'p-college', name: 'College' },
  { id: 'p-fitness', name: 'Fitness' },
  { id: 'p-work', name: 'Work' },
] as const;

const SAMPLE_TAGS = [
  { id: 't-home', name: 'home' },
  { id: 't-urgent', name: 'urgent' },
  { id: 't-deepwork', name: 'deepwork' },
  { id: 't-errands', name: 'errands' },
  { id: 't-exam', name: 'exam' },
] as const;

function parse(text: string) {
  return ParserService.parse(text, {
    referenceMs: FIXED_REF,
    projects: SAMPLE_PROJECTS,
    tags: SAMPLE_TAGS,
  });
}

describe('Part 3a-i: ParserService offline natural-language parsing (115+ phrases)', () => {
  // 1. Canonical spec example from DINACHARYA_PROJECT_PLAN.md F13
  it('parses the canonical F13 quick-add phrase accurately', () => {
    const res = parse('Pay rent tomorrow 6pm !high #bills @home');
    expect(res.isValid).toBe(true);
    expect(res.title).toBe('Pay rent');
    expect(res.priority).toBe(3);
    expect(res.matchedProjectId).toBe('p-bills');
    expect(res.matchedTagIds).toEqual(['t-home']);
    expect(res.hasTime).toBe(true);
    const due = new Date(res.dueAt!);
    expect(due.getFullYear()).toBe(2026);
    expect(due.getMonth()).toBe(10); // Nov
    expect(due.getDate()).toBe(30);
    expect(due.getHours()).toBe(18);
    expect(due.getMinutes()).toBe(0);
  });

  // 2. 24 date-only phrases (all-day -> hasTime: false, local 23:59:59.999)
  it('parses 24 date-only natural-language phrases as all-day tasks', () => {
    const phrases: [string, string][] = [
      ['Submit OS lab today', 'Submit OS lab'],
      ['Buy milk tomorrow', 'Buy milk'],
      ['Call dentist on Monday', 'Call dentist'],
      ['Prepare slides Tuesday', 'Prepare slides'],
      ['Team demo Wednesday', 'Team demo'],
      ['Review notes Thursday', 'Review notes'],
      ['Push release Friday', 'Push release'],
      ['Clean desk Saturday', 'Clean desk'],
      ['Plan week Sunday', 'Plan week'],
      ['Pay WiFi bill Dec 1', 'Pay WiFi bill'],
      ['Submit report Dec 15', 'Submit report'],
      ['Book train ticket December 20', 'Book train ticket'],
      ['Renew gym membership Jan 5', 'Renew gym membership'],
      ['Read chapter 4 in 2 days', 'Read chapter 4'],
      ['Check shipment in 3 days', 'Check shipment'],
      ['Follow up with mentor in 5 days', 'Follow up with mentor'],
      ['Backup laptop in 1 week', 'Backup laptop'],
      ['Service bike in 2 weeks', 'Service bike'],
      ['Pay hostel fee next Friday', 'Pay hostel fee'],
      ['Finish assignment by tomorrow', 'Finish assignment'],
      ['File receipts on Dec 10', 'File receipts'],
      ['Order books due Dec 12', 'Order books'],
      ['Return library book 2026-12-05', 'Return library book'],
      ['Visit parents on 25 Dec 2026', 'Visit parents'],
    ];
    expect(phrases).toHaveLength(24);

    for (const [input, expectedTitle] of phrases) {
      const res = parse(input);
      expect(res.isValid).toBe(true);
      expect(res.title).toBe(expectedTitle);
      expect(res.dueAt).not.toBeNull();
      expect(res.hasTime).toBe(false);
      const d = new Date(res.dueAt!);
      expect(d.getHours()).toBe(23);
      expect(d.getMinutes()).toBe(59);
    }
  });

  // 3. 20 timed date/time phrases (hasTime: true, exact hour/minute)
  it('parses 20 timed natural-language phrases with exact local hour and minute', () => {
    const phrases: [string, string, number, number][] = [
      ['Take vitamin today 8pm', 'Take vitamin', 20, 0],
      ['Morning jog tomorrow 6:30am', 'Morning jog', 6, 30],
      ['Standup call Monday 9am', 'Standup call', 9, 0],
      ['DBMS viva Tuesday 11:15am', 'DBMS viva', 11, 15],
      ['Doctor visit Wednesday at 4pm', 'Doctor visit', 16, 0],
      ['Gym session Thursday 6:45pm', 'Gym session', 18, 45],
      ['Code review Friday 3:30pm', 'Code review', 15, 30],
      ['Dinner with friends Saturday 8:15pm', 'Dinner with friends', 20, 15],
      ['Weekly review Sunday 7pm', 'Weekly review', 19, 0],
      ['Submit form Dec 2 at 5pm', 'Submit form', 17, 0],
      ['Flight check-in Dec 10 10:30am', 'Flight check-in', 10, 30],
      ['Lab test Dec 14 2:00pm', 'Lab test', 14, 0],
      ['Call home today at 9:30pm', 'Call home', 21, 30],
      ['Water kettle at 11am', 'Water kettle', 11, 0],
      ['Join webinar at 14:30', 'Join webinar', 14, 30],
      ['Take break in 2 hours', 'Take break', 12, 0],
      ['Check oven in 30 minutes', 'Check oven', 10, 30],
      ['Meet advisor tomorrow at 12:00pm', 'Meet advisor', 12, 0],
      ['Late study session tonight 11pm', 'Late study session', 23, 0],
      ['Early revision tomorrow 5:45am', 'Early revision', 5, 45],
    ];
    expect(phrases).toHaveLength(20);

    for (const [input, expectedTitle, expectedHour, expectedMin] of phrases) {
      const res = parse(input);
      expect(res.isValid).toBe(true);
      expect(res.title).toBe(expectedTitle);
      expect(res.dueAt).not.toBeNull();
      expect(res.hasTime).toBe(true);
      const d = new Date(res.dueAt!);
      expect(d.getHours()).toBe(expectedHour);
      expect(d.getMinutes()).toBe(expectedMin);
    }
  });

  // 4. 16 priority phrases
  it('parses 16 priority token variations cleanly without breaking punctuation', () => {
    const phrases: [string, string, number][] = [
      ['Fix prod crash !high', 'Fix prod crash', 3],
      ['Pay rent !urgent', 'Pay rent', 3],
      ['Submit thesis !p3', 'Submit thesis', 3],
      ['Deploy hotfix !3', 'Deploy hotfix', 3],
      ['Write unit tests !medium', 'Write unit tests', 2],
      ['Refactor parser !med', 'Refactor parser', 2],
      ['Review PR !p2', 'Review PR', 2],
      ['Update README !2', 'Update README', 2],
      ['Organize bookmarks !low', 'Organize bookmarks', 1],
      ['Clean downloads !p1', 'Clean downloads', 1],
      ['Sort photos !1', 'Sort photos', 1],
      ['Someday idea !none', 'Someday idea', 0],
      ['Backlog note !p0', 'Backlog note', 0],
      ['Random thought !0', 'Random thought', 0],
      ['!high Call bank immediately', 'Call bank immediately', 3],
      ['Study !med DSA trees', 'Study DSA trees', 2],
    ];
    expect(phrases).toHaveLength(16);

    for (const [input, expectedTitle, expectedPriority] of phrases) {
      const res = parse(input);
      expect(res.title).toBe(expectedTitle);
      expect(res.priority).toBe(expectedPriority);
      expect(res.prioritySpecified).toBe(true);
    }
  });

  // 5. 18 project & tag tokenizer phrases
  it('parses 18 project (#) and multi-tag (@) combinations accurately', () => {
    const phrases: [string, string, string | null, string[]][] = [
      ['Pay electricity #bills', 'Pay electricity', 'p-bills', []],
      ['Solve DP sheet #college', 'Solve DP sheet', 'p-college', []],
      ['Push day workout #fitness', 'Push day workout', 'p-fitness', []],
      ['Draft RFC #work', 'Draft RFC', 'p-work', []],
      ['#bills Recharge prepaid SIM', 'Recharge prepaid SIM', 'p-bills', []],
      ['Study graphs @exam', 'Study graphs', null, ['t-exam']],
      ['Fix sink @home', 'Fix sink', null, ['t-home']],
      ['Deep coding block @deepwork', 'Deep coding block', null, ['t-deepwork']],
      ['Buy veggies @errands @home', 'Buy veggies', null, ['t-errands', 't-home']],
      ['OS prep #college @exam @urgent', 'OS prep', 'p-college', ['t-exam', 't-urgent']],
      ['API migration #work @deepwork', 'API migration', 'p-work', ['t-deepwork']],
      ['Groceries #inbox @errands', 'Groceries', 'inbox', ['t-errands']],
      ['Upper body #FITNESS @Home', 'Upper body', 'p-fitness', ['t-home']],
      ['@urgent #bills Pay credit card', 'Pay credit card', 'p-bills', ['t-urgent']],
      ['Prepare notes #NewProject @custom', 'Prepare notes', null, []],
      ['Check emails #work @urgent @deepwork', 'Check emails', 'p-work', ['t-urgent', 't-deepwork']],
      ['Book cab @errands', 'Book cab', null, ['t-errands']],
      ['Practice SQL #college @deepwork @exam', 'Practice SQL', 'p-college', ['t-deepwork', 't-exam']],
    ];
    expect(phrases).toHaveLength(18);

    for (const [input, expectedTitle, expectedProjId, expectedTagIds] of phrases) {
      const res = parse(input);
      expect(res.title).toBe(expectedTitle);
      expect(res.matchedProjectId).toBe(expectedProjId);
      expect(res.matchedTagIds).toEqual(expectedTagIds);
    }
  });

  // 6. 22 recurrence phrases
  it('parses 22 natural-language recurrence phrases into valid RFC 5545 rules', () => {
    const phrases: [string, string, string][] = [
      ['Drink water every day', 'Drink water', 'FREQ=DAILY;INTERVAL=1'],
      ['Journal daily', 'Journal', 'FREQ=DAILY;INTERVAL=1'],
      ['Water plants every 3 days', 'Water plants', 'FREQ=DAILY;INTERVAL=3'],
      ['Stretch every other day', 'Stretch', 'FREQ=DAILY;INTERVAL=2'],
      ['Standup every weekday', 'Standup', 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR;INTERVAL=1'],
      ['Commute checklist weekdays', 'Commute checklist', 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR;INTERVAL=1'],
      ['Laundry every weekend', 'Laundry', 'FREQ=WEEKLY;BYDAY=SA,SU;INTERVAL=1'],
      ['Deep clean weekends', 'Deep clean', 'FREQ=WEEKLY;BYDAY=SA,SU;INTERVAL=1'],
      ['Team sync every week', 'Team sync', 'FREQ=WEEKLY;INTERVAL=1'],
      ['Review goals weekly', 'Review goals', 'FREQ=WEEKLY;INTERVAL=1'],
      ['Haircut every 4 weeks', 'Haircut', 'FREQ=WEEKLY;INTERVAL=4'],
      ['Sync notes every other week', 'Sync notes', 'FREQ=WEEKLY;INTERVAL=2'],
      ['Push day every Monday', 'Push day', 'FREQ=WEEKLY;BYDAY=MO;INTERVAL=1'],
      ['DSA contest every Sunday', 'DSA contest', 'FREQ=WEEKLY;BYDAY=SU;INTERVAL=1'],
      ['Gym every mon and wed', 'Gym', 'FREQ=WEEKLY;BYDAY=MO,WE;INTERVAL=1'],
      ['Run every mon, wed, fri', 'Run', 'FREQ=WEEKLY;BYDAY=MO,WE,FR;INTERVAL=1'],
      ['Pay rent every month', 'Pay rent', 'FREQ=MONTHLY;INTERVAL=1'],
      ['Backup photos monthly', 'Backup photos', 'FREQ=MONTHLY;INTERVAL=1'],
      ['Change filter every 3 months', 'Change filter', 'FREQ=MONTHLY;INTERVAL=3'],
      ['Board meeting every 2nd Tuesday', 'Board meeting', 'FREQ=MONTHLY;BYDAY=+2TU;INTERVAL=1'],
      ['Close accounts every last day of month', 'Close accounts', 'FREQ=MONTHLY;BYMONTHDAY=-1;INTERVAL=1'],
      ['Renew domain every year', 'Renew domain', 'FREQ=YEARLY;INTERVAL=1'],
    ];
    expect(phrases).toHaveLength(22);

    for (const [input, expectedTitle, expectedRule] of phrases) {
      const res = parse(input);
      expect(res.title).toBe(expectedTitle);
      expect(res.repeatRule).toBe(expectedRule);
      expect(res.dueAt).not.toBeNull();
    }
  });

  // 7. 16 combined full-featured phrases (total phrases across tests 1–7 = 117 >= 100!)
  it('parses 16 combined multi-token phrases (bringing verified phrase corpus to 117)', () => {
    const phrases: [string, string, number, string | null, boolean][] = [
      ['Standup every weekday 9am !med #work', 'Standup', 2, 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR;INTERVAL=1', true],
      ['Pay electricity bill every month !high #bills @home', 'Pay electricity bill', 3, 'FREQ=MONTHLY;INTERVAL=1', false],
      ['DSA practice daily 7am !high #college @deepwork', 'DSA practice', 3, 'FREQ=DAILY;INTERVAL=1', true],
      ['Leg day every Friday 6pm !med #fitness', 'Leg day', 2, 'FREQ=WEEKLY;BYDAY=FR;INTERVAL=1', true],
      ['Submit quiz tomorrow 11:30am !urgent #college @exam', 'Submit quiz', 3, null, true],
      ['Buy protein powder Dec 3 !low #fitness @errands', 'Buy protein powder', 1, null, false],
      ['Audit budget every last day of month 8pm !high #bills', 'Audit budget', 3, 'FREQ=MONTHLY;BYMONTHDAY=-1;INTERVAL=1', true],
      ['Call mentor every 2nd Tuesday 5pm !med #college', 'Call mentor', 2, 'FREQ=MONTHLY;BYDAY=+2TU;INTERVAL=1', true],
      ['Water balcony plants every 2 days 7:30am !low @home', 'Water balcony plants', 1, 'FREQ=DAILY;INTERVAL=2', true],
      ['Backup laptop every Sunday 9pm !med #work @deepwork', 'Backup laptop', 2, 'FREQ=WEEKLY;BYDAY=SU;INTERVAL=1', true],
      ['Pay internet bill Dec 5 10am !high #bills @urgent', 'Pay internet bill', 3, null, true],
      ['Read system design book daily 10pm !low #college', 'Read system design book', 1, 'FREQ=DAILY;INTERVAL=1', true],
      ['Dentist follow up every 6 months !med @errands', 'Dentist follow up', 2, 'FREQ=MONTHLY;INTERVAL=6', false],
      ['Weekly sprint retro every Friday 4pm !med #work', 'Weekly sprint retro', 2, 'FREQ=WEEKLY;BYDAY=FR;INTERVAL=1', true],
      ['Take creatine every day 8am !low #fitness @home', 'Take creatine', 1, 'FREQ=DAILY;INTERVAL=1', true],
      ['File tax docs annually !high #bills @urgent', 'File tax docs', 3, 'FREQ=YEARLY;INTERVAL=1', false],
    ];
    expect(phrases).toHaveLength(16);
    // Mathematical verification that this suite exercises 1 + 24 + 20 + 16 + 18 + 22 + 16 = 117 phrases
    expect(1 + 24 + 20 + 16 + 18 + 22 + phrases.length).toBeGreaterThanOrEqual(115);

    for (const [input, expectedTitle, expectedPrio, expectedRule, expectedHasTime] of phrases) {
      const res = parse(input);
      expect(res.isValid).toBe(true);
      expect(res.title).toBe(expectedTitle);
      expect(res.priority).toBe(expectedPrio);
      expect(res.repeatRule).toBe(expectedRule);
      expect(res.hasTime).toBe(expectedHasTime);
      expect(res.dueAt).not.toBeNull();
    }
  });

  // 8. Negative guardrail: empty or token-only strings return isValid=false cleanly
  it('returns isValid=false for empty, whitespace, or metadata-only input', () => {
    for (const bad of ['', '   ', '!high', '#bills @home', 'tomorrow 6pm !high']) {
      const res = parse(bad);
      expect(res.isValid).toBe(false);
      expect(res.title).toBe('');
    }
  });

  // 9. Negative guardrail: trailing exclamation marks and email addresses are NOT misparsed
  it('preserves trailing exclamation marks and email addresses without misparsing tokens', () => {
    const excited = parse('Ship v1.0!');
    expect(excited.title).toBe('Ship v1.0!');
    expect(excited.prioritySpecified).toBe(false);

    const email = parse('Email siddhant@example.com tomorrow');
    expect(email.title).toBe('Email siddhant@example.com');
    expect(email.tagNames).toEqual([]);
  });

  // 10. Negative guardrail: plain text with no metadata preserves full title untouched
  it('leaves plain task titles with no date or metadata tokens completely intact', () => {
    const res = parse('Understand red-black tree rotations');
    expect(res.isValid).toBe(true);
    expect(res.title).toBe('Understand red-black tree rotations');
    expect(res.dueAt).toBeNull();
    expect(res.hasTime).toBe(false);
    expect(res.priority).toBe(0);
    expect(res.repeatRule).toBeNull();
    expect(res.projectName).toBeNull();
    expect(res.tagNames).toEqual([]);
  });
});