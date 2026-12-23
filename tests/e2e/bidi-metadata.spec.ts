import { expect, test } from "@playwright/test";

import { stellarNetworks } from "../../src/config/networks";
import {
  createEmptyDraft,
  exportResourceDraftToJson,
  updateDraft
} from "../../src/services/resource-creation";

const RLO = "\u202e";

test("wizard names hidden direction controls and keeps the schema value", async ({ page }) => {
  const testnet = stellarNetworks["stellar:testnet"];
  const draft = updateDraft(createEmptyDraft(), {
    amount: "0.05",
    assetCode: testnet.defaultAssetCode,
    assetIssuer: testnet.defaultAssetIssuer,
    description: "Synthetic data for bidi coverage.",
    inputSchema: {
      properties: { [`ci${RLO}ty`]: { type: "string" }, مدينة: { type: "string" } },
      type: "object"
    },
    name: "Synthetic weather خدمة الطقس",
    network: testnet.id,
    outputSchema: { properties: { temp: { type: "number" } }, type: "object" },
    payTo: "GBZXN7PIRZGNMHGAIQW7QEJWW36L5CVVNRYANMDW2G3QOF2VCR4DQSQE",
    routeTemplate: "/weather/{city}",
    type: "http",
    url: "https://example.test/weather"
  });

  await page.goto("/seller/new-resource");
  // A file chosen before hydration is ignored, so repeat it until the draft loads.
  await expect(async () => {
    await page.getByLabel("Import draft JSON file").setInputFiles({
      buffer: Buffer.from(exportResourceDraftToJson(draft)),
      mimeType: "application/json",
      name: "draft.json"
    });
    await expect(page.getByRole("textbox", { name: /Resource name/ })).toHaveValue(draft.name, {
      timeout: 500
    });
  }).toPass();
  // The step button shows its number instead of its name on narrow screens.
  await page.getByRole("button", { name: /^(Metadata|3)$/ }).click();

  await expect(
    page.getByText("Input schema contains hidden text-direction controls: U+202E RLO.")
  ).toBeVisible();
  const editor = page.getByRole("textbox").first();
  await expect(editor).toHaveValue(/ci\\u202ety/);
  await expect(editor).toHaveValue(/مدينة/);
  expect(JSON.parse(await editor.inputValue())).toEqual(draft.inputSchema);
});
