import type { ClefDefinition, ClefName, StaffLayout } from "./config";
import {
  KEY_SIGNATURES,
  noteNameToStaffIndex,
  parseNoteName,
  signatureAccidentalForLetter,
  type Accidental,
  type KeySignatureKey,
  type Note,
} from "./note-utils";

interface StaffRendererConfig {
  canvas: HTMLCanvasElement;
  keySignaturePositions: Record<ClefName, { sharps: number[]; flats: number[] }>;
  staffDefaults: StaffLayout;
  clefStyle: { lineExtension: number };
}

const INK = "#1c1b1f";
const MUSIC_FONT = '72px "Noto Music", serif';
const ACCIDENTAL_GLYPHS: Record<Accidental, string> = { "#": "♯", b: "♭", natural: "♮", "##": "𝄪", bb: "𝄫" };
/** Sharps written as flats when the key signature uses flats. */
const SHARP_TO_FLAT: Record<string, string> = { C: "Db", D: "Eb", F: "Gb", G: "Ab", A: "Bb" };

export function createStaffRenderer({
  canvas,
  keySignaturePositions,
  staffDefaults,
  clefStyle,
}: StaffRendererConfig) {
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas 2D context unavailable");
  }
  const staff = { ...staffDefaults };

  const staffYForIndex = (index: number) => {
    const baseY = staff.top + staff.lineGap * 4;
    return baseY - index * (staff.lineGap / 2);
  };

  const getStaffIndex = (note: Note, clef: ClefDefinition) => {
    if (typeof note.staffIndex === "number") {
      return note.staffIndex;
    }
    const key = note.baseName || note.name;
    const computed = key ? noteNameToStaffIndex(key, clef.baseNote) : null;
    return typeof computed === "number" ? computed : 0;
  };

  const drawLedgerLines = (
    index: number,
    x: number,
    {
      color = INK,
      offset = null,
      scale = 1,
      alpha = 1,
    }: {
      color?: string;
      offset?: { x: number; y: number } | null;
      scale?: number;
      alpha?: number;
    } = {},
  ) => {
    // Ledger lines for every line position between the staff (indices 0..8) and the note.
    const ledgerIndices: number[] = [];
    for (let step = -2; step >= index; step -= 2) ledgerIndices.push(step);
    for (let step = 10; step <= index; step += 2) ledgerIndices.push(step);
    if (ledgerIndices.length === 0) return;
    const dx = offset?.x ?? 0;
    const dy = offset?.y ?? 0;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2 * scale;
    for (const step of ledgerIndices) {
      const y = staffYForIndex(step) + dy;
      ctx.beginPath();
      ctx.moveTo(x + dx - 18 * scale, y);
      ctx.lineTo(x + dx + 18 * scale, y);
      ctx.stroke();
    }
    ctx.restore();
  };

  const drawNote = (
    note: Note,
    color: string,
    clef: ClefDefinition,
    {
      isDetected = false,
      jitter = null,
      offset = null,
      scale = 1,
      alpha = 1,
    }: {
      isDetected?: boolean;
      jitter?: { x: number; y: number } | null;
      offset?: { x: number; y: number } | null;
      scale?: number;
      alpha?: number;
    } = {},
  ) => {
    const x =
      staff.left +
      staff.width / 2 +
      (isDetected ? 120 : 0) +
      (jitter ? jitter.x : 0) +
      (offset ? offset.x : 0);
    const index = getStaffIndex(note, clef);
    const y =
      staffYForIndex(index) +
      (jitter ? jitter.y : 0) +
      (offset ? offset.y : 0);
    const stemDown = index >= 4;

    drawLedgerLines(index, x, {
      color,
      offset,
      scale,
      alpha,
    });

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.scale(scale, scale);

    ctx.save();
    ctx.rotate(-0.35);
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 0, 12, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (stemDown) {
      ctx.moveTo(-10, 2);
      ctx.lineTo(-10, 42);
    } else {
      ctx.moveTo(10, -2);
      ctx.lineTo(10, -42);
    }
    ctx.stroke();

    if (note.accidental) {
      ctx.font = MUSIC_FONT;
      ctx.fillStyle = color;
      const symbol = ACCIDENTAL_GLYPHS[note.accidental];
      const xOffset = note.accidental === "bb" || note.accidental === "##" ? 40 : 34;
      const yOffset = note.accidental === "b" ? 8 : 14;
      const adjustedY = note.accidental === "natural" ? yOffset - staff.lineGap * 0.5 : yOffset;
      ctx.fillText(symbol, -xOffset, adjustedY);
    }
    ctx.restore();
  };

  const drawKeySignature = (clef: ClefDefinition, keySignature: KeySignatureKey) => {
    const signature = KEY_SIGNATURES[keySignature];
    if (!signature || signature.count === 0) return;
    const positions = keySignaturePositions[clef.id];
    const isSharp = signature.type === "sharp";
    const indices = isSharp ? positions.sharps : positions.flats;
    ctx.fillStyle = INK;
    ctx.font = MUSIC_FONT;
    for (let i = 0; i < signature.count; i += 1) {
      const x = staff.left + 42 + i * 22;
      const y = staffYForIndex(indices[i]) + (isSharp ? 12 : 6);
      ctx.fillText(isSharp ? "♯" : "♭", x, y);
    }
  };

  /** Spells a detected (sharp-named) note the way it should appear in the current key. */
  const formatDetectedNoteForKey = (note: Note, clef: ClefDefinition, keySignature: KeySignatureKey) => {
    const signature = KEY_SIGNATURES[keySignature];
    const parsed = parseNoteName(note.name);
    if (!signature || !parsed) return note;
    const { letter, accidental, octave } = parsed;

    let name = note.name;
    let staffIndex = getStaffIndex(note, clef);
    let displayAccidental = note.accidental || null;

    if (signature.type === "flat" && accidental === "#") {
      const mapped = SHARP_TO_FLAT[letter];
      if (mapped) {
        name = `${mapped}${octave}`;
        const mappedIndex = noteNameToStaffIndex(name, clef.baseNote);
        if (typeof mappedIndex === "number") {
          staffIndex = mappedIndex;
        }
        displayAccidental = "b";
      }
    }

    if (!displayAccidental) {
      const signatureAcc = signatureAccidentalForLetter(letter, keySignature);
      if (signatureAcc) {
        displayAccidental = "natural";
      }
    }

    return {
      ...note,
      name,
      staffIndex,
      accidental: displayAccidental,
    };
  };

  const draw = ({
    clef,
    keySignature,
    targetNote,
    detectedNote,
    isMatch,
    jitter,
    targetOffset,
  }: {
    clef: ClefDefinition;
    keySignature: KeySignatureKey;
    targetNote: Note | null;
    detectedNote: Note | null;
    isMatch: boolean;
    jitter?: { x: number; y: number } | null;
    targetOffset?: { offset: { x: number; y: number } | null; scale: number; alpha: number } | null;
  }) => {
    ctx.save();
    ctx.fillStyle = "#fff7e8";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;

    for (let i = 0; i < 5; i += 1) {
      const y = staff.top + i * staff.lineGap;
      ctx.beginPath();
      ctx.moveTo(staff.left - clefStyle.lineExtension, y);
      ctx.lineTo(staff.left + staff.width, y);
      ctx.stroke();
    }

    const clefX = staff.left - clefStyle.lineExtension + 12;
    // Noto Music's em square spans exactly one staff (4 line gaps).
    const clefFontSize = staff.lineGap * 4;
    ctx.font = `${clefFontSize}px "Noto Music", serif`;
    ctx.fillStyle = INK;
    // Always use the alphabetic baseline: it is the glyph origin and is identical in every
    // engine. "middle"/"top" derive from font metrics and moved by ~1 line between browsers.
    const baselineY = staffYForIndex(clef.symbolIndex) - staff.lineGap * clef.symbolOffset;
    ctx.textBaseline = "alphabetic";
    ctx.fillText(clef.symbol, clefX, baselineY);

    drawKeySignature(clef, keySignature);

    if (targetNote) {
      drawNote(targetNote, isMatch ? "#2fbf71" : INK, clef, {
        jitter: isMatch ? jitter : null,
        offset: isMatch ? targetOffset?.offset ?? null : null,
        scale: isMatch ? targetOffset?.scale ?? 1 : 1,
        alpha: isMatch ? targetOffset?.alpha ?? 1 : 1,
      });
    }

    if (detectedNote && (!targetNote || !isMatch)) {
      drawNote(formatDetectedNoteForKey(detectedNote, clef, keySignature), "#f05a5a", clef, {
        isDetected: true,
      });
    }

    ctx.restore();
  };

  const resize = (stageHeight: number) => {
    const ratio = window.devicePixelRatio || 1;
    const { width } = canvas.getBoundingClientRect();
    const desiredHeight = Math.max(420, stageHeight - 24);
    canvas.width = Math.floor(width * ratio);
    canvas.height = Math.floor(desiredHeight * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    staff.width = Math.min(900, width - 180);
    staff.left = Math.max(40, (width - staff.width) / 2);
    staff.top = Math.max(60, (desiredHeight - staff.lineGap * 4) / 2);
  };

  return { draw, resize };
}
