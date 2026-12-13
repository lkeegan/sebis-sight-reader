export const DEFAULT_SESSION_NOTES = 10;

export interface SessionState {
  notesCompleted: number;
  /** True while celebrating a correct note (or after the session ended): ignore the microphone. */
  inputLocked: boolean;
}

export function recordCorrectNote(state: SessionState, totalNotes: number) {
  const notesCompleted = state.notesCompleted + 1;
  return {
    ...state,
    notesCompleted,
    inputLocked: true,
    shouldEnd: notesCompleted >= totalNotes,
  };
}

export interface NoteStat {
  startTime: number;
  endTime: number;
  incorrectAttempts: number;
}

/** Stars (1–5, from accuracy and speed) and the figures shown on the "Well done" screen. */
export function sessionSummary(noteStats: NoteStat[]) {
  const count = noteStats.length;
  const totalErrors = noteStats.reduce((sum, s) => sum + s.incorrectAttempts, 0);
  const avgTimeMs = count > 0 ? noteStats.reduce((sum, s) => sum + (s.endTime - s.startTime), 0) / count : 0;
  const perfectCount = noteStats.filter((s) => s.incorrectAttempts === 0).length;

  let stars = 5;
  if (count > 0) {
    const accuracy = 1 - Math.min(totalErrors / (count * 2), 1);
    const speedScore = Math.max(0, Math.min(1, 1 - (avgTimeMs - 2000) / 8000));
    stars = Math.max(1, Math.min(5, Math.round((accuracy * 0.6 + speedScore * 0.4) * 5)));
  }
  return { stars, count, totalErrors, perfectCount, avgTimeSec: avgTimeMs / 1000 };
}
