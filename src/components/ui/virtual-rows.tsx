"use client";

import { type ReactNode, type RefObject, useEffect, useRef, useState } from "react";

/**
 * Default ceiling on how many table rows are kept in the DOM at once. Tables
 * that can grow without bound pass their own budget (see
 * `TRANSACTION_ROW_DOM_BUDGET` in `@/services/dashboard`); this constant is the
 * self-contained fallback for callers that do not.
 */
export const DEFAULT_ROW_DOM_BUDGET = 24;

export interface RowWindow {
  /** Index of the first rendered row in the full data set. */
  start: number;
  /** Exclusive index of the last rendered row in the full data set. */
  end: number;
  /** Pixel height of the leading spacer that stands in for rows above `start`. */
  before: number;
  /** Pixel height of the trailing spacer that stands in for rows below `end`. */
  after: number;
  /** Number of real rows mounted — never exceeds the budget. */
  renderedCount: number;
  /** False when every row is mounted (the non-virtualized fallback). */
  isVirtualized: boolean;
}

export interface ComputeRowWindowInput {
  rowCount: number;
  rowHeight: number;
  scrollTop: number;
  overscan: number;
  budget: number;
}

const fullWindow = (rowCount: number): RowWindow => ({
  start: 0,
  end: rowCount,
  before: 0,
  after: 0,
  renderedCount: rowCount,
  isVirtualized: false
});

/**
 * Pure windowing maths. Given the scroll offset and a fixed row-height
 * estimate, returns which slice of rows to mount. The rendered count is capped
 * at the budget, so the DOM row count stays bounded no matter how large the
 * data set is. Sets at or below the budget are rendered in full (the
 * non-virtualized fallback), which keeps table semantics identical for the
 * common, small case.
 */
export function computeRowWindow({
  rowCount,
  rowHeight,
  scrollTop,
  overscan,
  budget
}: ComputeRowWindowInput): RowWindow {
  const safeBudget = Math.max(1, Math.floor(budget));

  if (rowCount <= safeBudget) {
    return fullWindow(rowCount);
  }

  const safeRowHeight = Math.max(1, rowHeight);
  const safeOverscan = Math.max(0, Math.floor(overscan));

  // The budget is a hard cap on mounted rows.
  const windowSize = Math.min(rowCount, safeBudget);
  const maxStart = rowCount - windowSize;
  const firstVisible = Math.floor(Math.max(0, scrollTop) / safeRowHeight);
  const start = Math.min(Math.max(firstVisible - safeOverscan, 0), maxStart);
  const end = start + windowSize;

  return {
    start,
    end,
    before: start * safeRowHeight,
    after: (rowCount - end) * safeRowHeight,
    renderedCount: windowSize,
    isVirtualized: true
  };
}

export interface UseRowVirtualizerOptions {
  rowCount: number;
  rowHeight: number;
  overscan?: number;
  budget?: number;
  scrollParentRef: RefObject<HTMLElement | null>;
  enabled?: boolean;
}

/**
 * Tracks the scroll offset of `scrollParentRef` and derives the row window from
 * it. Scroll handling is coalesced to one update per animation frame so that
 * recycling rows stays cheap during fast scrolling.
 */
export function useRowVirtualizer({
  rowCount,
  rowHeight,
  overscan = 6,
  budget = DEFAULT_ROW_DOM_BUDGET,
  scrollParentRef,
  enabled = true
}: UseRowVirtualizerOptions): RowWindow {
  const [scrollTop, setScrollTop] = useState(0);
  const frameRef = useRef<number | null>(null);

  const virtualized = enabled && rowCount > Math.max(1, Math.floor(budget));

  useEffect(() => {
    const element = scrollParentRef.current;
    if (!element || !virtualized) {
      return;
    }

    const handleScroll = () => {
      if (frameRef.current !== null) {
        return;
      }
      frameRef.current = window.requestAnimationFrame(() => {
        frameRef.current = null;
        setScrollTop(element.scrollTop);
      });
    };

    element.addEventListener("scroll", handleScroll, { passive: true });
    // Sync immediately in case the parent is already scrolled (restored view).
    setScrollTop(element.scrollTop);

    return () => {
      element.removeEventListener("scroll", handleScroll);
      if (frameRef.current !== null) {
        window.cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
      }
    };
  }, [scrollParentRef, virtualized, rowCount]);

  if (!enabled) {
    return fullWindow(rowCount);
  }

  return computeRowWindow({ rowCount, rowHeight, scrollTop, overscan, budget });
}

function SpacerRow({ height, columnCount }: { height: number; columnCount: number }) {
  if (height <= 0) {
    return null;
  }

  // A single full-width cell keeps the table's column model intact while
  // standing in for the height of the rows that are not mounted. It is hidden
  // from assistive technology because it carries no data.
  return (
    <tr aria-hidden="true" data-virtual-spacer="true">
      <td colSpan={columnCount} style={{ height, padding: 0, border: 0 }} />
    </tr>
  );
}

export interface VirtualizedTbodyProps<T> {
  items: readonly T[];
  /**
   * Renders one row. `index` is the row's absolute position in the full data
   * set (not the position within the mounted window) so callers can set a
   * correct `aria-rowindex`. The returned element must carry a stable `key`.
   */
  renderRow: (item: T, index: number) => ReactNode;
  /** Number of columns, used to span the virtual spacer rows. */
  columnCount: number;
  scrollParentRef: RefObject<HTMLElement | null>;
  /** Fixed row-height estimate in pixels used for spacer sizing. */
  rowHeight?: number;
  overscan?: number;
  budget?: number;
  /**
   * Forces the non-virtualized fallback (every row mounted). Callers can wire
   * this to an assistive-technology or reduced-motion preference when a fully
   * materialized table is required.
   */
  forceFallback?: boolean;
  className?: string;
}

/**
 * A `<tbody>` that mounts only the rows inside the current window and replaces
 * the rest with height-preserving spacer rows. When the data set fits within
 * the budget (or `forceFallback` is set) every row is rendered and the output
 * is identical to a plain `<tbody>`.
 */
export function VirtualizedTbody<T>({
  items,
  renderRow,
  columnCount,
  scrollParentRef,
  rowHeight = 88,
  overscan = 6,
  budget = DEFAULT_ROW_DOM_BUDGET,
  forceFallback = false,
  className
}: VirtualizedTbodyProps<T>) {
  const rowWindow = useRowVirtualizer({
    rowCount: items.length,
    rowHeight,
    overscan,
    budget,
    scrollParentRef,
    enabled: !forceFallback
  });

  const baseIndex = rowWindow.isVirtualized ? rowWindow.start : 0;
  const visible = rowWindow.isVirtualized ? items.slice(rowWindow.start, rowWindow.end) : items;

  return (
    <tbody className={className} data-virtualized={rowWindow.isVirtualized ? "true" : "false"}>
      {rowWindow.isVirtualized ? (
        <SpacerRow columnCount={columnCount} height={rowWindow.before} />
      ) : null}
      {visible.map((item, offset) => renderRow(item, baseIndex + offset))}
      {rowWindow.isVirtualized ? (
        <SpacerRow columnCount={columnCount} height={rowWindow.after} />
      ) : null}
    </tbody>
  );
}
