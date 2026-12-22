import { expect, type Locator, type Page, type TestInfo } from "@playwright/test";

export type ReflowViewport = { height: number; name: string; width: number };

/**
 * WCAG 1.4.10 reflow is measured at 320 CSS px. Browser zoom shrinks the
 * layout viewport, so 200 percent zoom on a 1280 x 720 window is laid out as
 * 640 x 360 CSS px.
 */
export const REFLOW_VIEWPORTS: ReflowViewport[] = [
  { height: 640, name: "320 CSS px", width: 320 },
  { height: 360, name: "200 percent zoom", width: 640 }
];

type OverflowReport = { offenders: string[]; pageWidth: number };

/** Measures the page and names the elements that push it wider than the viewport. */
async function measureOverflow(page: Page, width: number): Promise<OverflowReport> {
  return page.evaluate((viewportWidth) => {
    const scrollsOnItsOwn = (element: Element) => {
      for (let parent = element.parentElement; parent; parent = parent.parentElement) {
        if (parent === document.body) return false;
        if (getComputedStyle(parent).overflowX !== "visible") return true;
      }
      return false;
    };
    const describe = (element: Element) => {
      const bounds = element.getBoundingClientRect();
      const text = (element.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 40);
      return `<${element.tagName.toLowerCase()} class="${element.getAttribute("class") ?? ""}"> "${text}" spans ${Math.round(bounds.left)}-${Math.round(bounds.right)} px`;
    };

    const wide = [...document.body.querySelectorAll("*")].filter((element) => {
      const bounds = element.getBoundingClientRect();
      return bounds.width > 0 && bounds.right > viewportWidth + 1 && !scrollsOnItsOwn(element);
    });

    return {
      // The innermost elements are the cause; their ancestors only follow.
      offenders: wide
        .filter((element) => !wide.some((other) => other !== element && element.contains(other)))
        .slice(0, 5)
        .map(describe),
      pageWidth: document.documentElement.scrollWidth
    };
  }, width);
}

export async function expectNoHorizontalScroll(
  page: Page,
  route: string,
  viewport: ReflowViewport,
  testInfo: TestInfo
) {
  const where = `${route} at ${viewport.name} (${viewport.width}x${viewport.height})`;
  const report = await measureOverflow(page, viewport.width);

  if (report.pageWidth > viewport.width) {
    await testInfo.attach(`overflow on ${where}`, {
      body: await page.screenshot({ fullPage: true }),
      contentType: "image/png"
    });
  }

  expect(
    report.pageWidth,
    `${where} scrolls horizontally.\n${report.offenders.join("\n")}`
  ).toBeLessThanOrEqual(viewport.width);
}

/** Fails when a control cannot be scrolled into view, or when something covers it. */
export async function expectReachable(
  control: Locator,
  name: string,
  route: string,
  viewport: ReflowViewport
) {
  const where = `${name} on ${route} at ${viewport.name} (${viewport.width}x${viewport.height})`;

  await expect(control, `${where} is not visible`).toBeVisible();

  const problem = await control.evaluate((element, viewportWidth) => {
    element.scrollIntoView({ block: "center", inline: "center" });
    const bounds = element.getBoundingClientRect();
    if (bounds.left < 0 || bounds.right > viewportWidth + 1) {
      return `is cut off, spanning ${Math.round(bounds.left)}-${Math.round(bounds.right)} px`;
    }

    const top = document.elementFromPoint(
      bounds.left + bounds.width / 2,
      bounds.top + bounds.height / 2
    );
    if (top === null) return "is outside the viewport";
    if (element.contains(top) || top.contains(element)) return null;
    return `is covered by <${top.tagName.toLowerCase()} class="${top.getAttribute("class") ?? ""}">`;
  }, viewport.width);

  expect(problem, `${where} ${problem}`).toBeNull();
}
