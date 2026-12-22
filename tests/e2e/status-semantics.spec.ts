import { expect, test } from "@playwright/test";

const operationalRoutes = [
  "/transactions",
  "/operators",
  "/operators/health",
  "/operators/conformance"
];

for (const route of operationalRoutes) {
  test(`${route} status badges have an icon, text, and readable contrast`, async ({ page }) => {
    await page.goto(route);
    const badges = page.locator("[data-tone]:has(svg)");
    await expect(badges.first()).toBeVisible();

    const problems = await badges.evaluateAll((elements) => {
      const canvas = document.createElement("canvas");
      const context = canvas.getContext("2d", { willReadFrequently: true })!;
      const luminance = (color: string) => {
        context.fillStyle = color;
        context.fillRect(0, 0, 1, 1);
        const [red, green, blue] = [...context.getImageData(0, 0, 1, 1).data].map((channel) => {
          const value = channel / 255;
          return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * red! + 0.7152 * green! + 0.0722 * blue!;
      };

      return elements.flatMap((element) => {
        const style = getComputedStyle(element);
        const [light, dark] = [luminance(style.color), luminance(style.backgroundColor)].sort(
          (left, right) => right - left
        );
        const ratio = (light! + 0.05) / (dark! + 0.05);
        const text = element.textContent?.trim() ?? "";
        return text === "" || ratio < 4.5 ? [`"${text}" has contrast ${ratio.toFixed(2)}`] : [];
      });
    });

    expect(problems).toEqual([]);
  });
}

test("forced colors keep status tones and chart series distinct", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" });
  await page.goto("/transactions");
  await expect(page.locator('[data-tone="danger"]').first()).toBeVisible();

  const borders = await page.evaluate(() =>
    ["success", "info", "warning", "danger"].map((tone) => {
      const badge = document.createElement("span");
      badge.dataset.tone = tone;
      document.body.append(badge);
      const { borderTopStyle, borderTopWidth } = getComputedStyle(badge);
      badge.remove();
      return `${borderTopStyle} ${borderTopWidth}`;
    })
  );
  expect(new Set(borders).size).toBe(4);

  await page.goto("/");
  const fills = await Promise.all(
    ["positive", "negative"].map((series) =>
      page
        .locator(`[data-viz-bar="${series}"]`)
        .first()
        .evaluate((bar) => {
          const style = getComputedStyle(bar);
          return `${style.backgroundColor} ${style.backgroundImage}`;
        })
    )
  );
  expect(fills[0]).not.toBe(fills[1]);
});
