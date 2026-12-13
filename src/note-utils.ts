import type { BaseNote, ClefName } from "./config";

export type { BaseNote, ClefName } from "./config";
export type KeySignatureKey =
  | "natural"
  | "sharp"
  | "sharp2"
  | "sharp3"
  | "sharp4"
  | "sharp5"
  | "flat"
  | "flat2"
  | "flat3"
  | "flat4"
  | "flat5";
export type Accidental = "#" | "b" | "##" | "bb" | "natural";

export interface Note {
  name: string;
  staffIndex?: number | null;
  accidental?: Accidental | null;
  baseName?: string;
  midi?: number | null;
}

export const STAFF_BASE_NOTE: BaseNote = { letterIndex: 2, octave: 4 }; // Treble: E4 on the bottom line.
const LETTERS = ["C", "D", "E", "F", "G", "A", "H"] as const;
const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "H"] as const;
const SEMITONES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, H: 11, B: 11 };
const ACCIDENTAL_SEMITONES: Record<string, number> = { "": 0, "#": 1, b: -1, "##": 2, bb: -2 };
export const SHARP_ORDER = ["F", "C", "G", "D", "A", "E", "H"] as const;
export const FLAT_ORDER = ["H", "E", "A", "D", "G", "C", "F"] as const;
export const KEY_SIGNATURES: Record<KeySignatureKey, { type: "natural" | "sharp" | "flat"; count: number }> = {
  natural: { type: "natural", count: 0 },
  sharp: { type: "sharp", count: 1 },
  sharp2: { type: "sharp", count: 2 },
  sharp3: { type: "sharp", count: 3 },
  sharp4: { type: "sharp", count: 4 },
  sharp5: { type: "sharp", count: 5 },
  flat: { type: "flat", count: 1 },
  flat2: { type: "flat", count: 2 },
  flat3: { type: "flat", count: 3 },
  flat4: { type: "flat", count: 4 },
  flat5: { type: "flat", count: 5 },
};

/** Lowest and highest note of the level 1–2 range for each clef. */
const CLEF_RANGES: Record<ClefName, [string, string]> = {
  treble: ["C4", "A5"],
  bass: ["E3", "C4"],
  alto: ["D3", "H4"],
  tenor: ["H2", "G4"],
};

/** Splits e.g. "C#4" / "Bb3" / "H-1" into letter, accidental and octave. */
export function parseNoteName(name: string) {
  const match = /^([A-GHB])([#b]{0,2})(-?\d+)$/.exec(name);
  if (!match) return null;
  const [, letter, accidental, octave] = match;
  return { letter, accidental, octave: Number(octave) };
}

export function staffIndexToNoteName(index: number, baseNote: BaseNote = STAFF_BASE_NOTE) {
  const diatonic = baseNote.octave * 7 + baseNote.letterIndex + index;
  const octave = Math.floor(diatonic / 7);
  return `${LETTERS[diatonic - octave * 7]}${octave}`;
}

export function noteNameToStaffIndex(name: string, baseNote: BaseNote = STAFF_BASE_NOTE) {
  const parsed = parseNoteName(name);
  if (!parsed) return null;
  const letterIndex = LETTERS.indexOf((parsed.letter === "B" ? "H" : parsed.letter) as (typeof LETTERS)[number]);
  return parsed.octave * 7 + letterIndex - (baseNote.octave * 7 + baseNote.letterIndex);
}

function requireStaffIndex(name: string, baseNote: BaseNote) {
  const index = noteNameToStaffIndex(name, baseNote);
  if (index === null) throw new Error(`Invalid staff index for ${name}`);
  return index;
}

export function getBaseRangeForClef(clefName: ClefName, baseNote: BaseNote) {
  const [lowest, highest] = CLEF_RANGES[clefName];
  return { minIndex: requireStaffIndex(lowest, baseNote), maxIndex: requireStaffIndex(highest, baseNote) };
}

export function getRangeForLevel(clefName: ClefName, baseNote: BaseNote, level: number) {
  const base = getBaseRangeForClef(clefName, baseNote);
  // Levels 3+ add an octave of ledger-line notes above and below.
  return level >= 3 ? { minIndex: base.minIndex - 7, maxIndex: base.maxIndex + 7 } : base;
}

export function buildNotePoolForLevel(clefName: ClefName, baseNote: BaseNote, level: number): Note[] {
  const pool: Note[] = [];
  const { minIndex, maxIndex } = getRangeForLevel(clefName, baseNote, level);
  for (let index = minIndex; index <= maxIndex; index += 1) {
    const baseName = staffIndexToNoteName(index, baseNote);
    pool.push({ name: baseName, staffIndex: index });
    if (level < 2) continue;
    const { letter, octave } = parseNoteName(baseName)!;
    const flatLetter = letter === "H" ? "B" : letter;
    pool.push({ name: `${letter}#${octave}`, staffIndex: index, accidental: "#" });
    pool.push({ name: `${flatLetter}b${octave}`, staffIndex: index, accidental: "b" });
    if (level < 4) continue;
    pool.push({ name: `${letter}##${octave}`, staffIndex: index, accidental: "##" });
    pool.push({ name: `${flatLetter}bb${octave}`, staffIndex: index, accidental: "bb" });
  }
  return pool;
}

export function frequencyToNote(frequency: number): Note {
  const midi = Math.round(69 + 12 * Math.log2(frequency / 440));
  const name = NOTE_NAMES[((midi % 12) + 12) % 12];
  const octave = Math.floor(midi / 12) - 1;
  return {
    name: `${name}${octave}`,
    baseName: `${name.replace("#", "")}${octave}`,
    midi,
    accidental: name.includes("#") ? "#" : null,
  };
}

export function noteNameToMidi(name: string) {
  const parsed = parseNoteName(name);
  if (!parsed) return null;
  return (parsed.octave + 1) * 12 + SEMITONES[parsed.letter] + ACCIDENTAL_SEMITONES[parsed.accidental];
}

export function midiToFrequency(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/** The accidental the key signature applies to `letter`, if any. */
export function signatureAccidentalForLetter(letter: string, signatureKey: KeySignatureKey) {
  const signature = KEY_SIGNATURES[signatureKey];
  if (!signature || signature.count === 0) return null;
  const order: readonly string[] = signature.type === "sharp" ? SHARP_ORDER : FLAT_ORDER;
  if (!order.slice(0, signature.count).includes(letter)) return null;
  return signature.type === "sharp" ? "#" : "b";
}

/** The pitch actually meant by a written note, taking the key signature into account. */
export function effectiveNoteName(note: Note, signatureKey: KeySignatureKey) {
  if (!note?.name) return null;
  const parsed = parseNoteName(note.name);
  if (!parsed) return note.name;
  const { letter, accidental, octave } = parsed;
  if (note.accidental === "natural") return `${letter}${octave}`;
  if (accidental) return note.name;
  const applied = signatureAccidentalForLetter(letter, signatureKey);
  return applied ? `${letter}${applied}${octave}` : note.name;
}

export function notesMatchByMidi(detected: Note | null, target: Note | null, signatureKey: KeySignatureKey) {
  if (!detected || !target) return false;
  const targetName = effectiveNoteName(target, signatureKey);
  const targetMidi = targetName ? noteNameToMidi(targetName) : null;
  const detectedMidi = typeof detected.midi === "number" ? detected.midi : noteNameToMidi(detected.name);
  return targetMidi !== null && targetMidi === detectedMidi;
}

/** Rewrites a note so it keeps sounding the same pitch after the key signature changes. */
export function adjustNoteForKeyChange(
  note: Note,
  previousSignature: KeySignatureKey,
  nextSignature: KeySignatureKey,
  baseNote: BaseNote = STAFF_BASE_NOTE,
): Note {
  if (!note) return note;
  const staffIndex =
    typeof note.staffIndex === "number" ? note.staffIndex : noteNameToStaffIndex(note.name, baseNote);
  if (typeof staffIndex !== "number") return note;
  const previousName = effectiveNoteName(note, previousSignature);
  const previousMidi = previousName ? noteNameToMidi(previousName) : null;
  if (previousMidi === null) return note;
  const baseName = staffIndexToNoteName(staffIndex, baseNote);
  const { letter, octave } = parseNoteName(baseName)!;
  const flatLetter = letter === "H" ? "B" : letter;
  const candidates: { acc: Accidental | null; name: string }[] = [
    { acc: null, name: baseName },
    { acc: "#", name: `${letter}#${octave}` },
    { acc: "b", name: `${flatLetter}b${octave}` },
  ];
  const chosen = candidates.find((candidate) => noteNameToMidi(candidate.name) === previousMidi) || candidates[0];
  const signatureAcc = signatureAccidentalForLetter(letter, nextSignature);

  let name = baseName;
  let accidental: Accidental | null = null;
  if (chosen.acc === null) {
    accidental = signatureAcc ? "natural" : null;
  } else if (chosen.acc !== signatureAcc) {
    name = chosen.name;
    accidental = chosen.acc;
  }
  return { ...note, name, staffIndex, accidental };
}
