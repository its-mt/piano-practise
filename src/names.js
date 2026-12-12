// Names of the note lengths in each name system.
// The key of `lengths` is the note length in beats.
// 0.5 is a pattern of two eighth notes. 0.25 is a pattern of four sixteenth notes.
//
// "Blue Jello" is the rhythm vocabulary that many Suzuki teachers use.
// It comes from "Music Mind Games" by Michiko Yurko. "Blue" (quarter note)
// and "Jello" (two eighth notes) and "Huckleberry" (four sixteenth notes)
// are well documented. "Too", "Three" and "Four" are less well documented:
// change them here if your teacher uses different words.
export const NAME_SYSTEMS = {
  suzuki: {
    label: 'Blue Jello (Suzuki)',
    lengths: { 4: 'Four', 3: 'Three', 2: 'Too', 1: 'Blue', 0.5: 'Jello', 0.25: 'Huckleberry' },
  },
  uk: {
    label: 'UK and Europe',
    lengths: {
      4: 'semibreve',
      3: 'dotted minim',
      2: 'minim',
      1: 'crotchet',
      0.5: 'two quavers',
      0.25: 'four semiquavers',
    },
  },
  us: {
    label: 'US',
    lengths: {
      4: 'whole note',
      3: 'dotted half note',
      2: 'half note',
      1: 'quarter note',
      0.5: 'two eighth notes',
      0.25: 'four sixteenth notes',
    },
  },
};

export const DEFAULT_SYSTEM = 'suzuki';

export function lengthName(beats, system) {
  return (NAME_SYSTEMS[system] ?? NAME_SYSTEMS[DEFAULT_SYSTEM]).lengths[beats];
}

function list(words) {
  if (words.length < 2) return words.join('');
  return words.slice(0, -1).join(', ') + ' and ' + words[words.length - 1];
}

/** Description of a level, with the length names of the given name system. */
export function levelDesc(level, system) {
  if (!level.lengths) return level.desc;
  const names = list(level.lengths.map((b) => lengthName(b, system)));
  const text = `${level.intro ? level.intro + ': ' : ''}${names}, ${level.bpm} beats per minute`;
  return text[0].toUpperCase() + text.slice(1);
}
