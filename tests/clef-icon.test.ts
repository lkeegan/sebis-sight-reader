import { describe, expect, it } from "vitest";
import { CLEFS } from "../src/config";
import { clefIconBaselineY, clefIconSvg } from "../src/clef-icon";

// Icon geometry: staff space 10 units, bottom line at y = 60, top line at y = 20.
describe("clef icon", () => {
  it("puts each glyph baseline where the font geometry needs it", () => {
    expect(clefIconBaselineY(CLEFS.treble)).toBeCloseTo(60); // bottom line
    expect(clefIconBaselineY(CLEFS.alto)).toBeCloseTo(60); // C-clef bar spans the whole staff
    expect(clefIconBaselineY(CLEFS.tenor)).toBeCloseTo(50); // one staff space higher than alto
    expect(clefIconBaselineY(CLEFS.bass)).toBeCloseTo(55.8); // dots either side of the F line
  });

  it("draws five staff lines and the clef glyph", () => {
    const svg = clefIconSvg(CLEFS.alto);
    expect(svg.match(/<line /g)).toHaveLength(5);
    expect(svg).toContain(`>${CLEFS.alto.symbol}</text>`);
    expect(svg).toContain('font-size="40"');
  });
});
