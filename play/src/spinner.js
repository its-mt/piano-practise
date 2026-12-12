// Spinner game: the data and the geometry, with no DOM.
//
// A spinner is { id, name, sections: [{ label, color }] }.
// The sections have equal size. Section 0 starts at the top of the wheel and
// the sections go clockwise. The pointer is at the top.

export const SPINNERS_KEY = 'piano-sight-reader.spinners';
export const MIN_SECTIONS = 2;
export const MAX_SECTIONS = 16;
export const MAX_LABEL = 24;
export const MAX_NAME = 30;
export const PALETTE = ['#e5484d', '#f59e0b', '#f5d90a', '#46a758', '#12a594', '#3e63dd', '#8e4ec6', '#e93d82'];

const isColor = (c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);

export const newId = (rnd = Math.random) => 's' + Date.now().toString(36) + Math.floor(rnd() * 1e6).toString(36);

export function newSpinner(rnd = Math.random) {
  return {
    id: newId(rnd),
    name: 'My spinner',
    sections: ['One', 'Two', 'Three', 'Four'].map((label, i) => ({ label, color: PALETTE[i * 2] })),
  };
}

/** Make one spinner valid, or return null if it cannot be used. */
export function cleanSpinner(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.sections)) return null;
  const sections = raw.sections
    .filter((s) => s && typeof s === 'object')
    .slice(0, MAX_SECTIONS)
    .map((s, i) => ({
      label: String(s.label ?? '').trim().slice(0, MAX_LABEL),
      color: isColor(s.color) ? s.color.toLowerCase() : PALETTE[i % PALETTE.length],
    }));
  if (sections.length < MIN_SECTIONS) return null;
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : newId(),
    name: String(raw.name ?? '').trim().slice(0, MAX_NAME) || 'Spinner',
    sections,
  };
}

/** Read the saved spinners. Data that is not valid is ignored. */
export function loadSpinners(json) {
  let data;
  try {
    data = JSON.parse(json);
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  const seen = new Set();
  return data.map(cleanSpinner).filter((s) => s && !seen.has(s.id) && seen.add(s.id));
}

/** The index of the section below the pointer, for a wheel rotation in degrees (clockwise). */
export function sectionAt(rotation, count) {
  const angle = (((-rotation % 360) + 360) % 360) % 360;
  return Math.min(count - 1, Math.floor(angle / (360 / count)));
}

/**
 * The rotation that stops the wheel on section `index`.
 * It is larger than `from` by `turns` full turns or more.
 * `within` (0 to 1) is the position in the section. The edges are not used.
 */
export function rotationFor(index, count, from = 0, turns = 5, within = 0.5) {
  const size = 360 / count;
  const angle = (index + 0.15 + 0.7 * within) * size; // angle of the stop point on the wheel
  const base = from + turns * 360;
  const rest = (((-angle - base) % 360) + 360) % 360;
  return base + rest;
}

/** SVG path of one section of a wheel with its centre at (0, 0). Angles in degrees from the top, clockwise. */
export function sectionPath(index, count, radius) {
  const point = (deg) => {
    const rad = ((deg - 90) * Math.PI) / 180;
    return `${(radius * Math.cos(rad)).toFixed(2)} ${(radius * Math.sin(rad)).toFixed(2)}`;
  };
  const size = 360 / count;
  const large = size > 180 ? 1 : 0;
  return `M0 0L${point(index * size)}A${radius} ${radius} 0 ${large} 1 ${point((index + 1) * size)}Z`;
}

/** Black or white, the one that is easier to read on the colour `hex`. */
export function textColor(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return r * 0.299 + g * 0.587 + b * 0.114 > 150 ? '#111111' : '#ffffff';
}
