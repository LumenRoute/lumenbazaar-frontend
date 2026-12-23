import { expect, test } from "@playwright/test";

import { PRIMARY_ROUTES } from "../fixtures/routes";
import { expectNoHorizontalScroll, expectReachable, REFLOW_VIEWPORTS } from "../fixtures/reflow";

for (const viewport of REFLOW_VIEWPORTS) {
  test.describe(`reflow at ${viewport.name}`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ height: viewport.height, width: viewport.width });
    });

    for (const { name, path } of PRIMARY_ROUTES) {
      test(`${name} (${path}) does not scroll horizontally`, async ({ page }, testInfo) => {
        await page.goto(path);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await expectNoHorizontalScroll(page, path, viewport, testInfo);
      });
    }

    test("seller wizard error summary and primary action stay reachable", async ({
      page
    }, testInfo) => {
      const route = "/seller/new-resource";
      await page.goto(route);

      const next = page.getByRole("button", { name: /Continue to pricing/ });
      await expectReachable(next, "Continue to pricing", route, viewport);
      await next.click();

      const summary = page.getByRole("region", { name: /fix the following validation errors/i });
      await expect(summary).toBeVisible();
      for (const link of await summary.getByRole("button").all()) {
        await expectReachable(link, `Error "${await link.innerText()}"`, route, viewport);
      }
      await expectReachable(next, "Continue to pricing after errors", route, viewport);
      await expectNoHorizontalScroll(page, `${route} with errors`, viewport, testInfo);
    });

    test("playground actions and error message stay reachable", async ({ page }, testInfo) => {
      const route = "/playground";
      // Fails the synthetic endpoint the same way on every run.
      await page.route(/lumenbazaar\.dev/, (request) => request.abort("connectionrefused"));
      await page.goto(route);

      for (const name of ["Simulation", "Wallet draft", "Live 402"]) {
        await expectReachable(
          page
            .getByRole("group", { name: "Authorization mode" })
            .getByRole("button", { exact: true, name }),
          name,
          route,
          viewport
        );
      }

      await page.getByRole("button", { exact: true, name: "Live 402" }).click();
      const error = page.getByRole("main").getByRole("alert").first();
      await expectReachable(error, "Error message", route, viewport);
      await expectNoHorizontalScroll(page, `${route} with an error`, viewport, testInfo);
    });

    test("transaction detail dialog keeps its sticky close control operable", async ({
      page
    }, testInfo) => {
      const route = "/transactions";
      await page.goto(route);
      await page.getByRole("button", { name: "View details" }).first().click();

      const dialog = page.getByRole("dialog", { name: "Transaction detail" });
      const close = dialog.getByRole("button", { name: "Close transaction details" });
      await expectReachable(close, "Close", route, viewport);
      await expectReachable(
        dialog.getByRole("heading", { name: "Evidence" }),
        "Last section",
        route,
        viewport
      );
      // The header is sticky, so it must still be usable after scrolling to the end.
      await expectReachable(close, "Close after scrolling", route, viewport);
      await expectNoHorizontalScroll(page, `${route} with details open`, viewport, testInfo);

      await close.click();
      await expect(dialog).toBeHidden();
    });

    test("command palette dialog keeps every command reachable", async ({ page }) => {
      const route = "/transactions";
      await page.goto(route);

      const dialog = page.getByRole("dialog", { name: "Command palette" });
      // A click before hydration does nothing, so repeat it until the dialog opens.
      await expect(async () => {
        if (!(await dialog.isVisible())) {
          await page.getByRole("button", { name: /Open command palette/ }).click({ timeout: 500 });
        }
        await expect(dialog).toBeVisible({ timeout: 500 });
      }).toPass();

      await expectReachable(dialog.getByRole("combobox"), "Search", route, viewport);
      await expectReachable(dialog.getByRole("option").last(), "Last command", route, viewport);
    });
  });
}
