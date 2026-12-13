import { expect, test, type Locator, type Page, type TestInfo } from "@playwright/test";
import { measureClef, measureClefButton, openApp, showEndScreen, startSession, waitForCanvasSettled, type ClefId } from "./helpers";

/**
 * Expected clef glyph extents in staff indices (0 = bottom line, 8 = top line), derived from
 * the Noto Music glyph outlines (250 font units = 1 staff space = 2 staff indices):
 *   treble: baseline on the bottom line, glyph -398..1334 units  → G curl on the 2nd line
 *   bass:   baseline at index 0.84,      glyph  101..900  units  → dots either side of the 4th (F) line
 *   alto:   baseline on the bottom line, glyph  -10..1012 units  → centre on the middle (C) line
 *   tenor:  baseline at index 2,         glyph  -10..1012 units  → centre on the 4th (C) line
 * A clef drawn one line too high/low is off by 2 indices, so a 0.5 tolerance catches it while
 * allowing for anti-aliasing and staff-line pixels hiding the glyph's very edge.
 */
const EXPECTED: Record<ClefId, { top: number; bottom: number }> = {
  treble: { top: 10.67, bottom: -3.18 },
  bass: { top: 8.04, bottom: 1.65 },
  alto: { top: 8.1, bottom: -0.08 },
  tenor: { top: 10.1, bottom: 1.92 },
};
const TOLERANCE = 0.5;

/** Asserts each element is entirely inside the visible viewport (not clipped or off-screen). */
async function expectFullyVisible(locators: Locator[]) {
  for (const locator of locators) {
    await expect(locator).toBeVisible();
    await expect(locator).toBeInViewport({ ratio: 1 });
  }
}

/** Attaches a screenshot to the HTML report so every iPad screen can be reviewed by eye. */
async function attachScreenshot(page: Page, testInfo: TestInfo, name: string) {
  await testInfo.attach(name, { body: await page.screenshot(), contentType: "image/png" });
}

test.beforeEach(async ({ page }) => {
  await openApp(page);
});

test("Noto Music web font is loaded", async ({ page }) => {
  expect(await page.evaluate(() => document.fonts.check('72px "Noto Music"', "𝄞"))).toBe(true);
});

test.describe("clef placement", () => {
  for (const clef of Object.keys(EXPECTED) as ClefId[]) {
    test(`${clef} clef sits on the correct staff lines`, async ({ page }, testInfo) => {
      await startSession(page, clef);
      const m = await measureClef(page);
      await attachScreenshot(page, testInfo, `session-${clef}`);
      expect(Math.abs(m.glyphTop - EXPECTED[clef].top), `top was ${m.glyphTop}`).toBeLessThan(TOLERANCE);
      expect(Math.abs(m.glyphBottom - EXPECTED[clef].bottom), `bottom was ${m.glyphBottom}`).toBeLessThan(TOLERANCE);
    });

    test(`${clef} clef is still correct after rotating`, async ({ page }) => {
      await startSession(page, clef);
      const size = page.viewportSize()!;
      await page.setViewportSize({ width: size.height, height: size.width });
      await waitForCanvasSettled(page);
      const m = await measureClef(page);
      expect(Math.abs(m.glyphTop - EXPECTED[clef].top), `top was ${m.glyphTop}`).toBeLessThan(TOLERANCE);
      expect(Math.abs(m.glyphBottom - EXPECTED[clef].bottom), `bottom was ${m.glyphBottom}`).toBeLessThan(TOLERANCE);
    });
  }
});

test.describe("clef picker buttons", () => {
  for (const clef of Object.keys(EXPECTED) as ClefId[]) {
    test(`${clef} button shows the clef on the correct lines`, async ({ page }) => {
      const m = await measureClefButton(page, `clef-${clef}`);
      // Same geometry as the main staff; the icon is small, so allow a little more for anti-aliasing.
      expect(Math.abs(m.glyphTop - EXPECTED[clef].top), `top was ${m.glyphTop}`).toBeLessThan(0.6);
      expect(Math.abs(m.glyphBottom - EXPECTED[clef].bottom), `bottom was ${m.glyphBottom}`).toBeLessThan(0.6);
    });
  }
});

test.describe("everything fits on screen", () => {
  test("clef screen", async ({ page }, testInfo) => {
    await attachScreenshot(page, testInfo, "flow-clef");
    await expectFullyVisible([
      page.locator(".clef-step .flow-title"),
      ...["treble", "bass", "alto", "tenor"].map((c) => page.locator(`#clef-${c}`)),
    ]);
    // The clef buttons should use the available width rather than being small and centred.
    const row = (await page.locator(".clef-toggle").boundingBox())!;
    const viewportWidth = page.viewportSize()!.width;
    expect(row.width).toBeGreaterThanOrEqual(Math.min(viewportWidth * 0.75, 990));
  });

  test("key signature screen", async ({ page }, testInfo) => {
    await page.locator("#clef-treble").click();
    await attachScreenshot(page, testInfo, "flow-key");
    await expectFullyVisible([
      page.locator(".key-step .flow-title"),
      ...["natural", "sharp", "flat", "sharp-2", "flat-2", "sharp-3", "flat-3"].map((s) => page.locator(`#sig-${s}`)),
    ]);
  });

  test("level screen", async ({ page }, testInfo) => {
    await page.locator("#clef-treble").click();
    await page.locator("#sig-natural").click();
    await attachScreenshot(page, testInfo, "flow-level");
    await expectFullyVisible([
      page.locator(".level-step .flow-title"),
      ...[1, 2, 3, 4].map((l) => page.locator(`#level-${l}`)),
    ]);
  });

  test("session screen", async ({ page }, testInfo) => {
    await startSession(page, "treble", "sharp-3");
    await attachScreenshot(page, testInfo, "session-treble-3-sharps");
    await expectFullyVisible([
      page.locator("#staff"),
      page.locator("#play-note"),
      page.locator("#restart-flow"),
      page.locator("#progress-label"),
      page.locator(".progress-track"),
    ]);
  });

  test("session screen while listening: staff fills the height, progress bar stays small", async ({ page }, testInfo) => {
    await openApp(page, { mic: "silent" });
    await startSession(page, "treble");
    await expect(page.locator("#status")).toHaveText(/Listening/);
    await waitForCanvasSettled(page);
    await attachScreenshot(page, testInfo, "session-listening");
    await expectFullyVisible([page.locator("#staff"), page.locator("#play-note"), page.locator("#restart-flow"), page.locator(".progress-track")]);
    const viewportHeight = page.viewportSize()!.height;
    const bar = (await page.locator("#session-bar").boundingBox())!;
    const stage = (await page.locator(".stage").boundingBox())!;
    expect(bar.height, "progress bar height").toBeLessThan(110);
    expect(stage.height, "staff panel height").toBeGreaterThan(viewportHeight * 0.7);
  });

  test("session screen with microphone prompt", async ({ page }) => {
    await startSession(page, "bass");
    // getUserMedia is rejected in tests, so the "enable microphone" button must be reachable.
    const mic = page.locator("#mic-fallback");
    if (await mic.isVisible()) {
      await expectFullyVisible([mic]);
    }
  });

  test("well done screen", async ({ page }, testInfo) => {
    await startSession(page, "treble");
    await showEndScreen(page);
    await attachScreenshot(page, testInfo, "end-screen");
    await expectFullyVisible([
      page.locator(".end-content"),
      page.locator(".end-monkey img"),
      page.locator(".end-text"),
      page.locator(".end-stars"),
      page.locator(".end-stats"),
      page.locator("#redo-session"),
    ]);
    await page.locator("#redo-session").click();
    await expect(page.locator("#end-screen")).toBeHidden();
    await expectFullyVisible([page.locator("#clef-treble")]);
  });
});
