// Calibration: measure the room, the level of the piano, and the tuning of the piano.
// The result is for one device in one room. It is not part of a backup file.
// The assumption is that the piano is in tune with itself. It can be a little low or high as a whole.
//
// These functions are pure. The app gives them one frame of microphone data at a time.

import { floorForSensitivity } from './listen.js';

export const CALIBRATION_KEY = 'piano-sight-reader.calibration';
export const SILENCE_MS = 2000; // the time that the app listens to the quiet room
const CAPTURE_MS = 900; // the longest time that the app listens to one note
const RELEASE_MS = 2500; // the longest wait for the end of a note
const TUNE_SKIP_MS = 120; // the start of a piano note has no stable pitch
const MIN_TUNE_FRAMES = 4;
const FLOOR_MIN = 0.0008;
const FLOOR_MAX = 0.04;
const MAX_CENTS = 45; // a larger error than this sounds as the next key
export const TUNE_NOTES = ['a low C', 'middle C', 'a high C'];

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function median(values) {
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/**
 * The loudness threshold for a room with noise level `noise` and a soft note of level `soft`.
 * The threshold is between the two levels. `noisy` is true if the room is too loud for a soft note.
 */
export function computeFloor(noise, soft) {
  const low = noise * 2.5; // above the noise of the room
  const high = soft * 0.5; // below a soft note
  const noisy = low > high;
  const floor = noisy ? high : clamp(Math.sqrt(Math.max(noise, 1e-5) * soft), low, high);
  return { floor: clamp(floor, FLOOR_MIN, FLOOR_MAX), noisy };
}

/**
 * How far a frequency is from the nearest piano key, in cents (100 cents is one key).
 * @returns {{midi: number, cents: number}} cents is from -50 to 50
 */
export function centsOff(freq) {
  const exact = 69 + 12 * Math.log2(freq / 440);
  const midi = Math.round(exact);
  return { midi, cents: (exact - midi) * 100 };
}

/**
 * The loudness threshold that the app uses.
 * Without a calibration, it comes from the sensitivity setting (1 to 10).
 * With a calibration, the sensitivity moves the calibrated threshold: 6 is no change.
 */
export function effectiveFloor(calibration, sensitivity) {
  if (!calibration) return floorForSensitivity(sensitivity);
  return clamp(calibration.floor * Math.pow(2, (6 - sensitivity) / 2), FLOOR_MIN / 2, FLOOR_MAX);
}

/** Read a stored calibration. Missing or damaged data gives null. */
export function loadCalibration(json) {
  let c;
  try {
    c = JSON.parse(json);
  } catch {
    return null;
  }
  const ok = (v) => typeof v === 'number' && Number.isFinite(v);
  if (!c || c.version !== 1 || !ok(c.floor) || c.floor <= 0) return null;
  return {
    version: 1,
    day: typeof c.day === 'string' ? c.day : '',
    noise: ok(c.noise) ? c.noise : 0,
    soft: ok(c.soft) ? c.soft : 0,
    loud: ok(c.loud) ? c.loud : 0,
    floor: clamp(c.floor, FLOOR_MIN, FLOOR_MAX),
    cents: ok(c.cents) ? clamp(Math.round(c.cents), -MAX_CENTS, MAX_CENTS) : 0,
    noisy: c.noisy === true,
  };
}

/** A short text for the result, for example "12 cents low". */
export function tuningText(cents) {
  if (Math.abs(cents) < 3) return 'in tune';
  return `${Math.abs(cents)} cents ${cents < 0 ? 'low' : 'high'}`;
}

/**
 * The steps of a calibration.
 * phase: 'silence', 'soft', 'loud', 'tune' (with `tuneIndex`), then 'done'.
 * Give each frame of the microphone to feed().
 */
export class Calibrator {
  constructor({ tune = true } = {}) {
    this.tune = tune;
    this.phase = 'silence';
    this.tuneIndex = 0;
    this.state = 'armed'; // of a note step: 'armed', 'capturing' or 'release'
    this.message = ''; // a hint after a step that did not work
    this.start = null;
    this.levels = [];
    this.noise = 0;
    this.soft = 0;
    this.loud = 0;
    this.noteCents = []; // the median error of each tuning note
    this.peak = 0;
    this.t0 = 0;
    this.cents = [];
    this.wrongKey = 0;
  }

  /** The number of the current step, from 1, and the number of steps. */
  get step() {
    const index = { silence: 1, soft: 2, loud: 3, tune: 4 + this.tuneIndex, done: this.steps }[this.phase];
    return index;
  }

  get steps() {
    return this.tune ? 3 + TUNE_NOTES.length : 3;
  }

  /** Stop the tuning steps. The level steps must be complete. */
  skipTuning() {
    if (this.phase === 'tune') {
      this.noteCents = [];
      this.phase = 'done';
    }
    this.tune = false;
  }

  /**
   * @param {{time: number, level: number, freq: number|null}} f one frame. time is in milliseconds.
   * @returns {string} the phase after this frame
   */
  feed(f) {
    if (this.phase === 'done') return this.phase;
    if (this.phase === 'silence') {
      this.start ??= f.time;
      this.levels.push(f.level);
      if (f.time - this.start >= SILENCE_MS) {
        // Most of the frames are below this level. A short noise does not change it much.
        const sorted = [...this.levels].sort((a, b) => a - b);
        this.noise = sorted[Math.floor(sorted.length * 0.9)] ?? 0;
        this.phase = 'soft';
      }
      return this.phase;
    }
    const trigger = Math.max(this.noise * 3, FLOOR_MIN);
    if (this.state === 'armed') {
      if (f.freq != null && f.level > trigger) {
        this.state = 'capturing';
        this.peak = f.level;
        this.t0 = f.time;
        this.cents = [];
        this.wrongKey = 0;
        this.message = '';
      }
    } else if (this.state === 'capturing') {
      this.peak = Math.max(this.peak, f.level);
      const age = f.time - this.t0;
      if (this.phase === 'tune' && f.freq != null && age >= TUNE_SKIP_MS) {
        const { midi, cents } = centsOff(f.freq);
        if (midi % 12 === 0) this.cents.push(cents);
        else this.wrongKey++;
      }
      if (age >= CAPTURE_MS || (age >= 200 && f.level < this.peak * 0.3)) this.endNote(f.time);
    } else if (f.level < Math.max(this.noise * 2.5, this.peak * 0.35) || f.time - this.t0 >= RELEASE_MS) {
      this.state = 'armed'; // the note is over: the next step can start
    }
    return this.phase;
  }

  endNote(time) {
    this.state = 'release';
    this.t0 = time;
    if (this.phase === 'soft') {
      this.soft = this.peak;
      this.phase = 'loud';
    } else if (this.phase === 'loud') {
      this.loud = this.peak;
      this.phase = this.tune ? 'tune' : 'done';
    } else if (this.cents.length >= MIN_TUNE_FRAMES && this.cents.length >= this.wrongKey) {
      this.noteCents.push(median(this.cents));
      if (++this.tuneIndex >= TUNE_NOTES.length) this.phase = 'done';
    } else {
      this.message = this.wrongKey > this.cents.length ? 'That was not a C. Try again.' : 'That was too short. Try again, and hold the key.';
    }
  }

  /** The result, when the phase is 'done'. */
  result(day = '') {
    const soft = Math.min(this.soft, this.loud) || this.soft; // the player can mix the two notes up
    const { floor, noisy } = computeFloor(this.noise, soft);
    const cents = this.noteCents.length ? clamp(Math.round(median(this.noteCents)), -MAX_CENTS, MAX_CENTS) : 0;
    return { version: 1, day, noise: this.noise, soft, loud: Math.max(this.soft, this.loud), floor, cents, noisy };
  }
}
