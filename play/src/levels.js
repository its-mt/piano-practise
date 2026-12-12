// Level definitions for the two modes.
//
// ranges: inclusive [low, high] diatonic index for each clef in the level.
//         Diatonic index = octave * 7 + letter index (C4 = 28).
// accidentals: true to include sharps and flats.
// lengths: note lengths in beats (4 whole, 3 dotted half, 2 half, 1 quarter).
//          0.5 is a pattern of two eighth notes in one beat.
//          0.25 is a pattern of four sixteenth notes in one beat.
// bpm: tempo in beats per minute (Timing mode only).
// pitch: true if a Timing level also scores the pitch.
// intro: optional text before the description of a Timing level.

// The player completes a level with this number of points.
// A correct answer gives 1 point. An incorrect answer removes 1 point.
export const GOAL = 10;

export const KEY_LEVELS = [
  { desc: 'C and D, treble clef', ranges: { treble: [28, 29] } },
  { desc: 'C, D and E, treble clef', ranges: { treble: [28, 30] } },
  { desc: 'C to G, treble clef', ranges: { treble: [28, 32] } },
  { desc: 'C to high C, treble clef', ranges: { treble: [28, 35] } },
  { desc: 'A, B and middle C, bass clef', ranges: { bass: [26, 28] } },
  { desc: 'F to middle C, bass clef', ranges: { bass: [24, 28] } },
  { desc: 'Low C to middle C, bass clef', ranges: { bass: [21, 28] } },
  { desc: 'Two octaves, both clefs', ranges: { treble: [28, 35], bass: [21, 28] } },
  { desc: 'Full staff, both clefs', ranges: { treble: [28, 40], bass: [16, 28] } },
  { desc: 'Ledger lines, both clefs', ranges: { treble: [26, 42], bass: [14, 30] } },
  {
    desc: 'Sharps and flats, full staff',
    ranges: { treble: [28, 40], bass: [16, 28] },
    accidentals: true,
  },
  {
    desc: 'Sharps and flats, ledger lines',
    ranges: { treble: [26, 42], bass: [14, 30] },
    accidentals: true,
  },
];

// Level numbers (1-based) that achievements refer to.
export const FIRST_BASS_LEVEL = 5;
export const FIRST_BOTH_CLEFS_LEVEL = 8;
export const FIRST_ACCIDENTALS_LEVEL = 11;

const EASY = { treble: [28, 32] }; // C4 to G4

// The app makes the description of a Timing level from `lengths` and `bpm`,
// with the length names that the user selected (see names.js).
// The microphone cannot follow sixteenth notes faster than 60 beats per minute.
// Thus 0.25 is only in levels with 60 beats per minute.
const LONG = [4, 3, 2, 1];
export const TIMING_LEVELS = [
  { lengths: [4, 2], bpm: 60, ranges: EASY },
  { lengths: [2, 1], bpm: 60, ranges: EASY },
  { lengths: [4, 2, 1], bpm: 60, ranges: EASY },
  { lengths: [1, 0.5], bpm: 60, ranges: EASY },
  { lengths: [2, 1, 0.5], bpm: 60, ranges: EASY },
  { lengths: LONG, bpm: 60, ranges: EASY },
  { lengths: [1, 0.5, 0.25], bpm: 60, ranges: EASY },
  { lengths: [...LONG, 0.5, 0.25], bpm: 60, ranges: EASY },
  { lengths: [...LONG, 0.5], bpm: 80, ranges: EASY },
  { lengths: [...LONG, 0.5], bpm: 100, ranges: EASY },
  { intro: 'Key and length, C to G', lengths: [...LONG, 0.5, 0.25], bpm: 60, ranges: EASY, pitch: true },
  {
    intro: 'Key and length, both clefs',
    lengths: [...LONG, 0.5],
    bpm: 80,
    ranges: { treble: [28, 35], bass: [21, 28] },
    pitch: true,
  },
];

export const LEVELS = { key: KEY_LEVELS, timing: TIMING_LEVELS };
