import { describe, expect, it } from "vitest";
import { bundleNameFrom } from "../src/app-update";

describe("bundleNameFrom", () => {
  it("finds the hashed entry bundle in built index.html", () => {
    const html = '<script type="module" crossorigin src="/sebis-sight-reader/assets/index-LZChuFuG.js"></script>';
    expect(bundleNameFrom(html)).toBe("assets/index-LZChuFuG.js");
  });

  it("works on an absolute script URL", () => {
    expect(bundleNameFrom("https://keegan.ch/sebis-sight-reader/assets/index-COW_y-kpY.js")).toBe(
      "assets/index-COW_y-kpY.js",
    );
  });

  it("ignores the stylesheet and returns null when there is no bundle", () => {
    expect(bundleNameFrom('<link rel="stylesheet" href="/assets/index-B1eOiP2v.css">')).toBeNull();
    expect(bundleNameFrom('<script type="module" src="/src/main.ts"></script>')).toBeNull();
    expect(bundleNameFrom(undefined)).toBeNull();
  });
});
