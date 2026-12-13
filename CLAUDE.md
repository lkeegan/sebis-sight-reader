# Sebi's Sight-Reader

Music sight-reading trainer PWA. Users pick a clef, key signature, and level, then play notes detected via microphone pitch detection.

## Tech Stack

- TypeScript, Vite, no framework
- Canvas-based staff rendering (src/staff-renderer.ts)
- Web Audio API for mic input + pitch detection (pitchy library)
- PWA with service worker

## Commands

- `pnpm dev` — Dev server
- `pnpm build` — Production build
- `pnpm typecheck` — TypeScript type checking
- `pnpm test` — Run unit tests (Vitest)
- `pnpm test:e2e` — Run iPad/desktop UI tests (Playwright; `pnpm test:e2e:ipad` for iPad projects only, `pnpm test:e2e:report` to view screenshots)

## Architecture

- **src/config.ts** — Clef definitions (`CLEFS: Record<ClefName, ClefDefinition>`), key signature positions, audio config. Each clef has an `id`, a `baseNote` (bottom staff line), `symbolIndex` (the staff line the clef designates: G/F/C line), and `symbolOffset` (where the glyph's alphabetic baseline sits relative to that line, in lineGap units, taken from the Noto Music outlines: 250 font units = 1 staff space).
- **src/note-utils.ts** — Note math: staff index ↔ note name conversion, MIDI, frequency, key signature logic, note ranges and pools per level (`getRangeForLevel`, `LEVEL_1_RANGES`). Uses German notation (H = B natural, B = Bb). All note-name parsing goes through `parseNoteName()`.
- **src/pitch.ts** — `createPitchTracker()`: pitchy pitch estimate → octave correction → median smoothing → note reported once held for `minHoldMs`.
- **src/staff-renderer.ts** — Canvas drawing of staff, clef, key signature, target and detected notes.
- **src/main.ts** — App entry point, DOM wiring, game loop. Sessions can only start once the microphone is listening (`setMicState()` disables the clef buttons and shows the "Enable microphone" button and a hint until then). The setup buttons are data-driven: `clefButtons` (from `CLEFS`, ids `clef-<id>`), `keyButtons` and `levelButtons` tables pair each button with its value. Notes are only scored while `currentStep === "session"`.
- **src/session-state.ts** — Session progress (`recordCorrectNote`) and the end-of-session summary/stars (`sessionSummary`).
- **src/clef-icon.ts** — SVG staff + clef for the clef picker buttons, generated from the same `CLEFS` geometry as the canvas (SVG text is placed by its alphabetic baseline, so it is metric-independent).
- **src/app-update.ts** — Keeps installed PWAs current: registers `sw.js?v=<build id>` (`__BUILD_ID__`, defined in vite.config.js), and on start/resume compares the running bundle with the live `index.html`, reloading when they differ (deferred until back on the clef screen if a session is running). **public/sw.js** serves pages network-first and hashed assets cache-first.

## Tests

Tests live in `tests/` and use Vitest. All tests are pure unit tests — no DOM or canvas mocking needed.

- **pitch.test.ts** — The real pitch pipeline (`createPitchTracker` + pitchy) on generated tones: note names, hold time, silence/reset; staff index mapping
- **key-signature.test.ts** — Key signature logic: note adjustment across key changes, MIDI matching, effective note names, spelling detected notes for the key (`spellNoteForKey`)
- **levels.test.ts** — Note pool generation: verifies correct ranges and accidentals per clef/level (and natural signs where the key signature already alters a letter)
- **clef-config.test.ts** — Clef geometry and key-signature placements (letters and octaves, as conventionally engraved)
- **session-state.test.ts** — Session flow (input locking, session ending) and star rating/summary

### UI tests (Playwright)

`e2e/*.e2e.ts`, config in `playwright.config.ts`. Projects: `ipad-portrait`, `ipad-landscape`, `ipad-mini`, `ipad-mini-landscape` (WebKit with iPad viewport/DPR/touch emulated) and `desktop-chrome`. The webServer builds to `.e2e-dist/` and serves it with `vite preview`. `e2e/helpers.ts` seeds `Math.random`, rejects `getUserMedia`, and measures the clef position from a screenshot of the staff canvas.

- **clef placement** — each clef's glyph extents vs the staff lines (catches a clef one line off)
- **everything fits on screen** — every button on each screen (clef, key, level, session, "Well done") is fully inside the viewport, in portrait and landscape. Screenshots of each screen are attached to the HTML report.

Playwright WebKit is not iOS Safari (no iOS font stack), so check a real iPad for font-metric issues. On Linux without root, WebKit needs `libmanette-0.2-0` and `libhidapi-hidraw0` (`sudo pnpm exec playwright install-deps webkit`).

To add unit tests: create or extend a file in `tests/`, import from `src/`, use `describe`/`it`/`expect` from Vitest. Tests should cover note-utils functions (staff index mapping, note pools, key signature math) — these are the most logic-dense and easy to test without mocking.

## Adding a New Clef

1. **config.ts**: Add to the `ClefName` union, `CLEFS` (with `id`, `baseNote`, `symbolIndex`, `symbolOffset`) and `KEY_SIGNATURE_POSITIONS` — the `Record<ClefName, …>` types make the compiler list anything missing
2. **note-utils.ts**: Add its six level-1 notes to `LEVEL_1_RANGES` (levels 2–4 are staff positions, the same for every clef)
3. **index.html**: Add `<button id="clef-<id>" class="clef-btn clef-with-staff">` in `.clef-toggle` (main.ts fills in the SVG icon and click handler)
4. **style.css**: Update `.clef-toggle` grid column count

## Adding a New Key Signature

The `KeySignatureKey` type and `KEY_SIGNATURES` map in note-utils.ts already define up to 5 sharps/flats. To expose one in the UI: add a button in `.signature-buttons` (index.html) and an entry in the `keyButtons` table in main.ts.

## Key Conventions

- German note naming: H = B natural, B = Bb throughout the codebase
- Staff indices: 0 = bottom line, +2 per line, +1 per space. Lines at 0,2,4,6,8.
- Key signature positions are staff indices where accidental symbols are drawn — they must map to the correct note letter for each clef's `baseNote`
- `symbolOffset` is in lineGap units (positive = shift up on canvas). Clefs are drawn with `textBaseline = "alphabetic"`: never use `middle`/`top`, whose position depends on how each browser reads the font metrics (it moved the clefs by a line on iPad)
- Size layouts to the visible viewport (`dvh`): on landscape iPads, anything sized only by `vw` can push buttons off the bottom of the screen
