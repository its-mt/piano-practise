// Spinner game: the screens. The list of spinners, the wheel, and the editor.

import {
  SPINNERS_KEY,
  MIN_SECTIONS,
  MAX_SECTIONS,
  MAX_LABEL,
  MAX_NAME,
  PALETTE,
  newSpinner,
  cleanSpinner,
  loadSpinners,
  sectionAt,
  rotationFor,
  sectionPath,
  textColor,
} from './spinner.js';
import { confetti } from './confetti.js';

const $ = (id) => document.getElementById(id);
const SVG = 'http://www.w3.org/2000/svg';
const RADIUS = 100;
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

let show = () => {};
let spinners = loadSpinners(localStorage.getItem(SPINNERS_KEY));
let current = null; // the spinner on the wheel screen
let draft = null; // the spinner in the editor
let draftIsNew = false;
let rotation = 0;
let spinning = false;

const persist = () => localStorage.setItem(SPINNERS_KEY, JSON.stringify(spinners));

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function svgEl(tag, attrs = {}) {
  const node = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
}

/** Draw the wheel of `spinner` into the SVG element `svg`. */
function drawWheel(svg, spinner) {
  const n = spinner.sections.length;
  const size = 360 / n;
  svg.replaceChildren();
  spinner.sections.forEach((s, i) => {
    svg.append(svgEl('path', { d: sectionPath(i, n, RADIUS), fill: s.color, stroke: '#ffffff', 'stroke-width': 1.5 }));
    // The label goes along the middle line of the section, from the centre to the edge.
    const text = svgEl('text', {
      x: RADIUS * 0.92,
      y: 0,
      'text-anchor': 'end',
      'dominant-baseline': 'central',
      fill: textColor(s.color),
      'font-size': Math.max(7, Math.min(13, size / 3.2, 150 / Math.max(6, s.label.length))),
      'font-weight': 700,
      transform: `rotate(${(i + 0.5) * size - 90})`,
    });
    text.textContent = s.label;
    svg.append(text);
  });
  svg.append(svgEl('circle', { r: 9, fill: '#ffffff', stroke: '#00000022' }));
}

// ---------- List ----------

export function renderSpinnerList() {
  const grid = $('spinnerGrid');
  grid.replaceChildren(
    ...spinners.map((s) => {
      const svg = svgEl('svg', { viewBox: '-104 -104 208 208', class: 'miniwheel', 'aria-hidden': 'true' });
      drawWheel(svg, { ...s, sections: s.sections.map((x) => ({ ...x, label: '' })) });
      const tile = el('button', { className: 'spinnertile' }, svg, el('strong', { textContent: s.name }),
        el('span', { textContent: `${s.sections.length} sections` }));
      tile.addEventListener('click', () => openSpinner(s));
      return el('li', {}, tile);
    }),
  );
  $('spinnerEmpty').hidden = spinners.length > 0;
}

// ---------- Wheel ----------

function openSpinner(spinner) {
  current = spinner;
  rotation = 0;
  spinning = false;
  $('spinnerName').textContent = spinner.name;
  const wheel = $('wheel');
  drawWheel(wheel, spinner);
  wheel.style.transition = 'none';
  wheel.style.rotate = '0deg';
  $('spinResult').textContent = ' ';
  $('spinResult').style.background = '';
  $('spinResult').style.color = '';
  $('spinBtn').disabled = false;
  show('spinner');
}

function spin() {
  if (spinning || !current) return;
  const n = current.sections.length;
  const index = Math.floor(Math.random() * n);
  const seconds = reducedMotion() ? 0.4 : 4;
  rotation = rotationFor(index, n, rotation, reducedMotion() ? 1 : 5, Math.random());
  spinning = true;
  $('spinBtn').disabled = true;
  $('spinResult').textContent = ' ';
  $('spinResult').style.background = '';
  $('spinResult').style.color = '';
  const wheel = $('wheel');
  wheel.style.transition = `rotate ${seconds}s cubic-bezier(0.12, 0.6, 0.1, 1)`;
  wheel.style.rotate = rotation + 'deg';
  const spun = current;
  setTimeout(() => {
    if (current !== spun) return; // the user left this spinner
    spinning = false;
    $('spinBtn').disabled = false;
    const section = spun.sections[sectionAt(rotation, n)];
    const result = $('spinResult');
    result.textContent = section.label || '(no name)';
    result.style.background = section.color;
    result.style.color = textColor(section.color);
    confetti($('confetti'), { count: 70, power: 12 });
  }, seconds * 1000 + 80);
}

/** The app calls this when the user leaves the wheel screen. */
export function leaveSpinner() {
  current = null;
  spinning = false;
}

// ---------- Editor ----------

function openEditor(spinner, isNew) {
  draft = structuredClone(spinner);
  draftIsNew = isNew;
  $('editTitle').textContent = isNew ? 'New spinner' : 'Edit spinner';
  $('editName').value = draft.name;
  $('deleteSpinner').hidden = isNew;
  $('editBack').dataset.to = isNew ? 'spinners' : 'spinner';
  renderEditor();
  show('spinneredit');
}

function renderEditor() {
  const rows = draft.sections.map((s, i) => {
    const label = el('input', { type: 'text', value: s.label, maxLength: MAX_LABEL, placeholder: `Section ${i + 1}` });
    label.setAttribute('aria-label', `Name of section ${i + 1}`);
    label.addEventListener('input', () => {
      s.label = label.value;
      drawWheel($('editWheel'), draft);
    });
    const color = el('input', { type: 'color', value: s.color });
    color.setAttribute('aria-label', `Colour of section ${i + 1}`);
    color.addEventListener('input', () => {
      s.color = color.value;
      drawWheel($('editWheel'), draft);
    });
    const remove = el('button', { className: 'pill', textContent: '✕', disabled: draft.sections.length <= MIN_SECTIONS });
    remove.setAttribute('aria-label', `Remove section ${i + 1}`);
    remove.addEventListener('click', () => {
      draft.sections.splice(i, 1);
      renderEditor();
    });
    return el('li', { className: 'row sectionrow' }, color, label, remove);
  });
  $('sectionList').replaceChildren(...rows);
  $('addSection').disabled = draft.sections.length >= MAX_SECTIONS;
  $('sectionCount').textContent = `${draft.sections.length} of ${MAX_SECTIONS} sections`;
  drawWheel($('editWheel'), draft);
}

function saveDraft() {
  draft.name = $('editName').value;
  const clean = cleanSpinner(draft);
  if (!clean) return;
  const at = spinners.findIndex((s) => s.id === clean.id);
  if (at >= 0) spinners[at] = clean;
  else spinners.push(clean);
  persist();
  openSpinner(clean);
}

function deleteDraft() {
  if (!confirm(`Delete the spinner "${draft.name}"? You cannot undo this.`)) return;
  spinners = spinners.filter((s) => s.id !== draft.id);
  persist();
  show('spinners');
}

/** Connect the spinner screens. `showScreen` is the screen function of the app. */
export function initSpinners(showScreen) {
  show = showScreen;
  $('editName').maxLength = MAX_NAME;
  $('newSpinner').addEventListener('click', () => openEditor(newSpinner(), true));
  $('spinBtn').addEventListener('click', spin);
  $('wheel').addEventListener('click', spin);
  $('editSpinner').addEventListener('click', () => current && openEditor(current, false));
  $('addSection').addEventListener('click', () => {
    if (draft.sections.length >= MAX_SECTIONS) return;
    // Use the first palette colour that the spinner does not have.
    const used = new Set(draft.sections.map((s) => s.color));
    const color = PALETTE.find((c) => !used.has(c)) ?? PALETTE[draft.sections.length % PALETTE.length];
    draft.sections.push({ label: '', color });
    renderEditor();
    $('sectionList').lastElementChild.querySelector('input[type="text"]').focus();
  });
  $('saveSpinner').addEventListener('click', saveDraft);
  $('deleteSpinner').addEventListener('click', deleteDraft);
  // The "back" button of the editor goes to the wheel. The wheel shows the saved spinner.
  $('editBack').addEventListener('click', () => {
    const saved = spinners.find((s) => s.id === draft?.id);
    if (!draftIsNew && saved) openSpinner(saved);
  });
}
