import { expect, type Page } from "@playwright/test";
import { PNG } from "pngjs";

export type ClefId = "treble" | "bass" | "alto" | "tenor";

/**
 * Makes the app deterministic for UI tests:
 * - Math.random is replaced by a seeded PRNG so the target note is always the same.
 * - getUserMedia returns a silent stream by default, so the app runs as if the microphone were
 *   allowed; with mic = "denied" it rejects (start locked, "enable microphone" state).
 */
export async function prepareDeterministicApp(page: Page, seed = 1234, mic: "denied" | "silent" = "silent") {
  await page.addInitScript(({ initialSeed, micMode }: { initialSeed: number; micMode: string }) => {
    let state = initialSeed >>> 0;
    Math.random = () => {
      // mulberry32
      state = (state + 0x6d2b79f5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    // Patch the prototype: WebKit can drop properties set on the navigator.mediaDevices
    // object itself once its JS wrapper is garbage-collected.
    let allowed = micMode === "silent";
    const fakeGetUserMedia = async () => {
      // A working but silent microphone: the app starts listening, as on a real device.
      if (allowed) return new AudioContext().createMediaStreamDestination().stream;
      throw new DOMException("blocked in tests", "NotAllowedError");
    };
    if (typeof MediaDevices !== "undefined") {
      MediaDevices.prototype.getUserMedia = fakeGetUserMedia;
    } else {
      Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia: fakeGetUserMedia } });
    }
    (window as Window & { __allowMicrophone?: () => void }).__allowMicrophone = () => {
      allowed = true;
    };
  }, { initialSeed: seed, micMode: mic });
}

/** Simulates the user granting microphone access (e.g. in the permission prompt or Settings). */
export async function allowMicrophone(page: Page) {
  await page.evaluate(() => (window as Window & { __allowMicrophone?: () => void }).__allowMicrophone?.());
}

export async function openApp(page: Page, { mic = "silent" }: { mic?: "denied" | "silent" } = {}) {
  await prepareDeterministicApp(page, 1234, mic);
  await page.goto("./");
  await page.evaluate(() => document.fonts.load('72px "Noto Music"', "𝄞𝄢𝄡♯♭"));
  if (mic === "silent") {
    // Sessions can only start once the microphone is listening.
    await expect(page.locator("#clef-treble")).toBeEnabled();
  }
}

/** Clicks through clef → key signature → level and waits for the staff to be drawn. */
export async function startSession(page: Page, clef: ClefId, signature = "natural", level = 1) {
  await page.locator(`#clef-${clef}`).click();
  await page.locator(`#sig-${signature}`).click();
  await page.locator(`#level-${level}`).click();
  await expect(page.locator("#staff")).toBeVisible();
  await waitForCanvasSettled(page);
}

/** Waits until the canvas backing store matches its laid-out size (resizeCanvas ran on rAF). */
export async function waitForCanvasSettled(page: Page) {
  await page.waitForFunction(() => {
    const canvas = document.querySelector<HTMLCanvasElement>("#staff");
    if (!canvas) return false;
    const { width } = canvas.getBoundingClientRect();
    return width > 0 && canvas.width === Math.floor(width * (window.devicePixelRatio || 1));
  });
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

export interface ClefMeasurement {
  /** Screenshot-pixel y of the 5 staff lines, top to bottom. */
  lines: number[];
  /** Top/bottom of the clef glyph, as staff indices (0 = bottom line, 8 = top line). */
  glyphTop: number;
  glyphBottom: number;
}

/**
 * Screenshots the staff canvas and measures where the clef glyph is drawn relative to the
 * staff lines, in staff indices, so the result is independent of devicePixelRatio.
 * (A screenshot is used rather than getImageData: it checks what is actually on screen, and
 * WebKit's canvas readback can return blank pixels when many test workers run in parallel.)
 */
export async function measureClef(page: Page): Promise<ClefMeasurement> {
  let result: ClefMeasurement | undefined;
  let attempt = 0;
  await expect(async () => {
    if (attempt++ > 0) {
      // Headless WebKit (WPE) occasionally fails to allocate a large canvas backing store and
      // leaves it blank. A resize makes the app reallocate the canvas and redraw.
      await page.evaluate(() => window.dispatchEvent(new Event("resize")));
      await waitForCanvasSettled(page);
    }
    result = analyseStaff(PNG.sync.read(await page.locator("#staff").screenshot()));
  }).toPass({ timeout: 10_000 });
  return result!;
}

interface AnalyseOptions {
  /** Max R+G+B for a staff-line pixel (the button staff lines are light grey). */
  lineThreshold: number;
  /** Share of the image width a row must cover to count as a staff line. */
  lineFraction: number;
  /** Look for the clef only just right of where the lines start (canvas) or anywhere (icon). */
  clefAtLineStart: boolean;
}

/** Measures the clef on a clef-picker button (light SVG staff lines, glyph centred). */
export async function measureClefButton(page: Page, id: string): Promise<ClefMeasurement> {
  const png = PNG.sync.read(await page.locator(`#${id}`).screenshot());
  return analyseStaff(png, { lineThreshold: 720, lineFraction: 0.5, clefAtLineStart: false });
}

function analyseStaff(
  { width, height, data }: { width: number; height: number; data: Uint8Array },
  { lineThreshold, lineFraction, clefAtLineStart }: AnalyseOptions = {
    lineThreshold: 300,
    lineFraction: 0.4,
    clefAtLineStart: true,
  },
): ClefMeasurement {
  const sum = (x: number, y: number) => {
    const i = (y * width + x) * 4;
    return data[i] + data[i + 1] + data[i + 2];
  };
  const dark = (x: number, y: number) => sum(x, y) < 300;
  const lineLike = (x: number, y: number) => sum(x, y) < lineThreshold;

  // Staff lines: rows where a large share of pixels is dark.
  const lineRows: number[] = [];
  // Skip the outermost rows, where a button's border would look like a staff line.
  const edge = Math.ceil(height * 0.04);
  for (let y = edge; y < height - edge; y += 1) {
    let count = 0;
    for (let x = 0; x < width; x += 1) if (lineLike(x, y)) count += 1;
    if (count > width * lineFraction) lineRows.push(y);
  }
  const groups: number[][] = [];
  for (const y of lineRows) {
    const last = groups[groups.length - 1];
    if (last && y - last[last.length - 1] <= 1) last.push(y);
    else groups.push([y]);
  }
  const lines = groups.map((g) => (g[0] + g[g.length - 1]) / 2);
  if (lines.length !== 5) {
    throw new Error(`Expected 5 staff lines, found ${lines.length}: ${JSON.stringify(lines)}`);
  }
  const isLineRow = new Set(groups.flat());

  // The clef sits at the left end of the staff lines.
  const midRow = Math.round(lines[2]);
  let lineStart = 0;
  while (lineStart < width && !lineLike(lineStart, midRow)) lineStart += 1;
  const space = (lines[4] - lines[0]) / 4;
  const x0 = clefAtLineStart ? Math.round(lineStart + space * 0.4) : 0;
  const x1 = clefAtLineStart ? Math.round(lineStart + space * 3.6) : width;
  // Only look near the staff, so the on-canvas buttons are never mistaken for the clef.
  const y0 = Math.max(0, Math.floor(lines[0] - space * 4));
  const y1 = Math.min(height, Math.ceil(lines[4] + space * 4));

  let top = Infinity;
  let bottom = -Infinity;
  for (let y = y0; y < y1; y += 1) {
    if (isLineRow.has(y)) continue;
    for (let x = x0; x < x1; x += 1) {
      if (dark(x, y)) {
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
        break;
      }
    }
  }
  const toIndex = (y: number) => ((lines[4] - y) / space) * 2;
  return { lines, glyphTop: toIndex(top), glyphBottom: toIndex(bottom) };
}

/**
 * Shows the "Well done" overlay exactly as endSession() in main.ts does (completing a real
 * session would need 10 notes played into the microphone), with the longest realistic text.
 * Animations are disabled so the layout is measured in its resting state.
 */
export async function showEndScreen(page: Page) {
  await page.addStyleTag({ content: "*, *::before, *::after { animation: none !important; transition: none !important; }" });
  await page.evaluate(() => {
    const end = document.getElementById("end-screen")!;
    end.querySelector(".end-stars")!.textContent = "⭐".repeat(3) + "☆".repeat(2);
    end.querySelector(".end-stats")!.innerHTML =
      "<div>10 / 10 first try</div><div>12 wrong notes</div><div>12.3s avg per note</div>";
    end.classList.add("show");
    document.getElementById("redo-session")!.classList.add("show");
  });
  await page.locator(".end-monkey img").evaluate((img: HTMLImageElement) => img.decode().catch(() => {}));
}
