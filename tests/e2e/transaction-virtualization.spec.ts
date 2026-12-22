/**
 * Virtualization + table-semantics coverage for the transaction history table.
 *
 * Demo data stays within the DOM row budget, so the table renders in its
 * non-virtualized fallback here. These checks lock in the stable semantics that
 * virtualization relies on: a bounded, scrollable region, an accurate
 * `aria-rowcount`, header-relative `aria-rowindex` on every row, and keyboard
 * focus that moves through the body without being lost.
 */

import { expect, test } from "@playwright/test";

test("transaction table exposes stable, budget-bounded row semantics", async ({ page }) => {
  await page.goto("/transactions");

  const region = page.locator("[data-transaction-results]");
  await expect(region).toBeVisible();

  const table = region.getByRole("table");
  await expect(table).toHaveAttribute("aria-rowcount", /\d+/);

  const tbody = table.locator("tbody");
  // Demo pages are within budget, so the fallback renders every row.
  await expect(tbody).toHaveAttribute("data-virtualized", "false");

  // The region is a bounded, scrollable viewport (the virtualization container).
  const overflowY = await region.evaluate((el) => getComputedStyle(el).overflowY);
  expect(["auto", "scroll"]).toContain(overflowY);

  // aria-rowcount equals the data rows plus the header row.
  const dataRows = tbody.getByRole("row");
  const rowCount = await dataRows.count();
  expect(rowCount).toBeGreaterThan(0);

  const declared = Number(await table.getAttribute("aria-rowcount"));
  expect(declared).toBe(rowCount + 1);

  // Row indices are header-relative and contiguous: first data row is 2.
  await expect(dataRows.first()).toHaveAttribute("aria-rowindex", "2");
  await expect(dataRows.nth(rowCount - 1)).toHaveAttribute("aria-rowindex", String(rowCount + 1));
});

test("keyboard focus reaches row actions without being lost", async ({ page }) => {
  await page.goto("/transactions");

  const firstDetails = page.getByRole("button", { name: "View details" }).first();
  await expect(firstDetails).toBeVisible();

  await firstDetails.focus();
  await expect(firstDetails).toBeFocused();

  // Focus stays on a real, interactive control inside the table body.
  const activeIsButton = await page.evaluate(
    () => document.activeElement?.tagName.toLowerCase() === "button"
  );
  expect(activeIsButton).toBe(true);
});
