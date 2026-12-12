// Note helpers.
// "di" is the diatonic index: octave * 7 + letter index (C = 0 ... B = 6).
// Example: C4 (middle C) = 28, E4 = 30.

export const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const SEMIS = [0, 2, 4, 5, 7, 9, 11];
const SHARP_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];

export function freqToMidi(freq) {
  return Math.round(69 + 12 * Math.log2(freq / 440));
}

export function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function midiName(midi) {
  return SHARP_NAMES[((midi % 12) + 12) % 12] + (Math.floor(midi / 12) - 1);
}

export function makeNote(di, alter = 0) {
  const octave = Math.floor(di / 7);
  const letter = di - octave * 7;
  const accidental = alter === 1 ? '♯' : alter === -1 ? '♭' : '';
  return {
    di,
    alter,
    midi: 12 * (octave + 1) + SEMIS[letter] + alter,
    name: LETTERS[letter] + accidental + octave,
  };
}

/**
 * Pick a random target for a level (see levels.js for the level fields).
 * The result is not the same pitch as `prev`, unless the level has fewer
 * than 4 notes. Without this exception a level with 2 notes alternates.
 * `beats` is the length of each note. A value less than 1 is a rhythm pattern.
 * @returns {{clef: 'treble'|'bass', note: ReturnType<typeof makeNote>, beats: number}}
 */
export function pickTarget(level, prev = null, rnd = Math.random) {
  const clefs = Object.keys(level.ranges);
  const poolSize = clefs.reduce((n, c) => n + level.ranges[c][1] - level.ranges[c][0] + 1, 0);
  const lengths = level.lengths ?? [4];
  for (;;) {
    const clef = clefs[Math.floor(rnd() * clefs.length)];
    const [low, high] = level.ranges[clef];
    const di = low + Math.floor(rnd() * (high - low + 1));
    const letter = ((di % 7) + 7) % 7;
    let alter = 0;
    if (level.accidentals && rnd() < 0.4) {
      alter = rnd() < 0.5 ? 1 : -1;
      // Do not use E♯, B♯, C♭ or F♭.
      if (alter === 1 && (letter === 2 || letter === 6)) alter = 0;
      if (alter === -1 && (letter === 0 || letter === 3)) alter = 0;
    }
    const note = makeNote(di, alter);
    if (poolSize >= 4 && prev && prev.note.midi === note.midi) continue;
    const beats = lengths[Math.floor(rnd() * lengths.length)];
    return { clef, note, beats };
  }
}

export function isMatch(playedMidi, targetMidi, anyOctave) {
  if (anyOctave) return (playedMidi - targetMidi) % 12 === 0;
  return playedMidi === targetMidi;
}

// Permitted error of the hold time, in beats.
export function holdTolerance(targetBeats) {
  return Math.max(0.25, targetBeats * 0.2);
}

// A rhythm pattern is a target with `beats` less than 1. The player plays
// 1 / beats notes, and the time between two notes is `beats`.
// Permitted error of that time, as a ratio.
export const PATTERN_TOLERANCE = 0.35;

/** @returns {'fast'|'ok'|'slow'} */
export function judgeInterval(intervalBeats, targetBeats) {
  if (intervalBeats < targetBeats * (1 - PATTERN_TOLERANCE)) return 'fast';
  if (intervalBeats > targetBeats * (1 + PATTERN_TOLERANCE)) return 'slow';
  return 'ok';
}

/** @returns {'short'|'ok'|'long'} */
export function judgeHold(heldBeats, targetBeats) {
  const tol = holdTolerance(targetBeats);
  if (heldBeats < targetBeats - tol) return 'short';
  if (heldBeats > targetBeats + tol) return 'long';
  return 'ok';
}
