// Songs for the Songs mode.
//
// Copyright: each melody here is a traditional tune in the public domain.
// The notes were written from the traditional melody, for the right hand only.
// They are not a copy of a published edition. Do not add an arrangement,
// fingering or composition that is in copyright.
//
// Melody format: tokens with spaces between them.
//   C      a quarter note on C4 (the default octave is 4, the default length is 1 beat)
//   A3     the octave after the letter
//   F#  Bb a sharp or flat after the letter
//   G/2    the length in beats after a slash (4 whole, 3 dotted half, 2 half, 1 quarter)
//   |      a bar line

import { makeNote, LETTERS } from './notes.js';

const RAW = [
  {
    id: 'mary',
    title: 'Mary Had a Little Lamb',
    beatsPerBar: 4,
    melody: 'E D C D | E E E/2 | D D D/2 | E G G/2 | E D C D | E E E E | D D E D | C/4',
  },
  {
    id: 'twinkle',
    title: 'Twinkle, Twinkle, Little Star',
    beatsPerBar: 4,
    melody:
      'C C G G | A A G/2 | F F E E | D D C/2 | G G F F | E E D/2 | G G F F | E E D/2 | ' +
      'C C G G | A A G/2 | F F E E | D D C/2',
  },
  {
    id: 'lightly-row',
    title: 'Lightly Row',
    beatsPerBar: 4,
    melody:
      'G E E/2 | F D D/2 | C D E F | G G G/2 | G E E/2 | F D D/2 | C E G G | E E E/2 | ' +
      'D D D D | D E F/2 | E E E E | E F G/2 | G E E/2 | F D D/2 | C E G G | C/4',
  },
  {
    id: 'cuckoo',
    title: 'Cuckoo',
    beatsPerBar: 3,
    melody:
      'G E/2 | G E/2 | D C D | C/3 | D D E | F/2 D | E E F | G/2 E | G E/2 | G E/2 | F E D | C/3',
  },
  {
    id: 'london-bridge',
    title: 'London Bridge',
    beatsPerBar: 4,
    melody: 'G A G F | E F G/2 | D E F/2 | E F G/2 | G A G F | E F G/2 | D/2 G/2 | E C/3',
  },
  {
    id: 'aunt-rhody',
    title: 'Go Tell Aunt Rhody',
    beatsPerBar: 4,
    melody: 'E/2 E D | C/2 C/2 | D/2 D F | E D C/2 | G/2 G F | E/2 E/2 | D C D E | C/4',
  },
  {
    id: 'au-clair',
    title: 'Au Clair de la Lune',
    beatsPerBar: 4,
    melody:
      'C C C D | E/2 D/2 | C E D D | C/4 | C C C D | E/2 D/2 | C E D D | C/4 | ' +
      'D D D D | A3/2 A3/2 | D C B3 A3 | G3/4 | C C C D | E/2 D/2 | C E D D | C/4',
  },
];

/**
 * Parse a melody string.
 * @returns {Array<{bar: true} | ReturnType<typeof makeNote> & {beats: number}>}
 */
export function parseMelody(melody) {
  return melody
    .trim()
    .split(/\s+/)
    .map((token) => {
      if (token === '|') return { bar: true };
      const m = /^([A-G])([#b]?)(\d?)(?:\/([\d.]+))?$/.exec(token);
      if (!m) throw new Error(`Bad melody token: ${token}`);
      const octave = m[3] ? Number(m[3]) : 4;
      const alter = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0;
      const note = makeNote(octave * 7 + LETTERS.indexOf(m[1]), alter);
      return { ...note, beats: m[4] ? Number(m[4]) : 1 };
    });
}

export const SONGS = RAW.map((s) => {
  const items = parseMelody(s.melody);
  return { ...s, credit: 'Traditional', items, notes: items.filter((i) => !i.bar) };
});

/** Stars for a completed song: 3 for no errors, 2 for errors on 10% of the notes or less. */
export function songStars(noteCount, errors) {
  if (errors === 0) return 3;
  return errors <= noteCount * 0.1 ? 2 : 1;
}
