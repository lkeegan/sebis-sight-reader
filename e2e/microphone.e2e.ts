import { expect, test } from "@playwright/test";
import { allowMicrophone, openApp, startSession } from "./helpers";

// Kept separate from ipad.e2e.ts, whose beforeEach opens the app with a working microphone.

test("starting is locked until the microphone is enabled", async ({ page }, testInfo) => {
  await openApp(page, { mic: "denied" });
  const clefButtons = ["treble", "bass", "alto", "tenor"].map((c) => page.locator(`#clef-${c}`));
  for (const button of clefButtons) await expect(button).toBeDisabled();
  await expect(page.locator("#status")).toHaveText(/microphone/i);
  await testInfo.attach("flow-clef-no-mic", { body: await page.screenshot(), contentType: "image/png" });
  for (const locator of [page.locator("#mic-fallback"), page.locator("#status"), ...clefButtons]) {
    await expect(locator).toBeInViewport({ ratio: 1 });
  }

  // The user allows the microphone and taps the button.
  await allowMicrophone(page);
  await page.locator("#mic-fallback").click();
  for (const button of clefButtons) await expect(button).toBeEnabled();
  await expect(page.locator("#mic-fallback")).toBeHidden();
  await expect(page.locator("#status")).toBeHidden();
  await startSession(page, "bass");
  await expect(page.locator("#staff")).toBeVisible();
});
