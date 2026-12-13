import {
  ParserService,
  type ParsedTaskDraft,
  type ParseTaskOptions,
} from '@/services/parser-service';

const VOICE_PREFIX_PATTERNS: readonly RegExp[] = [
  /^(?:hey|ok|okay)\s+dinacharya[,\s]*/i,
  /^(?:please\s+)?remind\s+me\s+to\s+/i,
  /^(?:please\s+)?remind\s+me\s+/i,
  /^(?:please\s+)?(?:add|create|make)\s+(?:a\s+)?(?:new\s+)?task\s+(?:to\s+|called\s+|named\s+)?/i,
  /^i\s+need\s+to\s+/i,
  /^don'?t\s+forget\s+to\s+/i,
];

export function normalizeVoiceTranscript(rawTranscript: string): string {
  let cleaned = rawTranscript.replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';

  for (const pattern of VOICE_PREFIX_PATTERNS) {
    if (pattern.test(cleaned)) {
      cleaned = cleaned.replace(pattern, '').trim();
    }
  }

  return cleaned.replace(/^[,.:;-]+|[,.:;-]+$/g, '').trim();
}

export function parseVoiceTaskTranscript(
  rawTranscript: string,
  options: ParseTaskOptions = {}
): ParsedTaskDraft {
  const normalized = normalizeVoiceTranscript(rawTranscript);
  const parsed = ParserService.parse(normalized, options);
  return {
    ...parsed,
    rawInput: rawTranscript,
  };
}

export interface SharedIntakeInput {
  text?: string | null;
  subject?: string | null;
  url?: string | null;
}

export interface ParsedSharedTaskDraft {
  isValid: boolean;
  title: string;
  notes: string;
  extractedUrl: string | null;
  dueAt: number | null;
  hasTime: boolean;
  priority: number;
  matchedProjectId: string | null;
  matchedTagIds: string[];
  repeatRule: string | null;
}

const URL_REGEX = /https?:\/\/[^\s<>"{}|\\^`[\]]+/i;

function summarizeUrlForTitle(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.replace(/^www\./i, '');
    const pathPart =
      parsed.pathname && parsed.pathname !== '/'
        ? parsed.pathname.replace(/\/$/, '').slice(0, 36)
        : '';
    return `Check ${host}${pathPart}`;
  } catch {
    return 'Check shared link';
  }
}

export function parseSharedContent(
  input: SharedIntakeInput,
  options: ParseTaskOptions = {}
): ParsedSharedTaskDraft {
  const rawText = (input.text ?? '').trim();
  const rawSubject = (input.subject ?? '').trim();
  const explicitUrl = (input.url ?? '').trim();

  if (!rawText && !rawSubject && !explicitUrl) {
    return {
      isValid: false,
      title: '',
      notes: '',
      extractedUrl: null,
      dueAt: null,
      hasTime: false,
      priority: 0,
      matchedProjectId: null,
      matchedTagIds: [],
      repeatRule: null,
    };
  }

  const urlMatch = explicitUrl || rawText.match(URL_REGEX)?.[0] || null;

  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  let headlineCandidate = rawSubject;
  const noteLines: string[] = [];

  if (!headlineCandidate && lines.length > 0) {
    const firstNonUrlLine = lines.find((line) => line !== urlMatch);
    if (firstNonUrlLine) {
      headlineCandidate = firstNonUrlLine.replace(URL_REGEX, '').trim();
    }
  }

  if (!headlineCandidate && urlMatch) {
    headlineCandidate = summarizeUrlForTitle(urlMatch);
  }

  for (const line of lines) {
    if (line !== headlineCandidate) {
      noteLines.push(line);
    }
  }

  if (urlMatch && !noteLines.some((l) => l.includes(urlMatch))) {
    noteLines.unshift(urlMatch);
  }

  const parsedTitle = ParserService.parse(headlineCandidate, options);
  const finalTitle = parsedTitle.isValid
    ? parsedTitle.title
    : headlineCandidate.slice(0, 180);

  return {
    isValid: finalTitle.trim().length > 0,
    title: finalTitle.trim(),
    notes: noteLines.join('\n').trim(),
    extractedUrl: urlMatch,
    dueAt: parsedTitle.dueAt,
    hasTime: parsedTitle.hasTime,
    priority: parsedTitle.priority,
    matchedProjectId: parsedTitle.matchedProjectId,
    matchedTagIds: parsedTitle.matchedTagIds,
    repeatRule: parsedTitle.repeatRule,
  };
}
