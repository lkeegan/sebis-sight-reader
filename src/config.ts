export interface StaffLayout {
  left: number;
  top: number;
  width: number;
  lineGap: number;
}

export interface ClefDefinition {
  name: string;
  symbol: string;
  baseNote: { letterIndex: number; octave: number };
  /** Staff index of the line the clef designates (G line, F line, C line). */
  symbolIndex: number;
  /**
   * Where the glyph's alphabetic baseline sits relative to that line, in lineGap units
   * (positive = up). Equals minus the height of the glyph's reference point above its
   * baseline in the font (Noto Music: 250 font units = 1 staff space at fontSize = 4 * lineGap).
   * The clef is drawn with textBaseline "alphabetic" because "middle" depends on how each
   * browser interprets the font's ascent/descent metrics, which differs between engines.
   */
  symbolOffset: number;
}

export interface AudioConfig {
  fftSize: number;
  smoothing: number;
  minHoldMs: number;
  minPitchHz: number;
  maxPitchHz: number;
  octaveTolerance: number;
  clarityThreshold: number;
  rmsThreshold: number;
}

export const STAFF_DEFAULT: StaffLayout = {
  left: 110,
  top: 130,
  width: 680,
  lineGap: 18,
};

export const CLEF_STYLE: { lineExtension: number } = {
  lineExtension: 40,
};

export const CLEFS: { treble: ClefDefinition; bass: ClefDefinition; alto: ClefDefinition; tenor: ClefDefinition } = {
  treble: {
    name: "Treble",
    symbol: "𝄞",
    baseNote: { letterIndex: 2, octave: 4 }, // E4 on the bottom line.
    symbolIndex: 2, // G line (2nd line).
    symbolOffset: -1.0, // Noto Music: G-curl centre is 250 units (1 staff space) above the baseline.
  },
  bass: {
    name: "Bass",
    symbol: "𝄢",
    baseNote: { letterIndex: 4, octave: 2 }, // G2 on the bottom line.
    symbolIndex: 6, // F line (4th line).
    symbolOffset: -2.58, // Noto Music: gap between the dots is at 644 units above the baseline.
  },
  alto: {
    name: "Alto",
    symbol: "𝄡",
    baseNote: { letterIndex: 3, octave: 3 }, // F3 on the bottom line.
    symbolIndex: 4, // Middle line = C4.
    symbolOffset: -2.0, // Noto Music: C-clef centre is 500 units (2 staff spaces) above the baseline.
  },
  tenor: {
    name: "Tenor",
    symbol: "𝄡",
    baseNote: { letterIndex: 1, octave: 3 }, // D3 on the bottom line.
    symbolIndex: 6, // 4th line = C4.
    symbolOffset: -2.0, // Noto Music: C-clef centre is 500 units (2 staff spaces) above the baseline.
  },
};

export const KEY_SIGNATURE_POSITIONS: {
  treble: { sharps: number[]; flats: number[] };
  bass: { sharps: number[]; flats: number[] };
  alto: { sharps: number[]; flats: number[] };
  tenor: { sharps: number[]; flats: number[] };
} = {
  treble: {
    sharps: [8, 5, 9, 6, 3, 7, 4], // F, C, G, D, A, E, B
    flats: [4, 7, 3, 6, 2, 5, 1], // B, E, A, D, G, C, F
  },
  bass: {
    sharps: [6, 3, 7, 4, 1, 5, 2], // F, C, G, D, A, E, B
    flats: [2, 5, 1, 4, 0, 3, -1], // B, E, A, D, G, C, F
  },
  alto: {
    sharps: [7, 4, 8, 5, 2, 6, 3], // F, C, G, D, A, E, B
    flats: [3, 6, 2, 5, 1, 4, 0], // B, E, A, D, G, C, F
  },
  tenor: {
    sharps: [9, 6, 3, 7, 4, 8, 5], // F, C, G, D, A, E, B
    flats: [5, 8, 4, 7, 3, 6, 2], // B, E, A, D, G, C, F
  },
};

export const AUDIO_CONFIG: AudioConfig = {
  fftSize: 4096,
  smoothing: 0.8,
  minHoldMs: 250,
  minPitchHz: 27.5,
  maxPitchHz: 4186,
  octaveTolerance: 0.03,
  clarityThreshold: 0.9,
  rmsThreshold: 0.015,
};
