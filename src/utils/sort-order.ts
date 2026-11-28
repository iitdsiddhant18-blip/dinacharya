export const SORT_ORDER_STEP = 1024;
export const SORT_ORDER_MIN_GAP = 1e-4;

export interface MidpointResult {
  sortOrder: number;
  needsRebalance: boolean;
}

export interface MoveSortOrderResult extends MidpointResult {
  changed: boolean;
}

export function computeMidpointSortOrder(
  prev: number | null,
  next: number | null
): MidpointResult {
  if (prev === null && next === null) {
    return { sortOrder: SORT_ORDER_STEP, needsRebalance: false };
  }
  if (prev === null && next !== null) {
    return { sortOrder: next - SORT_ORDER_STEP, needsRebalance: false };
  }
  if (prev !== null && next === null) {
    return { sortOrder: prev + SORT_ORDER_STEP, needsRebalance: false };
  }

  const lower = prev as number;
  const upper = next as number;
  const gap = upper - lower;

  if (gap <= SORT_ORDER_MIN_GAP) {
    return {
      sortOrder: lower + gap / 2,
      needsRebalance: true,
    };
  }

  return {
    sortOrder: lower + gap / 2,
    needsRebalance: false,
  };
}

export function rebalanceSortOrders(count: number): number[] {
  if (!Number.isInteger(count) || count < 0) {
    throw new Error('Count must be a non-negative integer');
  }
  const result: number[] = [];
  for (let i = 0; i < count; i++) {
    result.push((i + 1) * SORT_ORDER_STEP);
  }
  return result;
}

/**
 * Given the current ordered array of sortOrder numbers and a move from `fromIndex` to `toIndex`,
 * computes the new sortOrder for the moved item and whether the list needs rebalancing.
 */
export function computeMoveSortOrder(
  orderedSortOrders: readonly number[],
  fromIndex: number,
  toIndex: number
): MoveSortOrderResult {
  const len = orderedSortOrders.length;
  if (
    !Number.isInteger(fromIndex) ||
    !Number.isInteger(toIndex) ||
    fromIndex < 0 ||
    fromIndex >= len ||
    toIndex < 0 ||
    toIndex >= len
  ) {
    throw new Error(`Move indices out of bounds: from=${fromIndex}, to=${toIndex}, len=${len}`);
  }

  if (fromIndex === toIndex) {
    return {
      sortOrder: orderedSortOrders[fromIndex],
      needsRebalance: false,
      changed: false,
    };
  }

  const remaining = orderedSortOrders.filter((_, idx) => idx !== fromIndex);
  const prev = toIndex > 0 ? remaining[toIndex - 1] : null;
  const next = toIndex < remaining.length ? remaining[toIndex] : null;
  const midpoint = computeMidpointSortOrder(prev, next);

  return {
    ...midpoint,
    changed: true,
  };
}
