import { expect, test, type Page } from "@playwright/test";

async function openFilteredList(page: Page) {
  await page.goto("/transactions");
  // A selection made before hydration is lost, so repeat it until the page reacts.
  await expect(async () => {
    await page.getByRole("combobox", { name: "Status" }).selectOption("settled");
    await expect(page).toHaveURL(/status=settled/, { timeout: 500 });
  }).toPass();
}

test("browser back restores filters, focus, and scroll after leaving through a row", async ({
  page
}) => {
  await openFilteredList(page);
  const trigger = page.locator("[data-transaction-id]").last();
  const id = await trigger.getAttribute("data-transaction-id");
  const row = page.getByRole("row").filter({ has: trigger });

  await row.locator('a[href^="/resources/"]').click();
  await expect(page.getByRole("heading", { name: "Resource detail" })).toBeVisible();
  await page.goBack();

  await expect(page.getByRole("combobox", { name: "Status" })).toHaveValue("settled");
  await expect(page.locator(`[data-transaction-id="${id}"]`)).toBeFocused();
  await expect(page.locator(`[data-transaction-id="${id}"]`)).toBeInViewport();
});

test("the in-app transactions link restores the same view", async ({ page }) => {
  await openFilteredList(page);
  const trigger = page.locator("[data-transaction-id]").first();
  const id = await trigger.getAttribute("data-transaction-id");

  await page.getByRole("row").filter({ has: trigger }).locator('a[href^="/resources/"]').click();
  await expect(page.getByRole("heading", { name: "Resource detail" })).toBeVisible();
  await page.locator('a[href="/transactions"]:visible').first().click();

  await expect(page).toHaveURL(/status=settled/);
  await expect(page.getByRole("combobox", { name: "Status" })).toHaveValue("settled");
  await expect(page.locator(`[data-transaction-id="${id}"]`)).toBeFocused();
});

test("browser back closes transaction details and returns to the row", async ({ page }) => {
  await openFilteredList(page);
  const trigger = page.locator("[data-transaction-id]").first();
  await trigger.click();
  await expect(page.getByRole("dialog", { name: "Transaction detail" })).toBeVisible();

  await page.goBack();

  await expect(page.getByRole("dialog", { name: "Transaction detail" })).toBeHidden();
  await expect(page).toHaveURL(/\/transactions\?status=settled$/);
  await expect(trigger).toBeFocused();
});

test("a direct link does not inherit the previous view", async ({ page }) => {
  await openFilteredList(page);
  await page.locator('[data-transaction-results] a[href^="/resources/"]').first().click();
  await expect(page.getByRole("heading", { name: "Resource detail" })).toBeVisible();

  await page.goto("/transactions");

  await expect(page.locator("[data-transaction-id]").first()).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Status" })).toHaveValue("all");
  await expect(page.locator("[data-transaction-id]:focus")).toHaveCount(0);
});
