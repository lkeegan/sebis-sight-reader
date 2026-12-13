import { describe, expect, it } from "vitest";
import {
  buildNotePoolForLevel,
  effectiveNoteName,
  noteNameToMidi,
  getRangeForLevel,
  noteNameToStaffIndex,
  staffIndexToNoteName,
} from "../src/note-utils";

const trebleBase = { letterIndex: 2, octave: 4 };
const bassBase = { letterIndex: 4, octave: 2 };
const altoBase = { letterIndex: 3, octave: 3 };
const tenorBase = { letterIndex: 1, octave: 3 };

const bases = { treble: trebleBase, bass: bassBase, alto: altoBase, tenor: tenorBase };
const rangeNames = (clef: keyof typeof bases, level: number) => {
  const { minIndex, maxIndex } = getRangeForLevel(clef, bases[clef], level);
  return [staffIndexToNoteName(minIndex, bases[clef]), staffIndexToNoteName(maxIndex, bases[clef])];
};

describe("level ranges", () => {
  it("level 1 is six notes around middle C", () => {
    expect(rangeNames("treble", 1)).toEqual(["C4", "A4"]);
    expect(rangeNames("bass", 1)).toEqual(["E3", "C4"]);
    expect(rangeNames("alto", 1)).toEqual(["A3", "F4"]);
    expect(rangeNames("tenor", 1)).toEqual(["G3", "E4"]);
    for (const clef of Object.keys(bases) as (keyof typeof bases)[]) {
      const { minIndex, maxIndex } = getRangeForLevel(clef, bases[clef], 1);
      expect(maxIndex - minIndex + 1).toBe(6);
    }
  });

  it("levels 2–4 cover the staff plus 1, 2 and 3 ledger lines each way", () => {
    for (const clef of Object.keys(bases) as (keyof typeof bases)[]) {
      expect(getRangeForLevel(clef, bases[clef], 2)).toEqual({ minIndex: -2, maxIndex: 10 });
      expect(getRangeForLevel(clef, bases[clef], 3)).toEqual({ minIndex: -4, maxIndex: 12 });
      expect(getRangeForLevel(clef, bases[clef], 4)).toEqual({ minIndex: -6, maxIndex: 14 });
    }
    expect(rangeNames("treble", 4)).toEqual(["F3", "E6"]);
    expect(rangeNames("bass", 4)).toEqual(["A1", "G4"]);
  });

  it("each level's range contains the previous one", () => {
    for (const clef of Object.keys(bases) as (keyof typeof bases)[]) {
      for (let level = 2; level <= 4; level++) {
        const previous = getRangeForLevel(clef, bases[clef], level - 1);
        const range = getRangeForLevel(clef, bases[clef], level);
        expect(range.minIndex).toBeLessThanOrEqual(previous.minIndex);
        expect(range.maxIndex).toBeGreaterThanOrEqual(previous.maxIndex);
      }
    }
  });
});

describe("level note pools", () => {
  it("level 1 is naturals only", () => {
    const pool = buildNotePoolForLevel("treble", trebleBase, 1);
    expect(pool.map((n) => n.name)).toEqual(["C4", "D4", "E4", "F4", "G4", "A4"]);
    expect(pool.every((n) => !n.accidental)).toBe(true);
  });

  it("levels 2 and 3 add sharps and flats", () => {
    for (const level of [2, 3]) {
      const names = new Set(buildNotePoolForLevel("bass", bassBase, level).map((n) => n.name));
      expect(names.has("F#3")).toBe(true);
      expect(names.has("Gb3")).toBe(true);
      expect(names.has("F##3")).toBe(false);
    }
  });

  it("level 4 adds double sharps and flats", () => {
    const names = new Set(buildNotePoolForLevel("alto", altoBase, 4).map((n) => n.name));
    expect(names.has("C##4")).toBe(true);
    expect(names.has("Dbb4")).toBe(true);
    expect(names.has("Bbb4")).toBe(true); // H double flat
  });

  it("every note of a level lies within its range", () => {
    for (const clef of Object.keys(bases) as (keyof typeof bases)[]) {
      for (let level = 1; level <= 4; level++) {
        const { minIndex, maxIndex } = getRangeForLevel(clef, bases[clef], level);
        for (const note of buildNotePoolForLevel(clef, bases[clef], level)) {
          expect(note.staffIndex).toBeGreaterThanOrEqual(minIndex);
          expect(note.staffIndex).toBeLessThanOrEqual(maxIndex);
          expect(noteNameToStaffIndex(note.name, bases[clef])).toBe(note.staffIndex);
        }
      }
    }
  });
});

describe("note pools in a key", () => {
  const treble = { letterIndex: 2, octave: 4 };

  it("writes a natural sign instead of the accidental the key signature already implies", () => {
    const pool = buildNotePoolForLevel("treble", treble, 2, "sharp");
    const fs = pool.filter((n) => n.staffIndex === 1); // F4 position
    expect(fs.map((n) => [n.name, n.accidental ?? null])).toEqual([
      ["F4", null],
      ["F4", "natural"],
      ["Fb4", "b"],
    ]);
    expect(pool.some((n) => n.accidental === "#" && n.name.startsWith("F"))).toBe(false);
  });

  it("does the same for flats, including H (B flat)", () => {
    const pool = buildNotePoolForLevel("treble", treble, 4, "flat");
    const hs = pool.filter((n) => n.staffIndex === 4); // H4 position
    expect(hs.map((n) => [n.name, n.accidental ?? null])).toEqual([
      ["H4", null],
      ["H#4", "#"],
      ["H4", "natural"],
      ["H##4", "##"],
      ["Bbb4", "bb"],
    ]);
  });

  it("natural signs cancel the key signature, other accidentals replace it", () => {
    const pool = buildNotePoolForLevel("treble", treble, 2, "sharp");
    const pitches = pool.filter((n) => n.staffIndex === 1).map((n) => noteNameToMidi(effectiveNoteName(n, "sharp")!));
    expect(pitches).toEqual([66, 65, 64]); // F#4, F4, Fb4 (= E4)
  });
});
