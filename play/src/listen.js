// The analysis of one frame of microphone audio.
// The app and the tool `tools/analyze.mjs` use the same function, so that a
// saved recording gives the same events as the live microphone.

import { detectPitch, rms } from './pitch.js';
import { freqToMidi } from './notes.js';

export const WINDOW = 4096; // samples in one frame
export const FRAME_MS = 40; // time between frames
const MIDI_LOW = 33; // A1
const MIDI_HIGH = 96; // C7

/**
 * @param {Float32Array} buf the most recent WINDOW samples
 * @param {number} sampleRate
 * @param {import('./tracker.js').NoteTracker} tracker
 * @param {number} time time of the frame in milliseconds
 * @param {number} [cents] the tuning of the piano from a calibration: how far it is above (+) or below (-) the standard pitch
 * @returns {{level: number, midi: number|null, clarity: number|null, events: object[]}}
 */
export function analyzeFrame(buf, sampleRate, tracker, time, cents = 0) {
  const level = rms(buf);
  let midi = null;
  let clarity = null;
  // During a hold, continue to look for a pitch in quiet frames, and accept
  // a less clear pitch. A held piano note becomes quiet quickly.
  const holding = tracker.holding;
  if (level >= tracker.rmsFloor || (holding && level > 0.0003)) {
    const res = detectPitch(buf, sampleRate, holding ? { minClarity: 0.6 } : undefined);
    if (res) {
      clarity = res.clarity;
      const m = freqToMidi(res.freq / Math.pow(2, cents / 1200));
      if (m >= MIDI_LOW && m <= MIDI_HIGH) midi = m;
    }
  }
  return { level, midi, clarity, events: tracker.push(level, midi, time) };
}

/** Level floor for a sensitivity from 1 (least sensitive) to 10 (most sensitive). */
export function floorForSensitivity(sensitivity) {
  return 0.04 / Math.pow(2, (sensitivity - 1) / 2);
}
