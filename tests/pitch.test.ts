import { describe, expect, it } from "vitest";
import { AUDIO_CONFIG } from "../src/config";
import { noteNameToStaffIndex, staffIndexToNoteName } from "../src/note-utils";
import { createPitchTracker } from "../src/pitch";

const sampleRate = 44100;
const frameSize = AUDIO_CONFIG.fftSize;

/** One frame of a tone with the given harmonic amplitudes (like an instrument). */
function tone(frequency: number, harmonics: number[] = [1, 0.5, 0.25], amplitude = 0.3) {
  const samples = new Float32Array(frameSize);
  for (let i = 0; i < frameSize; i += 1) {
    let value = 0;
    harmonics.forEach((h, k) => {
      value += h * Math.sin((2 * Math.PI * frequency * (k + 1) * i) / sampleRate);
    });
    samples[i] = amplitude * value;
  }
  return samples;
}

/** Feeds the same frame for `durationMs` (one frame every ~16 ms) and returns the final result. */
function holdTone(samples: Float32Array, durationMs: number, tracker = createPitchTracker(frameSize, AUDIO_CONFIG)) {
  let result = null;
  for (let t = 0; t <= durationMs; t += 16) result = tracker.update(samples, sampleRate, t);
  return result;
}

describe("pitch tracker", () => {
  it.each([
    [440, "A4"],
    [261.63, "C4"],
    [196, "G3"],
    [493.88, "H4"],
    [329.63, "E4"],
    [110, "A2"],
    [880, "A5"],
    // The extremes of level 4: bass A1 and treble E6.
    [55, "A1"],
    [1318.51, "E6"],
  ])("detects %f Hz as %s", (frequency, name) => {
    expect(holdTone(tone(frequency), 400)?.name).toBe(name);
  });

  it("detects a pure sine wave", () => {
    expect(holdTone(tone(293.66, [1]), 400)?.name).toBe("D4");
  });

  it("names sharps with German H for B natural", () => {
    expect(holdTone(tone(466.16), 400)?.name).toBe("A#4");
    expect(holdTone(tone(246.94), 400)?.name).toBe("H3");
  });

  it("only reports a note once it has been held for minHoldMs", () => {
    const tracker = createPitchTracker(frameSize, AUDIO_CONFIG);
    const samples = tone(440);
    expect(tracker.update(samples, sampleRate, 0)).toBeNull();
    expect(tracker.update(samples, sampleRate, AUDIO_CONFIG.minHoldMs - 1)).toBeNull();
    expect(tracker.update(samples, sampleRate, AUDIO_CONFIG.minHoldMs)?.name).toBe("A4");
  });

  it("ignores quiet input and resets on silence", () => {
    expect(holdTone(tone(440, [1], 0.005), 400)).toBeNull();
    const tracker = createPitchTracker(frameSize, AUDIO_CONFIG);
    expect(holdTone(tone(440), 400, tracker)?.name).toBe("A4");
    expect(tracker.update(new Float32Array(frameSize), sampleRate, 1000)).toBeNull();
  });

  it("reset() forgets the current note", () => {
    const tracker = createPitchTracker(frameSize, AUDIO_CONFIG);
    holdTone(tone(440), 400, tracker);
    tracker.reset();
    expect(tracker.update(tone(440), sampleRate, 2000)).toBeNull();
  });
});

describe("staff index mapping", () => {
  it("maps staff indices round-trip", () => {
    const indices = [-15, -6, -2, -1, 0, 2, 4, 7, 10, 12, 20];
    for (const index of indices) {
      const name = staffIndexToNoteName(index);
      expect(noteNameToStaffIndex(name)).toBe(index);
    }
  });

  it("names staff positions across octave boundaries", () => {
    expect(staffIndexToNoteName(0)).toBe("E4");
    expect(staffIndexToNoteName(-2)).toBe("C4");
    expect(staffIndexToNoteName(-3)).toBe("H3");
    expect(staffIndexToNoteName(5)).toBe("C5");
  });
});
