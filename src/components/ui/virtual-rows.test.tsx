import { fireEvent, render, screen, within } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { computeRowWindow, VirtualizedTbody } from "@/components/ui/virtual-rows";

describe("computeRowWindow", () => {
  it("renders every row when the set is within budget (non-virtualized fallback)", () => {
    const window = computeRowWindow({
      rowCount: 10,
      rowHeight: 100,
      scrollTop: 0,
      overscan: 6,
      budget: 24
    });

    expect(window.isVirtualized).toBe(false);
    expect(window.start).toBe(0);
    expect(window.end).toBe(10);
    expect(window.renderedCount).toBe(10);
    expect(window.before).toBe(0);
    expect(window.after).toBe(0);
  });

  it("mounts a bounded window at the top of a large set", () => {
    const window = computeRowWindow({
      rowCount: 500,
      rowHeight: 100,
      scrollTop: 0,
      overscan: 6,
      budget: 24
    });

    expect(window.isVirtualized).toBe(true);
    expect(window.start).toBe(0);
    expect(window.renderedCount).toBe(24);
    expect(window.before).toBe(0);
    expect(window.after).toBe((500 - 24) * 100);
  });

  it("clamps the window to the end of the set when scrolled to the bottom", () => {
    const window = computeRowWindow({
      rowCount: 500,
      rowHeight: 100,
      scrollTop: 500 * 100,
      overscan: 6,
      budget: 24
    });

    expect(window.end).toBe(500);
    expect(window.start).toBe(500 - 24);
    expect(window.after).toBe(0);
    expect(window.renderedCount).toBe(24);
  });

  it("never mounts more than the budget across the whole scroll range", () => {
    const rowCount = 1000;
    const rowHeight = 50;
    const budget = 24;

    for (let scrollTop = 0; scrollTop <= rowCount * rowHeight; scrollTop += 137) {
      const window = computeRowWindow({ rowCount, rowHeight, scrollTop, overscan: 6, budget });
      expect(window.renderedCount).toBeLessThanOrEqual(budget);
      expect(window.end - window.start).toBe(window.renderedCount);
      expect(window.start).toBeGreaterThanOrEqual(0);
      expect(window.end).toBeLessThanOrEqual(rowCount);
    }
  });

  it("treats a non-positive row height defensively", () => {
    const window = computeRowWindow({
      rowCount: 100,
      rowHeight: 0,
      scrollTop: 0,
      overscan: 6,
      budget: 24
    });

    expect(window.renderedCount).toBe(24);
    expect(Number.isFinite(window.after)).toBe(true);
  });
});

function Harness({
  count,
  budget = 24,
  forceFallback = false,
  rowHeight = 10,
  overscan = 2
}: {
  count: number;
  budget?: number;
  forceFallback?: boolean;
  rowHeight?: number;
  overscan?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const items = Array.from({ length: count }, (_, index) => ({ id: `row-${index}` }));

  return (
    <div data-testid="scroll" ref={ref} style={{ overflow: "auto" }}>
      <table aria-rowcount={count + 1}>
        <thead>
          <tr aria-rowindex={1}>
            <th>Header</th>
          </tr>
        </thead>
        <VirtualizedTbody
          budget={budget}
          columnCount={1}
          forceFallback={forceFallback}
          items={items}
          overscan={overscan}
          renderRow={(item, index) => (
            <tr aria-rowindex={index + 2} data-index={index} data-testid="data-row" key={item.id}>
              <td>
                <button data-testid={`btn-${index}`} type="button">
                  open {item.id}
                </button>
              </td>
            </tr>
          )}
          rowHeight={rowHeight}
          scrollParentRef={ref}
        />
      </table>
    </div>
  );
}

function dataRows() {
  return screen.queryAllByTestId("data-row");
}

describe("VirtualizedTbody", () => {
  beforeEach(() => {
    // Run animation-frame callbacks synchronously so scroll updates settle.
    window.requestAnimationFrame = ((cb: FrameRequestCallback) => {
      cb(0);
      return 1;
    }) as typeof window.requestAnimationFrame;
    window.cancelAnimationFrame = (() => {}) as typeof window.cancelAnimationFrame;
  });

  afterEach(() => {
    const el = screen.queryByTestId("scroll");
    if (el) {
      el.scrollTop = 0;
    }
  });

  it("renders every row below the budget without spacers", () => {
    render(<Harness budget={24} count={5} />);

    expect(dataRows()).toHaveLength(5);
    expect(document.querySelector("[data-virtual-spacer]")).toBeNull();
    expect(document.querySelector("tbody")?.getAttribute("data-virtualized")).toBe("false");
  });

  it("caps mounted rows at the budget for a large set", () => {
    render(<Harness budget={24} count={500} />);

    expect(dataRows().length).toBeLessThanOrEqual(24);
    expect(document.querySelector("tbody")?.getAttribute("data-virtualized")).toBe("true");
    // Spacer rows preserve scroll height and carry no data for screen readers.
    const spacer = document.querySelector("[data-virtual-spacer]");
    expect(spacer).toBeTruthy();
    expect(spacer?.getAttribute("aria-hidden")).toBe("true");
    // Table-level row count still reflects the full set.
    expect(screen.getByRole("table").getAttribute("aria-rowcount")).toBe("501");
  });

  it("gives recycled rows a correct absolute aria-rowindex after scrolling", () => {
    render(<Harness budget={24} count={500} overscan={2} rowHeight={10} />);

    const scroll = screen.getByTestId("scroll");
    scroll.scrollTop = 2000; // firstVisible = 200
    fireEvent.scroll(scroll);

    const rows = dataRows();
    const firstIndex = Number(rows[0].getAttribute("data-index"));
    expect(firstIndex).toBe(198); // 200 - overscan(2)

    // aria-rowindex is header-relative (header = 1), so absolute index + 2.
    const firstButton = within(rows[0]).getByRole("button");
    expect(firstButton).toHaveTextContent("open row-198");
    expect(rows[0].getAttribute("aria-rowindex")).toBe("200");
    expect(rows.length).toBeLessThanOrEqual(24);
  });

  it("keeps focus on a row that stays within the window during a small scroll", () => {
    render(<Harness budget={24} count={500} overscan={4} rowHeight={10} />);

    const scroll = screen.getByTestId("scroll");
    scroll.scrollTop = 1000; // firstVisible = 100, window ~ [96, 120)
    fireEvent.scroll(scroll);

    const target = screen.getByTestId("btn-104");
    target.focus();
    expect(document.activeElement).toBe(target);

    // Scroll a few pixels — less than one row — so the window is unchanged.
    scroll.scrollTop = 1003;
    fireEvent.scroll(scroll);

    expect(document.activeElement).toBe(screen.getByTestId("btn-104"));
  });

  it("forces the non-virtualized fallback when requested", () => {
    render(<Harness budget={24} count={200} forceFallback />);

    expect(dataRows()).toHaveLength(200);
    expect(document.querySelector("tbody")?.getAttribute("data-virtualized")).toBe("false");
    expect(document.querySelector("[data-virtual-spacer]")).toBeNull();
  });
});
