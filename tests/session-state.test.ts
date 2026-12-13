import { describe, expect, it } from "vitest";
import { recordCorrectNote, sessionSummary } from "../src/session-state";

describe("session state behavior", () => {
  it("locks input after a correct note", () => {
    const next = recordCorrectNote({ inputLocked: false, notesCompleted: 0 }, 10);
    expect(next.inputLocked).toBe(true);
    expect(next.notesCompleted).toBe(1);
    expect(next.shouldEnd).toBe(false);
  });

  it("ends the session after the configured number of notes", () => {
    expect(recordCorrectNote({ inputLocked: false, notesCompleted: 9 }, 10).shouldEnd).toBe(true);
  });
});

describe("session summary", () => {
  const note = (seconds: number, incorrectAttempts = 0) => ({ startTime: 0, endTime: seconds * 1000, incorrectAttempts });

  it("gives 5 stars for fast, mistake-free playing", () => {
    const summary = sessionSummary(Array.from({ length: 10 }, () => note(1.5)));
    expect(summary).toMatchObject({ stars: 5, count: 10, totalErrors: 0, perfectCount: 10 });
    expect(summary.avgTimeSec).toBeCloseTo(1.5);
  });

  it("drops stars for mistakes and slow answers, but never below 1", () => {
    expect(sessionSummary(Array.from({ length: 10 }, () => note(6, 1))).stars).toBe(3);
    expect(sessionSummary(Array.from({ length: 10 }, () => note(30, 5))).stars).toBe(1);
  });

  it("counts first-try notes and wrong notes", () => {
    const summary = sessionSummary([note(2), note(2, 2), note(2, 1)]);
    expect(summary.perfectCount).toBe(1);
    expect(summary.totalErrors).toBe(3);
  });

  it("handles an empty session", () => {
    expect(sessionSummary([])).toMatchObject({ stars: 5, count: 0, avgTimeSec: 0 });
  });
});
