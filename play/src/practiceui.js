// Practice: the screen. The picture of the week, the schedule and the repertoire.

import {
  DAY_NAMES,
  PARTS,
  PART_NAMES,
  PART_SHORT,
  MAX_TITLE,
  MAX_PIECES,
  practiceKey,
  loadPractice,
  addDays,
  weekStart,
  dayName,
  getWeek,
  setStartDay,
  addPiece,
  removePiece,
  toggleFocus,
  addItem,
  buildSchedule,
  weekProgress,
} from './practice.js';
import { createPixelScene } from './pixelscene.js';
import { confetti } from './confetti.js';

const $ = (id) => document.getElementById(id);
// The stories with a hero that moves forward. The picture of a week uses one of them.
const WEEK_STORIES = ['volcano', 'predator', 'meteors', 'flood', 'eggs', 'iceage', 'flying', 'swim'];
const FAR = 0.85; // the danger in the picture when no item is done

let profileId = () => 'p1';
let today = () => new Date().toLocaleDateString('en-CA');
let practice = null;
let loadedFor = null; // the profile of the data in `practice`
let scene = null;

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((c) => c != null));
  return node;
}

function load() {
  const id = profileId();
  if (loadedFor !== id) {
    practice = loadPractice(localStorage.getItem(practiceKey(id)));
    loadedFor = id;
  }
  return practice;
}
const persist = () => localStorage.setItem(practiceKey(loadedFor), JSON.stringify(practice));
const weekKey = () => weekStart(today(), practice.startDay);
const thisWeek = () => getWeek(practice, weekKey());
const title = (id) => practice.pieces.find((p) => p.id === id)?.title ?? '';
const shortDate = (day) => new Date(day + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** @param {{profileId: () => string, today?: () => string}} options */
export function initPractice(options) {
  profileId = options.profileId;
  if (options.today) today = options.today;
  $('newPieceTitle').maxLength = MAX_TITLE;
  $('startDay').replaceChildren(...DAY_NAMES.map((name, i) => el('option', { value: i, textContent: name })));
  $('startDay').addEventListener('input', (e) => {
    setStartDay(practice, Number(e.target.value), today());
    save();
  });
  $('addPieceForm').addEventListener('submit', (e) => {
    e.preventDefault();
    if (addPiece(practice, $('newPieceTitle').value)) $('newPieceTitle').value = '';
    save();
  });
  $('buildSchedule').addEventListener('click', () => {
    const week = thisWeek();
    const started = week.days.flat().some((it) => it.done);
    if (started && !confirm('Build a new schedule for this week? The ticks of this week go away.')) return;
    buildSchedule(practice, week);
    save();
  });
  $('addItemForm').addEventListener('submit', (e) => {
    e.preventDefault();
    if ($('itemPiece').value) addItem(thisWeek(), Number($('itemDay').value), $('itemPiece').value, $('itemPart').value);
    save();
  });
  $('itemPart').replaceChildren(...PARTS.map((part) => el('option', { value: part, textContent: PART_NAMES[part] })));
}

function save() {
  persist();
  renderPractice();
}

/** A short text for the card on the home screen. */
export function practiceSummary() {
  load();
  const p = weekProgress(practice.weeks[weekKey()] ?? { days: [] });
  if (!p.sessions) return practice.pieces.length ? 'No schedule this week' : 'Add your pieces';
  return `${p.sessionsDone} of ${p.sessions} sessions this week`;
}

export function renderPractice() {
  load();
  const key = weekKey();
  const week = thisWeek();
  const progress = weekProgress(week);
  const todayIndex = Math.round((new Date(today() + 'T00:00:00Z') - new Date(key + 'T00:00:00Z')) / 86400000);

  // The picture: the hero is further forward when more of the week is done.
  const part = progress.items ? progress.itemsDone / progress.items : 0;
  scene ??= createPixelScene($('practiceSceneBg'));
  const weekNo = Math.floor(new Date(key + 'T00:00:00Z') / (7 * 86400000));
  scene.reset(WEEK_STORIES[weekNo % WEEK_STORIES.length], FAR * (1 - part));
  const allDone = progress.sessions > 0 && progress.sessionsDone === progress.sessions;
  $('practiceSummary').textContent = !progress.sessions
    ? 'No schedule for this week'
    : allDone
      ? `🌟 All ${progress.sessions} sessions done!`
      : `${progress.sessionsDone} of ${progress.sessions} sessions done`;
  $('weekLabel').textContent = `Week of ${dayName(practice.startDay, 0)} ${shortDate(key)}`;

  // One dot for each day of the week.
  $('dayDots').replaceChildren(
    ...week.days.map((items, i) => {
      const done = items.length > 0 && items.every((it) => it.done);
      const cls = ['daydot', done ? 'done' : '', items.length ? 'planned' : '', i === todayIndex ? 'today' : ''].join(' ');
      return el('span', { className: cls, title: dayName(practice.startDay, i) },
        el('b', { textContent: dayName(practice.startDay, i).slice(0, 2) }),
        el('i', { textContent: done ? '✓' : items.length ? `${items.filter((it) => it.done).length}/${items.length}` : '–' }));
    }),
  );

  // Focus pieces: one button for each piece of the repertoire.
  $('focusList').replaceChildren(
    ...practice.pieces.map((p) => {
      const on = week.focus.includes(p.id);
      const btn = el('button', { className: 'focuschip' + (on ? ' on' : ''), textContent: (on ? '★ ' : '☆ ') + p.title });
      btn.setAttribute('aria-pressed', on);
      btn.addEventListener('click', () => {
        toggleFocus(week, p.id);
        save();
      });
      return btn;
    }),
  );
  $('focusEmpty').hidden = practice.pieces.length > 0;
  $('buildSchedule').disabled = !practice.pieces.length;
  $('buildSchedule').textContent = progress.items ? 'Build again' : 'Build the schedule';

  // The schedule: the seven days with their items.
  $('dayList').replaceChildren(
    ...week.days.map((items, i) => {
      const done = items.length > 0 && items.every((it) => it.done);
      const head = el('div', { className: 'dayhead' },
        el('b', { textContent: dayName(practice.startDay, i) }),
        el('small', { textContent: shortDate(addDays(key, i)) + (i === todayIndex ? ' · Today' : '') }),
        el('span', { className: 'daystate', textContent: done ? '✓ Done' : items.length ? '' : 'Rest day' }));
      const list = el('ul', { className: 'itemlist' }, ...items.map((it, n) => {
        const box = el('input', { type: 'checkbox', checked: it.done });
        box.addEventListener('input', () => {
          it.done = box.checked;
          const now = weekProgress(week);
          // A complete session gets confetti.
          if (it.done && items.every((x) => x.done)) confetti($('confetti'), { count: now.sessionsDone === now.sessions ? 180 : 60, power: 14 });
          save();
        });
        const remove = el('button', { className: 'iconbtn', textContent: '×' });
        remove.setAttribute('aria-label', `Remove ${title(it.piece)} from ${dayName(practice.startDay, i)}`);
        remove.addEventListener('click', () => {
          items.splice(n, 1);
          save();
        });
        return el('li', { className: it.done ? 'done' : '' },
          el('label', {}, box,
            el('span', { className: 'itemtitle', textContent: title(it.piece) }),
            week.focus.includes(it.piece) ? el('span', { className: 'tag focus', textContent: 'Focus' }) : null,
            el('span', { className: 'tag part-' + it.part, textContent: PART_SHORT[it.part] })),
          remove);
      }));
      return el('li', { className: 'daycard' + (i === todayIndex ? ' today' : '') + (done ? ' done' : '') }, head, list);
    }),
  );

  // The form that adds one item to a day.
  $('addItemForm').hidden = !practice.pieces.length;
  const keepDay = $('itemDay').value || String(Math.max(0, Math.min(6, todayIndex)));
  $('itemDay').replaceChildren(...week.days.map((_, i) => el('option', { value: i, textContent: dayName(practice.startDay, i) })));
  $('itemDay').value = keepDay;
  const keepPiece = $('itemPiece').value;
  $('itemPiece').replaceChildren(...practice.pieces.map((p) => el('option', { value: p.id, textContent: p.title })));
  if (practice.pieces.some((p) => p.id === keepPiece)) $('itemPiece').value = keepPiece;

  // The repertoire: each piece, with the parts that the player can play.
  $('pieceList').replaceChildren(
    ...practice.pieces.map((p) => {
      const parts = PARTS.map((part) => {
        const btn = el('button', { className: 'partbtn part-' + part + (p.can[part] ? ' on' : ''), textContent: (p.can[part] ? '✓ ' : '') + PART_SHORT[part] });
        btn.title = `${PART_NAMES[part]}: ${p.can[part] ? 'can play' : 'not yet'}`;
        btn.setAttribute('aria-pressed', p.can[part]);
        btn.addEventListener('click', () => {
          p.can[part] = !p.can[part];
          save();
        });
        return btn;
      });
      const remove = el('button', { className: 'iconbtn', textContent: '×' });
      remove.setAttribute('aria-label', `Delete ${p.title}`);
      remove.addEventListener('click', () => {
        if (!confirm(`Delete "${p.title}" from the repertoire and from the schedule?`)) return;
        removePiece(practice, p.id);
        save();
      });
      return el('li', { className: 'row piecerow' }, el('b', { textContent: p.title }), el('span', { className: 'parts' }, ...parts), remove);
    }),
  );
  $('pieceEmpty').hidden = practice.pieces.length > 0;
  $('addPiece').disabled = practice.pieces.length >= MAX_PIECES;
  $('startDay').value = practice.startDay;
}
