import { calculateBearingDegrees, haversineMeters } from './trailSafetyMath';

export interface MorseStep {
  on: boolean;
  durationMs: number;
}

/**
 * Standard International Morse Code SOS (... --- ...)
 * Dots: 200ms ON, Dashes: 600ms ON, Intra-symbol gap: 200ms OFF,
 * Inter-letter gap: 600ms OFF, Inter-word pause: 1400ms OFF.
 */
export const MORSE_SOS_STEPS: MorseStep[] = [
  // S (...)
  { on: true, durationMs: 200 },
  { on: false, durationMs: 200 },
  { on: true, durationMs: 200 },
  { on: false, durationMs: 200 },
  { on: true, durationMs: 200 },
  { on: false, durationMs: 600 },
  // O (---)
  { on: true, durationMs: 600 },
  { on: false, durationMs: 200 },
  { on: true, durationMs: 600 },
  { on: false, durationMs: 200 },
  { on: true, durationMs: 600 },
  { on: false, durationMs: 600 },
  // S (...)
  { on: true, durationMs: 200 },
  { on: false, durationMs: 200 },
  { on: true, durationMs: 200 },
  { on: false, durationMs: 200 },
  { on: true, durationMs: 200 },
  { on: false, durationMs: 1400 },
];

export function isVibrationMotorReady(): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') {
    return false;
  }
  const ua = navigator.userAgent || '';
  const isAppleMobile = /iPhone|iPad|iPod/i.test(ua);
  // iOS Safari exposes or omits vibrate cleanly; real Android/Chromium browsers vibrate physically
  return !isAppleMobile;
}

function tryVibrate(pattern: number | number[]): boolean {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      return navigator.vibrate(pattern);
    }
  } catch {
    // Ignore vibration denial
  }
  return false;
}

let sharedAudioCtx: AudioContext | null = null;

export function getOrResumeAudioContext(): AudioContext | null {
  try {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx.state === 'suspended') {
      void sharedAudioCtx.resume();
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

function playToneSequence(
  notes: Array<{ freq: number; delaySec: number; durSec: number; type?: OscillatorType; gain?: number }>
): void {
  const ctx = getOrResumeAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    for (const n of notes) {
      const osc = ctx.createOscillator();
      const gainNode = ctx.createGain();
      osc.type = n.type || 'sine';
      const t0 = now + n.delaySec;
      osc.frequency.setValueAtTime(n.freq, t0);
      gainNode.gain.setValueAtTime(0.001, t0);
      gainNode.gain.linearRampToValueAtTime(n.gain ?? 0.22, t0 + 0.015);
      gainNode.gain.exponentialRampToValueAtTime(0.001, t0 + n.durSec);
      osc.connect(gainNode);
      gainNode.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + n.durSec + 0.01);
    }
  } catch {
    // Ignore audio context autoplay restrictions
  }
}

/**
 * Eyes-Free Haptic Turn Left: Two short pulses [150, 100, 150] + descending audio cue
 */
export function playTurnLeftCue(): void {
  tryVibrate([150, 100, 150]);
  playToneSequence([
    { freq: 660, delaySec: 0, durSec: 0.14, type: 'triangle', gain: 0.2 },
    { freq: 523.25, delaySec: 0.18, durSec: 0.14, type: 'triangle', gain: 0.2 },
  ]);
}

/**
 * Eyes-Free Haptic Turn Right: One long, one short pulse [400, 100, 150] + ascending audio cue
 */
export function playTurnRightCue(): void {
  tryVibrate([400, 100, 150]);
  playToneSequence([
    { freq: 523.25, delaySec: 0, durSec: 0.28, type: 'triangle', gain: 0.2 },
    { freq: 783.99, delaySec: 0.34, durSec: 0.14, type: 'triangle', gain: 0.22 },
  ]);
}

/**
 * Eyes-Free Summit / Checkpoint Reached: Three celebratory pulses [200, 100, 200, 100, 400] + 3-note triad
 */
export function playSummitCheckpointCue(): void {
  tryVibrate([200, 100, 200, 100, 400]);
  playToneSequence([
    { freq: 523.25, delaySec: 0, durSec: 0.16, type: 'sine', gain: 0.22 },
    { freq: 659.25, delaySec: 0.18, durSec: 0.16, type: 'sine', gain: 0.22 },
    { freq: 783.99, delaySec: 0.36, durSec: 0.32, type: 'sine', gain: 0.26 },
  ]);
}

/**
 * Urgent Off-Trail Warning: [400, 150, 400, 150, 700] + crisp Web Audio sonar chime fallback
 */
export function playUrgentOffTrailCue(tripleBuzz = false): void {
  tryVibrate(tripleBuzz ? [500, 150, 500, 150, 500] : [400, 150, 400, 150, 700]);
  playToneSequence([
    { freq: 987.77, delaySec: 0, durSec: 0.22, type: 'sawtooth', gain: 0.18 },
    { freq: 783.99, delaySec: 0.26, durSec: 0.22, type: 'sawtooth', gain: 0.18 },
    { freq: 1174.66, delaySec: 0.52, durSec: 0.34, type: 'triangle', gain: 0.24 },
  ]);
}

/**
 * Loud Fall / Impact Alarm pulse
 */
export function playFallImpactAlarmPulse(): void {
  tryVibrate([600, 200, 600]);
  playToneSequence([
    { freq: 1100, delaySec: 0, durSec: 0.26, type: 'sawtooth', gain: 0.3 },
    { freq: 1480, delaySec: 0.3, durSec: 0.32, type: 'sawtooth', gain: 0.32 },
    { freq: 1100, delaySec: 0.68, durSec: 0.26, type: 'sawtooth', gain: 0.3 },
  ]);
}

/**
 * Gentle Micro-Movement Inactivity check-in chime
 */
export function playInactivityCheckPromptCue(): void {
  tryVibrate([250, 150, 250]);
  playToneSequence([
    { freq: 659.25, delaySec: 0, durSec: 0.22, type: 'sine', gain: 0.22 },
    { freq: 880, delaySec: 0.28, durSec: 0.28, type: 'sine', gain: 0.24 },
  ]);
}

/**
 * Angle between two 3D accelerometer gravity vectors in degrees [0, 180].
 */
export function vectorTiltDeltaDegrees(
  a: { x: number; y: number; z: number },
  b: { x: number; y: number; z: number }
): number {
  const magA = Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z);
  const magB = Math.sqrt(b.x * b.x + b.y * b.y + b.z * b.z);
  if (magA < 1e-3 || magB < 1e-3) return 0;
  const dot = a.x * b.x + a.y * b.y + a.z * b.z;
  const cosTheta = Math.min(1, Math.max(-1, dot / (magA * magB)));
  return (Math.acos(cosTheta) * 180) / Math.PI;
}

export interface WaypointCueMatch {
  key: string;
  type: 'left' | 'right' | 'summit';
  distanceMeters: number;
  turnAngleDeg: number;
}

/**
 * Scans the active trail's polyline vertices and peak endpoint to detect
 * upcoming Left/Right forks (turn >= 22 deg) or Summit/Checkpoint arrival within 20m.
 */
export function evaluateWaypointTurnCue(
  currentLat: number,
  currentLng: number,
  trailId: string,
  trailCoords: [number, number][],
  peakCoord: [number, number] | undefined,
  firedKeys: Set<string>
): WaypointCueMatch | null {
  if (!Array.isArray(trailCoords) || trailCoords.length < 2) return null;

  // 1. Check summit / final checkpoint arrival within 20m
  const summitPt = peakCoord || trailCoords[trailCoords.length - 1];
  if (summitPt) {
    const summitKey = `${trailId}:summit`;
    const distSummit = haversineMeters(currentLat, currentLng, summitPt[0], summitPt[1]);
    if (distSummit <= 20 && !firedKeys.has(summitKey)) {
      return {
        key: summitKey,
        type: 'summit',
        distanceMeters: Math.round(distSummit),
        turnAngleDeg: 0,
      };
    }
  }

  // 2. Check intermediate trail forks / turns within 20m
  for (let i = 1; i < trailCoords.length - 1; i++) {
    const wp = trailCoords[i];
    const dist = haversineMeters(currentLat, currentLng, wp[0], wp[1]);
    if (dist > 20) continue;

    const key = `${trailId}:wp:${i}`;
    if (firedKeys.has(key)) continue;

    const prev = trailCoords[i - 1];
    const next = trailCoords[i + 1];
    const inBearing = calculateBearingDegrees(prev[0], prev[1], wp[0], wp[1]);
    const outBearing = calculateBearingDegrees(wp[0], wp[1], next[0], next[1]);

    let signedDelta = outBearing - inBearing;
    if (signedDelta > 180) signedDelta -= 360;
    if (signedDelta < -180) signedDelta += 360;

    if (Math.abs(signedDelta) >= 22) {
      return {
        key,
        type: signedDelta < 0 ? 'left' : 'right',
        distanceMeters: Math.round(dist),
        turnAngleDeg: Math.round(signedDelta),
      };
    }
  }

  return null;
}
