// Draws the front of a flashcard: one staff with one clef and the note to play.
// The drawing fits a portrait card (viewBox 0 0 150 210).
//
// The note is a whole note (4 beats), a dotted half note (3), a half note (2)
// or a quarter note (1). A rhythm pattern is two eighth notes (0.5 beats each)
// or four sixteenth notes (0.25 beats each) with beams.

export const CARD_VIEWBOX = '0 0 150 210';

const STEP = 6; // vertical distance of one diatonic step; a line gap is 2 steps
const X0 = 14;
const X1 = 136;
const NOTE_X = 94;
const BOTTOM_Y = 129; // y of the bottom line of the staff
const HEAD_GAP = 20; // horizontal distance between the notes of a pattern
const STEM = 40; // stem length

// bottomDi is the diatonic index of the bottom line: E4 (treble), G2 (bass).
// The glyph positions were adjusted by eye for the system music font.
const CLEFS = {
  treble: { bottomDi: 30, glyph: '𝄞', dy: 10, size: 84 },
  bass: { bottomDi: 18, glyph: '𝄢', dy: -4, size: 56 },
};

function line(x1, y1, x2, y2) {
  return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
}

/**
 * @param {SVGElement} svg
 * @param {{clef: 'treble'|'bass', note: {di: number, alter: number}, beats?: number}} target
 * @param {'idle'|'holding'|'correct'|'wrong'} state
 */
export function renderCard(svg, target, state = 'idle') {
  const { clef, note } = target;
  const c = CLEFS[clef];
  const yFor = (di) => BOTTOM_Y - (di - c.bottomDi) * STEP;
  const top = BOTTOM_Y - 8 * STEP;

  let out = '';
  for (let i = 0; i < 5; i++) out += line(X0, BOTTOM_Y - i * 2 * STEP, X1, BOTTOM_Y - i * 2 * STEP);
  out += line(X0, top, X0, BOTTOM_Y);
  out += line(X1, top, X1, BOTTOM_Y);
  out += `<text class="clef" x="${X0 + 6}" y="${BOTTOM_Y + c.dy}" font-size="${c.size}">${c.glyph}</text>`;

  const y = yFor(note.di);
  const beats = target.beats ?? 4;
  // A rhythm pattern (beats < 1) has 1 / beats notes with beams.
  const count = beats < 1 ? Math.round(1 / beats) : 1;
  const xs = Array.from({ length: count }, (_, i) => (i - (count - 1) / 2) * HEAD_GAP);

  // Ledger lines.
  for (const dx of xs) {
    const x = NOTE_X + dx;
    for (let p = c.bottomDi - 2; p >= note.di; p -= 2) out += line(x - 13, yFor(p), x + 13, yFor(p));
    for (let p = c.bottomDi + 10; p <= note.di; p += 2) out += line(x - 13, yFor(p), x + 13, yFor(p));
  }

  out += `<g class="note ${state}" transform="translate(${NOTE_X} ${y})">`;
  if (note.alter) {
    const glyph = note.alter === 1 ? '♯' : '♭';
    const dy = note.alter === 1 ? 7 : 5;
    out += `<text class="accidental" x="${xs[0] - 28}" y="${dy}" font-size="24">${glyph}</text>`;
  }
  if (beats >= 4) {
    // Whole note: hollow head, no stem.
    out += `<ellipse rx="9.5" ry="6.2"/>`;
    out += `<ellipse class="hole" rx="4.2" ry="5.2" transform="rotate(-28)"/>`;
  } else {
    // The stems point up for notes below the middle line of the staff.
    const up = note.di < c.bottomDi + 4;
    const stemX = up ? 7 : -7;
    const tip = up ? -STEM : STEM;
    for (const dx of xs) {
      // Half notes: hollow head. Shorter notes: solid head.
      out += `<ellipse cx="${dx}" rx="7.8" ry="5.4" transform="rotate(-22 ${dx} 0)"/>`;
      if (beats >= 2) {
        out += `<ellipse class="hole" cx="${dx}" rx="6.4" ry="2.6" transform="rotate(-22 ${dx} 0)"/>`;
      }
      out += line(dx + stemX, up ? -1.5 : 1.5, dx + stemX, tip);
    }
    if (beats === 3) {
      // Dotted half note. The dot moves into the space above if the note is on a line.
      const onLine = (note.di - c.bottomDi) % 2 === 0;
      out += `<circle cx="15" cy="${onLine ? -STEP / 2 - 1 : 0}" r="2.2"/>`;
    }
    // Beams: one for eighth notes, two for sixteenth notes.
    const beams = beats === 0.5 ? 1 : beats === 0.25 ? 2 : 0;
    for (let i = 0; i < beams; i++) {
      const beamTop = up ? tip + i * 8 : tip - 5 - i * 8;
      const x0 = xs[0] + stemX - 0.75;
      const w = xs[count - 1] - xs[0] + 1.5;
      out += `<rect x="${x0}" y="${beamTop}" width="${w}" height="5"/>`;
    }
  }
  out += `</g>`;
  svg.innerHTML = out;
}
