import { expect, test } from "@playwright/test";

test("compares retry evidence only within one verified payment session", async ({ page }, testInfo) => {
  await page.goto("/transactions");

  const unrelatedAttempt = page.getByRole("row").filter({ hasText: "attempt_rag_001" });
  await expect(
    unrelatedAttempt.getByRole("button", { name: "Compare same-session retry" })
  ).toHaveCount(0);

  const compareButton = page.getByRole("button", { name: "Compare same-session retry" }).first();
  await expect(compareButton).toBeVisible();
  await compareButton.click();

  await expect(page.getByRole("heading", { name: "Retry evidence comparison" })).toBeVisible();
  await expect(
    page.getByText(/verified matching payment-session evidence.*do not determine payment validity/i)
  ).toBeVisible();
  const evidenceRegion = page.getByRole("region", { name: "Retry comparison evidence" });
  await expect(evidenceRegion).toBeVisible();
  await expect(
    evidenceRegion.getByRole("table", { name: /Evidence comparison between attempts/ })
  ).toBeVisible();
  await expect(evidenceRegion.locator('tr[data-evidence-state="changed"]').first()).toBeVisible();
  await expect(evidenceRegion.locator('tr[data-evidence-state="unchanged"]').first()).toBeVisible();
  await expect(evidenceRegion.getByText("Evidence not recorded").first()).toBeVisible();
  await expect(evidenceRegion.getByText(/attempt_weather_(retry_)?001/)).toHaveCount(2);
  if ((page.viewportSize()?.width ?? 0) < 600) {
    const isHorizontallyScrollable = await evidenceRegion.evaluate(
      (element) => element.scrollWidth > element.clientWidth
    );
    expect(isHorizontallyScrollable).toBe(true);
  }

  await page.screenshot({ path: testInfo.outputPath("retry-comparison.png"), fullPage: true });
});
