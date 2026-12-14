// The spectrogram: a debug picture of the sound from the microphone.
// Time goes from left to right. Pitch goes from the bottom (low) to the top (high).
// A brighter point is a louder sound.
//
// The vertical scale is in piano keys, not in hertz: each key has the same height.

export const SPEC_FFT = 16384; // a long window: steps of approximately 3 Hz, so low keys are separate
export const SPEC_LOW = 33; // A1
export const SPEC_HIGH = 96; // C7
const ROW = 6; // pixels for one key
const COLUMN = 2; // pixels for one frame
const DB_MIN = -95; // this level and below is black
const DB_MAX = -25; // this level and above is white
const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

const freqOf = (midi) => 440 * Math.pow(2, (midi - 69) / 12);
const midiOf = (freq) => 69 + 12 * Math.log2(freq / 440);
export const noteName = (midi) => NOTE_NAMES[midi % 12] + (Math.floor(midi / 12) - 1);

/**
 * The FFT bin (with a fraction) for each pixel row, from the top row to the bottom row.
 * @returns {Float32Array}
 */
export function rowBins(sampleRate, fftSize = SPEC_FFT, rows = (SPEC_HIGH - SPEC_LOW + 1) * ROW) {
  const bins = new Float32Array(rows);
  const keys = SPEC_HIGH - SPEC_LOW + 1;
  for (let y = 0; y < rows; y++) {
    // The middle of row y, as a key number with a fraction. Row 0 is the top of the highest key.
    const midi = SPEC_HIGH + 0.5 - ((y + 0.5) / rows) * keys;
    bins[y] = (freqOf(midi) * fftSize) / sampleRate;
  }
  return bins;
}

/** The colour of a level in decibels: black, purple, orange, white. Returns [r, g, b]. */
export function levelColour(db) {
  const t = Math.max(0, Math.min(1, (db - DB_MIN) / (DB_MAX - DB_MIN)));
  const stops = [[8, 6, 20], [90, 24, 130], [224, 84, 60], [252, 196, 70], [255, 255, 255]];
  const pos = t * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(pos));
  const f = pos - i;
  return stops[i].map((c, k) => Math.round(c + (stops[i + 1][k] - c) * f));
}

/**
 * The loudest pitches of one frame, as piano keys. Overtones are included:
 * one piano note also sounds at 2, 3 and 4 times its frequency.
 * @param {Float32Array} db the level of each FFT bin in decibels
 * @param {{max?: number, range?: number, floor?: number}} [options]
 *   max: the largest number of keys. range: keys this many decibels below the loudest key are ignored.
 *   floor: levels below this are ignored.
 * @returns {{midi: number, db: number}[]} from the lowest key to the highest key
 */
export function peakNotes(db, sampleRate, fftSize = SPEC_FFT, { max = 6, range = 30, floor = -70 } = {}) {
  const hz = sampleRate / fftSize;
  const first = Math.max(1, Math.floor(freqOf(SPEC_LOW - 0.5) / hz));
  const last = Math.min(db.length - 2, Math.ceil(freqOf(SPEC_HIGH + 0.5) / hz));
  const best = new Map();
  for (let i = first; i <= last; i++) {
    if (db[i] < floor || db[i] <= db[i - 1] || db[i] < db[i + 1]) continue; // not a peak
    const midi = Math.round(midiOf(i * hz));
    if (midi < SPEC_LOW || midi > SPEC_HIGH) continue;
    if (!best.has(midi) || db[i] > best.get(midi)) best.set(midi, db[i]);
  }
  const all = [...best].map(([midi, level]) => ({ midi, db: level })).sort((a, b) => b.db - a.db);
  if (!all.length) return [];
  return all
    .filter((p) => p.db >= all[0].db - range)
    .slice(0, max)
    .sort((a, b) => a.midi - b.midi);
}

/**
 * Draw the spectrogram on `canvas`, with the key scale on `keysCanvas`.
 * @returns {{column: Function, clear: Function}}
 */
export function createSpectrogram(canvas, keysCanvas) {
  const rows = (SPEC_HIGH - SPEC_LOW + 1) * ROW;
  canvas.height = rows;
  keysCanvas.height = rows;
  const ctx = canvas.getContext('2d');
  const strip = ctx.createImageData(COLUMN, rows);
  let bins = null;
  let binsFor = 0;

  const rowOf = (midi) => (SPEC_HIGH - midi) * ROW; // the top row of a key

  function drawKeys() {
    const k = keysCanvas.getContext('2d');
    const w = keysCanvas.width;
    k.font = '10px system-ui, sans-serif';
    k.textBaseline = 'middle';
    for (let midi = SPEC_LOW; midi <= SPEC_HIGH; midi++) {
      const black = [1, 3, 6, 8, 10].includes(midi % 12);
      k.fillStyle = black ? '#22262b' : '#f4f4f0';
      k.fillRect(0, rowOf(midi), w, ROW);
      if (midi % 12 === 0) {
        k.fillStyle = '#c0392b';
        k.fillRect(0, rowOf(midi), w, ROW);
        k.fillStyle = '#fff';
        k.fillText(noteName(midi), 3, rowOf(midi) + ROW / 2 + 0.5);
      }
    }
  }

  function clear() {
    ctx.fillStyle = `rgb(${levelColour(DB_MIN).join(',')})`;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  drawKeys();
  clear();

  return {
    clear,
    /**
     * Add one frame at the right edge. The picture moves to the left.
     * @param {Float32Array} db the level of each FFT bin in decibels (getFloatFrequencyData)
     * @param {number|null} detected the key that the app detects now, shown as a blue mark
     */
    column(db, sampleRate, detected = null) {
      if (binsFor !== sampleRate) {
        bins = rowBins(sampleRate, db.length * 2, rows);
        binsFor = sampleRate;
      }
      ctx.drawImage(canvas, -COLUMN, 0);
      const px = strip.data;
      for (let y = 0; y < rows; y++) {
        // The level between two bins, on a straight line.
        const b = bins[y];
        const i = Math.floor(b);
        const level = i + 1 < db.length ? db[i] + (db[i + 1] - db[i]) * (b - i) : DB_MIN;
        const [r, g, bl] = levelColour(level);
        for (let x = 0; x < COLUMN; x++) {
          const o = (y * COLUMN + x) * 4;
          px[o] = r;
          px[o + 1] = g;
          px[o + 2] = bl;
          px[o + 3] = 255;
        }
      }
      ctx.putImageData(strip, canvas.width - COLUMN, 0);
      if (detected != null && detected >= SPEC_LOW && detected <= SPEC_HIGH) {
        ctx.fillStyle = '#35d0ff';
        ctx.fillRect(canvas.width - COLUMN, rowOf(detected) + 1, COLUMN, ROW - 2);
      }
    },
  };
}
