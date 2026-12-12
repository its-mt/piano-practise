// Draws a full melody on one long treble staff. The play screen scrolls it.

const STEP = 6; // vertical distance of one diatonic step
const BOTTOM_Y = 116; // y of the bottom line (E4)
const BOTTOM_DI = 30; // diatonic index of E4
const TOP_Y = BOTTOM_Y - 8 * STEP;
const START_X = 84; // x of the first note
const STEM = 40;
export const SONG_HEIGHT = 190; // height of the viewBox

function line(x1, y1, x2, y2) {
  return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
}

function noteGroup(i, x, note) {
  const y = BOTTOM_Y - (note.di - BOTTOM_DI) * STEP;
  let out = `<g class="snote" data-i="${i}" transform="translate(${x} ${y})">`;
  // Ledger lines, relative to the note.
  for (let p = BOTTOM_DI - 2; p >= note.di; p -= 2) {
    const ly = (note.di - p) * STEP;
    out += line(-13, ly, 13, ly);
  }
  for (let p = BOTTOM_DI + 10; p <= note.di; p += 2) {
    const ly = (note.di - p) * STEP;
    out += line(-13, ly, 13, ly);
  }
  if (note.alter) {
    out += `<text x="-28" y="${note.alter === 1 ? 7 : 5}" font-size="24">${note.alter === 1 ? '♯' : '♭'}</text>`;
  }
  if (note.beats >= 4) {
    out += `<ellipse rx="9.5" ry="6.2"/><ellipse class="hole" rx="4.2" ry="5.2" transform="rotate(-28)"/>`;
  } else {
    const up = note.di < BOTTOM_DI + 4;
    out += `<ellipse rx="7.8" ry="5.4" transform="rotate(-22)"/>`;
    if (note.beats >= 2) out += `<ellipse class="hole" rx="6.4" ry="2.6" transform="rotate(-22)"/>`;
    out += up ? line(7, -1.5, 7, -STEM) : line(-7, 1.5, -7, STEM);
    if (note.beats === 3) {
      const onLine = (note.di - BOTTOM_DI) % 2 === 0;
      out += `<circle cx="15" cy="${onLine ? -STEP / 2 - 1 : 0}" r="2.2"/>`;
    }
  }
  return out + '</g>';
}

/**
 * Draw the song. Sets the viewBox of the SVG to the full width of the melody.
 * @returns {{xs: number[], width: number}} the x position of each note, and the total width
 */
export function renderSong(svg, song) {
  let x = START_X;
  let body = '';
  const xs = [];
  for (const item of song.items) {
    if (item.bar) {
      body += line(x - 8, TOP_Y, x - 8, BOTTOM_Y);
      x += 12;
      continue;
    }
    body += noteGroup(xs.length, x, item);
    xs.push(x);
    x += 26 + 11 * item.beats;
  }
  const width = x + 10;

  let out = '';
  for (let i = 0; i < 5; i++) out += line(6, BOTTOM_Y - i * 2 * STEP, width - 6, BOTTOM_Y - i * 2 * STEP);
  out += line(6, TOP_Y, 6, BOTTOM_Y);
  // Final bar line: a thin line and a thick line.
  out += line(width - 13, TOP_Y, width - 13, BOTTOM_Y);
  out += `<rect class="ink" x="${width - 10}" y="${TOP_Y}" width="4" height="${BOTTOM_Y - TOP_Y}"/>`;
  out += `<text class="clef" x="12" y="${BOTTOM_Y + 10}" font-size="84">𝄞</text>`;
  out += `<text class="timesig" x="56" y="${TOP_Y + 23}">${song.beatsPerBar}</text>`;
  out += `<text class="timesig" x="56" y="${BOTTOM_Y - 1}">4</text>`;
  svg.setAttribute('viewBox', `0 0 ${width} ${SONG_HEIGHT}`);
  svg.innerHTML = out + body;
  return { xs, width };
}
