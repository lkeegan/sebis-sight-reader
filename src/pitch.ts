import { PitchDetector } from "pitchy";
import type { AudioConfig } from "./config";
import { frequencyToNote, type Note } from "./note-utils";

/** Number of recent pitch estimates the median is taken over. */
const PITCH_WINDOW = 5;

/**
 * Turns microphone frames into a stable detected note:
 * - pitchy estimates the pitch; quiet, unclear or out-of-range frames reset the tracker;
 * - octave jumps relative to the previous estimate are folded back (common with harmonics);
 * - a median over recent frames smooths the estimate;
 * - a note is only reported once it has been held for `minHoldMs`.
 */
export function createPitchTracker(frameSize: number, config: AudioConfig) {
  const detector = PitchDetector.forFloat32Array(frameSize);
  const recentPitches: number[] = [];
  let frequency: number | null = null;
  let pendingNote: Note | null = null;
  let pendingSince = 0;
  let detectedNote: Note | null = null;

  const reset = () => {
    recentPitches.length = 0;
    frequency = null;
    pendingNote = null;
    pendingSince = 0;
    detectedNote = null;
  };

  /** Feeds one frame of samples; returns the currently detected note (or null). */
  const update = (samples: Float32Array, sampleRate: number, now: number): Note | null => {
    let sumSquares = 0;
    for (const sample of samples) sumSquares += sample * sample;
    const rms = Math.sqrt(sumSquares / samples.length);

    const [pitch, clarity] = detector.findPitch(samples, sampleRate);
    if (
      !pitch ||
      clarity < config.clarityThreshold ||
      pitch < config.minPitchHz ||
      pitch > config.maxPitchHz ||
      rms < config.rmsThreshold
    ) {
      reset();
      return null;
    }

    let adjustedPitch = pitch;
    if (frequency) {
      if (Math.abs(adjustedPitch * 2 - frequency) / frequency < config.octaveTolerance) {
        adjustedPitch *= 2;
      } else if (Math.abs(adjustedPitch / 2 - frequency) / frequency < config.octaveTolerance) {
        adjustedPitch /= 2;
      }
    }

    recentPitches.push(adjustedPitch);
    if (recentPitches.length > PITCH_WINDOW) recentPitches.shift();
    const sorted = [...recentPitches].sort((a, b) => a - b);
    frequency = sorted[Math.floor(sorted.length / 2)];

    const candidate = frequencyToNote(frequency);
    if (!pendingNote || pendingNote.midi !== candidate.midi) {
      pendingNote = candidate;
      pendingSince = now;
    }
    if (now - pendingSince >= config.minHoldMs) {
      detectedNote = pendingNote;
    }
    return detectedNote;
  };

  return { update, reset };
}
