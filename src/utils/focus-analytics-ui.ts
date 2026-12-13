import { toLocalDateKey } from '@/services/habit-service';

export interface RingGeometry {
  radius: number;
  circumference: number;
  strokeDashoffset: number;
  progress: number; // 0..1
}

export interface BarMetric {
  value: number;
  height: number; // px, clamped [0, maxHeight]
  ratio: number; // 0..1
}

export function computeFocusRingGeometry(params: {
  size: number;
  strokeWidth: number;
  remainingMs: number;
  totalMs: number;
}): RingGeometry {
  if (!Number.isFinite(params.size) || params.size <= 0) {
    throw new Error('Ring size must be a positive number');
  }
  if (!Number.isFinite(params.strokeWidth) || params.strokeWidth <= 0) {
    throw new Error('Ring strokeWidth must be a positive number');
  }

  const radius = Math.max(1, (params.size - params.strokeWidth) / 2);
  const circumference = 2 * Math.PI * radius;

  const safeTotal = params.totalMs > 0 ? params.totalMs : 1;
  const elapsed = Math.max(
    0,
    Math.min(safeTotal, safeTotal - Math.max(0, params.remainingMs))
  );
  const progress = Math.max(0, Math.min(1, elapsed / safeTotal));
  const strokeDashoffset = circumference * (1 - progress);

  return {
    radius,
    circumference,
    strokeDashoffset,
    progress,
  };
}

export function computeBarChartMetrics(
  values: readonly number[],
  maxBarHeight: number
): { maxValue: number; bars: BarMetric[] } {
  if (!Number.isFinite(maxBarHeight) || maxBarHeight <= 0) {
    throw new Error('maxBarHeight must be a positive number');
  }

  let rawMax = 0;
  for (const v of values) {
    if (Number.isFinite(v) && v > rawMax) {
      rawMax = v;
    }
  }

  const maxValue = rawMax > 0 ? rawMax : 1;
  const bars: BarMetric[] = values.map((v) => {
    const safeVal = Number.isFinite(v) && v > 0 ? v : 0;
    const ratio = safeVal / maxValue;
    return {
      value: safeVal,
      ratio,
      height: safeVal > 0 ? Math.max(4, Math.round(ratio * maxBarHeight)) : 0,
    };
  });

  return { maxValue: rawMax, bars };
}

export function buildBackupFilename(
  kind: 'json' | 'csv',
  nowMs: number = Date.now()
): string {
  const datePart = toLocalDateKey(nowMs);
  return kind === 'json'
    ? `dinacharya-backup-${datePart}.json`
    : `dinacharya-tasks-${datePart}.csv`;
}

export function formatBackupSummaryCounts(counts: {
  projects?: number;
  tasks?: number;
  habits?: number;
  focusSessions?: number;
}): string {
  const parts = [
    `${counts.projects ?? 0} projects`,
    `${counts.tasks ?? 0} tasks`,
    `${counts.habits ?? 0} habits`,
    `${counts.focusSessions ?? 0} focus sessions`,
  ];
  return parts.join(' · ');
}
