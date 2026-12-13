import "./style.css";
import confetti from "canvas-confetti";
import {
  adjustNoteForKeyChange,
  buildNotePoolForLevel,
  effectiveNoteName,
  midiToFrequency,
  notesMatchByMidi,
  noteNameToMidi,
  type KeySignatureKey,
  type Note,
} from "./note-utils";
import { AUDIO_CONFIG, CLEF_STYLE, CLEFS, KEY_SIGNATURE_POSITIONS, STAFF_DEFAULT, type ClefDefinition } from "./config";
import { createStaffRenderer } from "./staff-renderer";
import { DEFAULT_SESSION_NOTES, recordCorrectNote, sessionSummary, type NoteStat } from "./session-state";
import { createPitchTracker } from "./pitch";
import { setupAppUpdates } from "./app-update";
import { clefIconSvg } from "./clef-icon";

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T | null;

const dom = {
  app: document.querySelector<HTMLElement>(".app"),
  header: byId("flow-header"),
  stepClef: document.querySelector<HTMLElement>(".clef-step"),
  stepKey: document.querySelector<HTMLElement>(".key-step"),
  stepLevel: document.querySelector<HTMLElement>(".level-step"),
  status: byId("status"),
  micButton: byId<HTMLButtonElement>("mic-fallback"),
  stage: document.querySelector<HTMLElement>(".stage"),
  canvas: byId<HTMLCanvasElement>("staff")!,
  playNote: byId<HTMLButtonElement>("play-note"),
  restart: byId<HTMLButtonElement>("restart-flow"),
  sessionBar: byId("session-bar"),
  progressLabel: byId("progress-label"),
  progressFill: byId("progress-fill"),
  endScreen: byId("end-screen"),
  confettiCanvas: byId<HTMLCanvasElement>("confetti-canvas"),
  redo: byId<HTMLButtonElement>("redo-session"),
};

/** Choice buttons for each setup step, paired with the value they select. */
const clefButtons = Object.values(CLEFS).map((clef) => [byId<HTMLButtonElement>(`clef-${clef.id}`), clef] as const);
const keyButtons = (
  [
    ["sig-natural", "natural"],
    ["sig-sharp", "sharp"],
    ["sig-sharp-2", "sharp2"],
    ["sig-sharp-3", "sharp3"],
    ["sig-flat", "flat"],
    ["sig-flat-2", "flat2"],
    ["sig-flat-3", "flat3"],
  ] as const
).map(([id, key]) => [byId<HTMLButtonElement>(id), key as KeySignatureKey] as const);
const levelButtons = [1, 2, 3, 4].map((level) => [byId<HTMLButtonElement>(`level-${level}`), level] as const);

const confettiInstance = dom.confettiCanvas
  ? confetti.create(dom.confettiCanvas, { resize: true, useWorker: true })
  : confetti;

const NOTES_PER_SESSION = DEFAULT_SESSION_NOTES;
const NEXT_NOTE_DELAY_MS = 1000;
const CONFETTI_MS = 3000;
const CELEBRATION_MS = 700;
/** Repeated detections of the same wrong note within this window count as one mistake. */
const WRONG_COOLDOWN_MS = 350;
/** After a new note appears, ignore the previous (correct) note still ringing for this long. */
const CARRYOVER_IGNORE_MS = 3000;

const MIC_HINTS = {
  off: "Enable the microphone to start",
  requesting: "Waiting for microphone permission…",
  denied: "No microphone access. Please allow it for this app, then tap the button again.",
} as const;
/** Sessions can only start once the microphone is listening: without it the app can't hear notes. */
type MicState = keyof typeof MIC_HINTS | "on";
type FlowStep = "clef" | "key" | "level" | "session";

const renderer = createStaffRenderer({
  canvas: dom.canvas,
  keySignaturePositions: KEY_SIGNATURE_POSITIONS,
  staffDefaults: STAFF_DEFAULT,
  clefStyle: CLEF_STYLE,
});

// Setup choices.
let currentClef: ClefDefinition = CLEFS.treble;
let keySignature: KeySignatureKey = "natural";
let currentLevel = 1;
let currentStep: FlowStep = "clef";

// Audio.
let micState: MicState = "off";
let audioContext: AudioContext | null = null;
let analyser: AnalyserNode | null = null;
let timeData: Float32Array<ArrayBuffer> | null = null;
let pitchTracker: ReturnType<typeof createPitchTracker> | null = null;
let playbackActive = false;

// Session.
let notePool: Note[] = [];
let targetNote: Note | null = null;
let detectedNote: Note | null = null;
let notesCompleted = 0;
let inputLocked = false;
let nextNoteTimer: ReturnType<typeof setTimeout> | null = null;
let noteStats: NoteStat[] = [];
let currentNoteStart = 0;
let currentNoteErrors = 0;
let lastWrongMidi: number | null = null;
let lastWrongAt = 0;
let carryoverIgnoreMidi: number | null = null;
let carryoverIgnoreUntil = 0;

// Animations for a correct note: the note wobbles, then flies away.
let celebrationUntil = 0;
let flyAway: {
  start: number;
  duration: number;
  dx: number;
  dy: number;
  loops: number;
  loopRadius: number;
  phase: number;
} | null = null;

let appUpdates: ReturnType<typeof setupAppUpdates> | null = null;
const isStandalonePwa =
  window.matchMedia?.("(display-mode: standalone)")?.matches ||
  (window.navigator as Navigator & { standalone?: boolean }).standalone;

const setPressed = (button: HTMLButtonElement | null, isPressed: boolean) => {
  if (!button) return;
  button.classList.toggle("active", isPressed);
  button.setAttribute("aria-pressed", String(isPressed));
};

const setHidden = (element: HTMLElement | null, hidden: boolean) => {
  element?.classList.toggle("hidden", hidden);
};

const getAudioContextConstructor = () =>
  window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

// ---------------------------------------------------------------------------------------------
// Drawing
// ---------------------------------------------------------------------------------------------

function resizeCanvas() {
  const stageHeight = dom.stage ? dom.stage.getBoundingClientRect().height : 420;
  renderer.resize(stageHeight);
  drawStaff();
}

function drawStaff() {
  const isMatch = notesMatchByMidi(detectedNote, targetNote, keySignature);
  renderer.draw({
    clef: currentClef,
    keySignature,
    targetNote,
    detectedNote,
    isMatch,
    jitter: isMatch ? getCelebrationJitter() : null,
    targetOffset: isMatch ? getFlyAwayOffset() : null,
  });
}

function getCelebrationJitter() {
  const now = performance.now();
  if (now > celebrationUntil) return null;
  const wobble = (now - (celebrationUntil - CELEBRATION_MS)) / CELEBRATION_MS;
  const amplitude = 6;
  return {
    x: Math.sin(wobble * Math.PI * 6) * amplitude,
    y: Math.cos(wobble * Math.PI * 5) * amplitude,
  };
}

function startFlyAway() {
  const angle = Math.random() * Math.PI * 2;
  const distance = 180 + Math.random() * 120;
  flyAway = {
    start: performance.now(),
    duration: Math.max(600, NEXT_NOTE_DELAY_MS * 0.9),
    dx: Math.cos(angle) * distance,
    dy: Math.sin(angle) * distance,
    loops: 1 + Math.floor(Math.random() * 2),
    loopRadius: 18 + Math.random() * 12,
    phase: Math.random() * Math.PI * 2,
  };
}

function getFlyAwayOffset() {
  if (!flyAway) return null;
  const elapsed = performance.now() - flyAway.start;
  const tRaw = Math.min(Math.max(elapsed / flyAway.duration, 0), 1);
  const t = tRaw * tRaw;
  const loopAngle = tRaw * flyAway.loops * Math.PI * 2 + flyAway.phase;
  return {
    offset: {
      x: flyAway.dx * t + Math.sin(loopAngle) * flyAway.loopRadius,
      y: flyAway.dy * t + Math.cos(loopAngle) * flyAway.loopRadius,
    },
    scale: 1 + t * 0.6,
    alpha: 1 - tRaw * tRaw,
  };
}

// ---------------------------------------------------------------------------------------------
// Setup flow
// ---------------------------------------------------------------------------------------------

function setClef(nextClef: ClefDefinition) {
  currentClef = nextClef;
  for (const [button, clef] of clefButtons) setPressed(button, clef === currentClef);
}

function setKeySignature(nextSignature: KeySignatureKey) {
  const previousSignature = keySignature;
  keySignature = nextSignature;
  for (const [button, key] of keyButtons) setPressed(button, key === keySignature);
  if (targetNote) {
    targetNote = adjustNoteForKeyChange(targetNote, previousSignature, keySignature, currentClef.baseNote);
  }
  drawStaff();
}

function setLevel(nextLevel: number) {
  currentLevel = nextLevel;
  for (const [button, level] of levelButtons) setPressed(button, level === currentLevel);
}

function setFlow(step: FlowStep) {
  currentStep = step;
  if (step === "clef") {
    // Back at the start: a good moment to apply an update found during the session.
    appUpdates?.notifyIdle();
  }
  const inSession = step === "session";
  if (!inSession && nextNoteTimer) {
    // Leaving mid-session (X button): don't let a pending "next note" / "end session" fire later.
    clearTimeout(nextNoteTimer);
    nextNoteTimer = null;
  }
  dom.stepClef?.classList.toggle("active", step === "clef");
  dom.stepKey?.classList.toggle("active", step === "key");
  dom.stepLevel?.classList.toggle("active", step === "level");
  dom.app?.classList.toggle("in-session", inSession);
  setHidden(dom.header, inSession);
  setHidden(dom.stage, !inSession);
  setHidden(dom.sessionBar, !inSession);
  if (inSession) {
    requestAnimationFrame(resizeCanvas);
  }
}

// ---------------------------------------------------------------------------------------------
// Microphone
// ---------------------------------------------------------------------------------------------

/** Enables the start flow only when the microphone is on, and shows why it is locked otherwise. */
function setMicState(next: MicState) {
  micState = next;
  const ready = micState === "on";
  for (const [button] of clefButtons) {
    if (button) button.disabled = !ready;
  }
  setHidden(dom.micButton, ready || micState === "requesting");
  setHidden(dom.status, ready);
  if (dom.status && micState !== "on") dom.status.textContent = MIC_HINTS[micState];
}

async function startListening() {
  if (micState === "on") return;
  try {
    setMicState("requesting");
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const AudioContextConstructor = getAudioContextConstructor();
    if (!AudioContextConstructor) throw new Error("AudioContext not supported");
    audioContext = new AudioContextConstructor();
    analyser = audioContext.createAnalyser();
    analyser.fftSize = AUDIO_CONFIG.fftSize;
    analyser.smoothingTimeConstant = AUDIO_CONFIG.smoothing;
    audioContext.createMediaStreamSource(stream).connect(analyser);
    timeData = new Float32Array(analyser.fftSize) as Float32Array<ArrayBuffer>;
    pitchTracker = createPitchTracker(analyser.fftSize, AUDIO_CONFIG);
    setMicState("on");
    tick();
  } catch {
    setMicState("denied");
  }
}

function detectPitch() {
  if (!analyser || !timeData || !audioContext || !pitchTracker || playbackActive) return;
  analyser.getFloatTimeDomainData(timeData);
  detectedNote = pitchTracker.update(timeData, audioContext.sampleRate, performance.now());
}

// ---------------------------------------------------------------------------------------------
// Session
// ---------------------------------------------------------------------------------------------

function beginSession(level: number) {
  setLevel(level);
  if (micState !== "on") {
    // Can't hear the notes without the microphone: back to the start, which explains why.
    setFlow("clef");
    return;
  }
  setFlow("session");
  notesCompleted = 0;
  noteStats = [];
  inputLocked = false;
  notePool = buildNotePoolForLevel(currentClef.id, currentClef.baseNote, currentLevel, keySignature);
  updateProgress();
  pickRandomNote();
}

function targetNoteMidi(note: Note | null): number | null {
  const effectiveName = note ? effectiveNoteName(note, keySignature) : null;
  return effectiveName ? noteNameToMidi(effectiveName) : null;
}

function pickRandomNote() {
  const previousTargetMidi = targetNoteMidi(targetNote);
  targetNote = { ...notePool[Math.floor(Math.random() * notePool.length)] };
  const nextTargetMidi = targetNoteMidi(targetNote);
  if (previousTargetMidi !== null && nextTargetMidi !== null && previousTargetMidi !== nextTargetMidi) {
    carryoverIgnoreMidi = previousTargetMidi;
    carryoverIgnoreUntil = performance.now() + CARRYOVER_IGNORE_MS;
  } else {
    carryoverIgnoreMidi = null;
  }
  flyAway = null;
  celebrationUntil = 0;
  currentNoteStart = performance.now();
  currentNoteErrors = 0;
  drawStaff();
}

function updateProgress() {
  if (!dom.progressLabel || !dom.progressFill) return;
  dom.progressLabel.textContent = `${notesCompleted} / ${NOTES_PER_SESSION}`;
  dom.progressFill.style.width = `${(notesCompleted / NOTES_PER_SESSION) * 100}%`;
}

function handleCorrectNote() {
  const now = performance.now();
  celebrationUntil = now + CELEBRATION_MS;
  startFlyAway();
  noteStats.push({ startTime: currentNoteStart, endTime: now, incorrectAttempts: currentNoteErrors });
  const next = recordCorrectNote({ notesCompleted, inputLocked }, NOTES_PER_SESSION);
  notesCompleted = next.notesCompleted;
  inputLocked = next.inputLocked;
  updateProgress();
  lastWrongMidi = null;
  if (nextNoteTimer) clearTimeout(nextNoteTimer);
  nextNoteTimer = setTimeout(() => {
    if (next.shouldEnd) {
      endSession();
    } else {
      inputLocked = false;
      pickRandomNote();
    }
  }, NEXT_NOTE_DELAY_MS);
}

function handleWrongNote(midi: number, now: number) {
  if (carryoverIgnoreMidi !== null) {
    // Lingering audio from the previous correct note after the next note appeared: ignore it.
    if (midi === carryoverIgnoreMidi) return;
    carryoverIgnoreMidi = null;
  }
  if (midi !== lastWrongMidi || now - lastWrongAt > WRONG_COOLDOWN_MS) {
    currentNoteErrors += 1;
    lastWrongMidi = midi;
    lastWrongAt = now;
  }
}

function tick() {
  if (micState !== "on") return;
  if (!inputLocked) {
    detectPitch();
    const now = performance.now();
    if (carryoverIgnoreMidi !== null && now > carryoverIgnoreUntil) {
      carryoverIgnoreMidi = null;
    }
    if (currentStep === "session" && detectedNote && targetNote) {
      if (notesMatchByMidi(detectedNote, targetNote, keySignature)) {
        handleCorrectNote();
      } else {
        const midi = typeof detectedNote.midi === "number" ? detectedNote.midi : noteNameToMidi(detectedNote.name);
        if (midi !== null) handleWrongNote(midi, now);
      }
    }
  }
  drawStaff();
  requestAnimationFrame(tick);
}

function endSession() {
  inputLocked = true;
  const summary = sessionSummary(noteStats);
  const starsEl = dom.endScreen?.querySelector(".end-stars");
  const statsEl = dom.endScreen?.querySelector(".end-stats");
  if (starsEl) {
    starsEl.textContent = "⭐".repeat(summary.stars) + "☆".repeat(5 - summary.stars);
  }
  if (statsEl) {
    statsEl.innerHTML =
      `<div>${summary.perfectCount} / ${summary.count} first try</div>` +
      `<div>${summary.totalErrors} wrong note${summary.totalErrors !== 1 ? "s" : ""}</div>` +
      `<div>${summary.avgTimeSec.toFixed(1)}s avg per note</div>`;
  }

  dom.endScreen?.classList.add("show");
  const end = performance.now() + CONFETTI_MS;
  (function burst() {
    confettiInstance({
      particleCount: 60,
      spread: 100,
      startVelocity: 90,
      ticks: 70,
      gravity: 0.8,
      scalar: 1.15,
      colors: ["#ff3b3b", "#1f7bff", "#ffffff"],
      origin: { x: Math.random(), y: 0 },
    });
    if (performance.now() < end) requestAnimationFrame(burst);
  })();
  const redoButton = dom.redo;
  if (redoButton) {
    redoButton.classList.remove("show");
    setTimeout(() => redoButton.classList.add("show"), CONFETTI_MS);
  }
}

/** Plays the target note (piano-like additive synth); the microphone is ignored meanwhile. */
function playNoteSound(note: Note) {
  if (playbackActive) return;
  const noteName = effectiveNoteName(note, keySignature);
  const midi = noteName ? noteNameToMidi(noteName) : null;
  if (midi === null) return;
  const frequency = midiToFrequency(midi);

  const AudioContextConstructor = getAudioContextConstructor();
  if (!AudioContextConstructor) return;
  audioContext ??= new AudioContextConstructor();
  const ctx = audioContext;
  if (ctx.state === "suspended") ctx.resume();

  const harmonics = [1, 0.4, 0.2, 0.15, 0.1, 0.05];
  const attack = 0.01;
  const decay = 0.15;
  const sustainLevel = 0.3;
  const release = 0.4;
  const sustainDuration = 0.24;
  const totalDuration = attack + decay + sustainDuration + release;
  const cooldownMs = 300;
  const now = ctx.currentTime;

  const masterGain = ctx.createGain();
  masterGain.gain.setValueAtTime(0, now);
  masterGain.gain.linearRampToValueAtTime(0.35, now + attack);
  masterGain.gain.linearRampToValueAtTime(0.35 * sustainLevel, now + attack + decay);
  masterGain.gain.setValueAtTime(0.35 * sustainLevel, now + attack + decay + sustainDuration);
  masterGain.gain.linearRampToValueAtTime(0, now + totalDuration);
  masterGain.connect(ctx.destination);

  harmonics.forEach((amplitude, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = frequency * (i + 1);
    gain.gain.value = amplitude;
    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(now);
    osc.stop(now + totalDuration + 0.05);
  });

  playbackActive = true;
  detectedNote = null;
  pitchTracker?.reset();
  dom.playNote?.classList.add("active");
  setTimeout(() => {
    playbackActive = false;
    pitchTracker?.reset();
    dom.playNote?.classList.remove("active");
  }, totalDuration * 1000 + cooldownMs);
}

// ---------------------------------------------------------------------------------------------
// Wiring
// ---------------------------------------------------------------------------------------------

for (const [button, clef] of clefButtons) {
  if (!button) continue;
  button.innerHTML = clefIconSvg(clef);
  button.setAttribute("aria-label", `${clef.name} clef`);
  button.addEventListener("click", () => {
    setClef(clef);
    setFlow("key");
  });
}
for (const [button, key] of keyButtons) {
  button?.addEventListener("click", () => {
    setKeySignature(key);
    setFlow("level");
  });
}
for (const [button, level] of levelButtons) {
  button?.addEventListener("click", () => beginSession(level));
}
dom.restart?.addEventListener("click", () => setFlow("clef"));
dom.playNote?.addEventListener("click", () => {
  if (targetNote) playNoteSound(targetNote);
});
dom.redo?.addEventListener("click", () => {
  dom.endScreen?.classList.remove("show");
  setFlow("clef");
});
dom.micButton?.addEventListener("click", startListening);
window.addEventListener("resize", resizeCanvas);

resizeCanvas();
setClef(CLEFS.treble);
setKeySignature("natural");
setLevel(1);
setFlow("clef");
if (isStandalonePwa) {
  // Home-screen apps ask for the microphone on the first tap.
  setMicState("off");
} else {
  startListening();
}

if (document.fonts) {
  // The canvas only uses Noto Music, which `fonts.ready` alone does not wait for if nothing
  // has requested it yet. Load it explicitly so the staff is redrawn with the real glyphs
  // rather than a system fallback whose shapes and metrics differ.
  Promise.allSettled([document.fonts.load('72px "Noto Music"', "𝄞𝄢𝄡♯♭"), document.fonts.ready]).then(() => {
    resizeCanvas();
  });
}

if (import.meta.env.PROD) {
  window.addEventListener("load", () => {
    appUpdates = setupAppUpdates({
      base: import.meta.env.BASE_URL,
      buildId: __BUILD_ID__,
      isBusy: () => currentStep === "session",
    });
  });
}
