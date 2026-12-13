import type { ClefDefinition } from "./config";

/** Staff space in SVG user units; the Noto Music em square is exactly 4 staff spaces. */
const SPACE = 10;
const FONT_SIZE = SPACE * 4;
const WIDTH = 160;
const HEIGHT = 80;
/** y of the bottom staff line: the staff is vertically centred in the icon. */
const BOTTOM_LINE_Y = HEIGHT / 2 + SPACE * 2;

/**
 * y of the clef glyph's alphabetic baseline in the icon, using the same symbolIndex /
 * symbolOffset geometry as the canvas staff (see staff-renderer.ts).
 */
export function clefIconBaselineY(clef: Pick<ClefDefinition, "symbolIndex" | "symbolOffset">): number {
  return BOTTOM_LINE_Y - clef.symbolIndex * (SPACE / 2) - clef.symbolOffset * SPACE;
}

/**
 * A small staff with the clef on it, as SVG. SVG <text> is positioned by its alphabetic
 * baseline at an exact y, so — unlike CSS line-box centring, which depends on how each
 * browser reads the font's ascent/descent — the glyph lands on the same lines everywhere,
 * and lines and glyph scale together with the button.
 */
export function clefIconSvg(clef: Pick<ClefDefinition, "symbol" | "symbolIndex" | "symbolOffset">): string {
  const lines = Array.from({ length: 5 }, (_, i) => {
    const y = BOTTOM_LINE_Y - i * SPACE;
    return `<line x1="${WIDTH * 0.1}" x2="${WIDTH * 0.9}" y1="${y}" y2="${y}" />`;
  }).join("");
  return (
    `<svg class="clef-icon" viewBox="0 0 ${WIDTH} ${HEIGHT}" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">` +
    `<g class="clef-icon-staff">${lines}</g>` +
    `<text x="${WIDTH / 2}" y="${clefIconBaselineY(clef)}" font-size="${FONT_SIZE}" text-anchor="middle">${clef.symbol}</text>` +
    `</svg>`
  );
}
