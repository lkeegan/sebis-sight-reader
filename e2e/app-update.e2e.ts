import { expect, test, type Page } from "@playwright/test";
import { prepareDeterministicApp, startSession } from "./helpers";

const NEW_BUILD_HTML = '<!doctype html><script type="module" src="/sebis-sight-reader/assets/index-NEWBUILD.js"></script>';

/** Makes the app's update check see a newer deploy (or pass through to the real server). */
async function fakeLiveIndex(page: Page, state: { newer: boolean }) {
  await page.route("**/index.html?update-check=*", (route) =>
    state.newer ? route.fulfill({ contentType: "text/html", body: NEW_BUILD_HTML }) : route.continue(),
  );
}

function countLoads(page: Page) {
  const counter = { loads: 0 };
  page.on("load", () => (counter.loads += 1));
  return counter;
}

const becomeVisible = (page: Page) => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));

test("reloads into a newer deploy automatically, once", async ({ page }) => {
  await prepareDeterministicApp(page);
  await fakeLiveIndex(page, { newer: true });
  const counter = countLoads(page);
  await page.goto("./");
  // The check on start-up finds the newer build and reloads...
  await expect.poll(() => counter.loads).toBe(2);
  // ...but if the reload still serves the old page, it must not loop.
  await page.waitForTimeout(1500);
  await becomeVisible(page);
  await page.waitForTimeout(1000);
  expect(counter.loads).toBe(2);
  await expect(page.locator("#clef-treble")).toBeVisible();
});

test("never reloads during a session; applies the update back at the start", async ({ page }) => {
  await prepareDeterministicApp(page);
  const state = { newer: false };
  await fakeLiveIndex(page, state);
  const counter = countLoads(page);
  await page.goto("./");
  await startSession(page, "treble");
  await page.waitForTimeout(500);
  expect(counter.loads).toBe(1);

  // A deploy happens while practising; the iPad app is switched away from and back to.
  state.newer = true;
  await becomeVisible(page);
  await page.waitForTimeout(1500);
  expect(counter.loads).toBe(1);
  await expect(page.locator("#staff")).toBeVisible();

  // Leaving the session (X button) applies the update.
  await page.locator("#restart-flow").click();
  await expect.poll(() => counter.loads).toBe(2);
  await expect(page.locator("#clef-treble")).toBeVisible();
});
