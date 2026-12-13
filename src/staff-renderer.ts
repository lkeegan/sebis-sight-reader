import type { ClefDefinition, ClefName, StaffLayout } from "./config";
import {
  KEY_SIGNATURES,
  noteNameToStaffIndex,
  spellNoteForKey,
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
/** Staff index of the middle line. */
const MIDDLE_LINE = 4;
/** Noto Music units per em: the em is one staff height (4 spaces), so 250 units = 1 space. */
const UNITS_PER_EM = 1000;
/**
 * Accidental glyphs, with measurements from their Noto Music outlines (font units):
 * `centre` is the height above the baseline that belongs on the note's line or space (the
 * middle of a sharp/natural/double sharp, the middle of a flat's bowl), `right` the glyph's
 * right edge.
 */
const ACCIDENTALS: Record<Accidental, { glyph: string; centre: number; right: number }> = {
  "#": { glyph: "♯", centre: 134, right: 275 },
  b: { glyph: "♭", centre: 104, right: 249 },
  natural: { glyph: "♮", centre: 134, right: 226 },
  "##": { glyph: "𝄪", centre: 131, right: 310 },
  bb: { glyph: "𝄫", centre: 104, right: 417 },
};
/** Half the width of a ledger line, in px. */
const LEDGER_HALF_WIDTH = 18;
/** Distance from the note's centre to an accidental's right edge, in px: clear of the note head, or of the ledger line when there is one. */
const ACCIDENTAL_TO_NOTE = 16;
const ACCIDENTAL_TO_LEDGER_NOTE = LEDGER_HALF_WIDTH + 3;
const hasLedgerLine = (index: number) => index <= -2 || index >= 10;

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

  const musicFontSize = () => staff.lineGap * 4;
  const setMusicFont = () => {
    ctx.font = `${musicFontSize()}px "Noto Music", serif`;
    ctx.textBaseline = "alphabetic";
  };
  /** Draws an accidental with its reference point (see ACCIDENTALS) at (x, y), left-aligned. */
  const drawAccidental = (accidental: Accidental, x: number, y: number) => {
    const { glyph, centre } = ACCIDENTALS[accidental];
    ctx.fillText(glyph, x, y + (centre * musicFontSize()) / UNITS_PER_EM);
  };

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
      ctx.moveTo(x + dx - LEDGER_HALF_WIDTH * scale, y);
      ctx.lineTo(x + dx + LEDGER_HALF_WIDTH * scale, y);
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
    const stemDown = index >= MIDDLE_LINE;
    // Stems are an octave (3.5 spaces) long, but always reach the middle line.
    const stemEnd = stemDown ? Math.min(index - 7, MIDDLE_LINE) : Math.max(index + 7, MIDDLE_LINE);
    const stemLength = (Math.abs(index - stemEnd) * staff.lineGap) / 2;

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
      ctx.lineTo(-10, stemLength);
    } else {
      ctx.moveTo(10, -2);
      ctx.lineTo(10, -stemLength);
    }
    ctx.stroke();

    if (note.accidental) {
      setMusicFont();
      ctx.fillStyle = color;
      const right = (ACCIDENTALS[note.accidental].right * musicFontSize()) / UNITS_PER_EM;
      const gap = hasLedgerLine(index) ? ACCIDENTAL_TO_LEDGER_NOTE : ACCIDENTAL_TO_NOTE;
      drawAccidental(note.accidental, -gap - right, 0);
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
    setMusicFont();
    for (let i = 0; i < signature.count; i += 1) {
      drawAccidental(isSharp ? "#" : "b", staff.left + 42 + i * 22, staffYForIndex(indices[i]));
    }
  };

  /** A detected note as it is written in the current key (see spellNoteForKey). */
  const formatDetectedNoteForKey = (note: Note, clef: ClefDefinition, keySignature: KeySignatureKey): Note => {
    const spelled = spellNoteForKey(note, keySignature);
    if (!spelled) return note;
    return {
      ...note,
      staffIndex: noteNameToStaffIndex(spelled.name, clef.baseNote),
      accidental: spelled.accidental,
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
    // Always use the alphabetic baseline: it is the glyph origin and is identical in every
    // engine. "middle"/"top" derive from font metrics and moved by ~1 line between browsers.
    setMusicFont();
    ctx.fillStyle = INK;
    const baselineY = staffYForIndex(clef.symbolIndex) - staff.lineGap * clef.symbolOffset;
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
