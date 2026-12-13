// Practice: the repertoire of a player and a practice schedule for each week.
// These functions are pure. The app stores the result in localStorage, one key for each player.
//
// A piece has three parts: left hand, right hand, and hands together.
// `can` says which parts the player can play now.
// A week has focus pieces and seven days. Each day has a list of items to practice.
// A day with items is one practice session. The session is complete when each item is done.

const PRACTICE_KEY = 'piano-sight-reader.practice';
export const MAX_PIECES = 40;
export const MAX_TITLE = 40;
export const MAX_ITEMS = 12; // items in one day
const KEEP_WEEKS = 8;
export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const PARTS = ['lh', 'rh', 'both'];
export const PART_NAMES = { lh: 'Left hand', rh: 'Right hand', both: 'Hands together' };
export const PART_SHORT = { lh: 'LH', rh: 'RH', both: 'Together' };

/** The localStorage key of the practice data of a profile. */
export const practiceKey = (profileId) => (profileId === 'p1' ? PRACTICE_KEY : `${PRACTICE_KEY}.${profileId}`);

export function newPractice() {
  return { startDay: 1, nextId: 1, pieces: [], weeks: {} }; // startDay: 0 is Sunday, 1 is Monday
}

const isDay = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
const cleanTitle = (t) => String(t ?? '').trim().slice(0, MAX_TITLE);

/** Read stored practice data. Missing or damaged data gives new data. */
export function loadPractice(json) {
  const base = newPractice();
  let data;
  try {
    data = JSON.parse(json);
  } catch {
    return base;
  }
  if (!data || typeof data !== 'object') return base;
  if (Number.isInteger(data.startDay) && data.startDay >= 0 && data.startDay <= 6) base.startDay = data.startDay;
  const ids = new Set();
  for (const p of Array.isArray(data.pieces) ? data.pieces.slice(0, MAX_PIECES) : []) {
    const title = cleanTitle(p?.title);
    if (!title || !/^s[1-9]\d*$/.test(p.id) || ids.has(p.id)) continue;
    ids.add(p.id);
    base.pieces.push({ id: p.id, title, can: { lh: !!p.can?.lh, rh: !!p.can?.rh, both: !!p.can?.both } });
  }
  const highest = Math.max(0, ...[...ids].map((id) => Number(id.slice(1))));
  base.nextId = Math.max(highest + 1, data.nextId | 0);
  for (const [key, w] of Object.entries(data.weeks ?? {})) {
    if (!isDay(key) || !w) continue;
    const days = Array.from({ length: 7 }, (_, i) =>
      (Array.isArray(w.days?.[i]) ? w.days[i] : [])
        .filter((it) => it && ids.has(it.piece) && PARTS.includes(it.part))
        .slice(0, MAX_ITEMS)
        .map((it) => ({ piece: it.piece, part: it.part, done: !!it.done })));
    const focus = (Array.isArray(w.focus) ? w.focus : []).filter((id, i, all) => ids.has(id) && all.indexOf(id) === i);
    base.weeks[key] = { focus, days };
  }
  prune(base);
  return base;
}

function prune(practice) {
  const keys = Object.keys(practice.weeks).sort();
  for (const key of keys.slice(0, Math.max(0, keys.length - KEEP_WEEKS))) delete practice.weeks[key];
}

/** The day `n` days after `day`. Days are 'YYYY-MM-DD'. */
export function addDays(day, n) {
  const d = new Date(day + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** The first day of the practice week that contains `day`. */
export function weekStart(day, startDay) {
  const dow = new Date(day + 'T00:00:00Z').getUTCDay();
  return addDays(day, -((dow - startDay + 7) % 7));
}

/** The name of day `index` (0 to 6) of a week that starts on `startDay`. */
export const dayName = (startDay, index) => DAY_NAMES[(startDay + index) % 7];

/** The week that starts on `key`. Makes an empty week if there is none. */
export function getWeek(practice, key) {
  if (!practice.weeks[key]) {
    practice.weeks[key] = { focus: [], days: Array.from({ length: 7 }, () => []) };
    prune(practice);
  }
  return practice.weeks[key];
}

/** Change the first day of the week. The schedule of the current week moves to the new week. */
export function setStartDay(practice, startDay, today) {
  const oldKey = weekStart(today, practice.startDay);
  const newKey = weekStart(today, startDay);
  practice.startDay = startDay;
  if (oldKey !== newKey && practice.weeks[oldKey] && !practice.weeks[newKey]) {
    practice.weeks[newKey] = practice.weeks[oldKey];
    delete practice.weeks[oldKey];
  }
}

/** Add a piece to the repertoire. Returns the piece, or null if the title is empty or the list is full. */
export function addPiece(practice, title) {
  const clean = cleanTitle(title);
  if (!clean || practice.pieces.length >= MAX_PIECES) return null;
  const piece = { id: `s${practice.nextId++}`, title: clean, can: { lh: false, rh: false, both: false } };
  practice.pieces.push(piece);
  return piece;
}

/** Remove a piece from the repertoire and from each week. */
export function removePiece(practice, id) {
  practice.pieces = practice.pieces.filter((p) => p.id !== id);
  for (const w of Object.values(practice.weeks)) {
    w.focus = w.focus.filter((f) => f !== id);
    w.days = w.days.map((items) => items.filter((it) => it.piece !== id));
  }
}

export function toggleFocus(week, id) {
  if (week.focus.includes(id)) week.focus = week.focus.filter((f) => f !== id);
  else week.focus.push(id);
}

/** Add one item to a day. Returns false if the day is full or already has the item. */
export function addItem(week, dayIndex, piece, part) {
  const items = week.days[dayIndex];
  if (!items || !PARTS.includes(part) || items.length >= MAX_ITEMS) return false;
  if (items.some((it) => it.piece === piece && it.part === part)) return false;
  items.push({ piece, part, done: false });
  return true;
}

// The part of a focus piece to practice on day `i`.
// First the single hands that the player cannot play, in turn. Then hands together.
function focusPart(piece, i) {
  const single = ['lh', 'rh'].filter((part) => !piece.can[part]);
  return single.length ? single[i % single.length] : 'both';
}

// The best part that the player can play, for a review.
const reviewPart = (piece) => (piece.can.both ? 'both' : piece.can.rh ? 'rh' : 'lh');

/**
 * Build the schedule of a week. This replaces the schedule that the week has.
 * Each day gets each focus piece, and one other piece that the player can play, as a review.
 * @param {number[]} [days] the day indexes (0 to 6) with a practice session. Default: all days.
 */
export function buildSchedule(practice, week, days = [0, 1, 2, 3, 4, 5, 6]) {
  const focus = week.focus.map((id) => practice.pieces.find((p) => p.id === id)).filter(Boolean);
  const review = practice.pieces.filter((p) => !week.focus.includes(p.id) && PARTS.some((part) => p.can[part]));
  week.days = Array.from({ length: 7 }, () => []);
  days.forEach((dayIndex, n) => {
    const items = focus.map((p) => ({ piece: p.id, part: focusPart(p, n), done: false }));
    if (review.length) {
      const p = review[n % review.length];
      items.push({ piece: p.id, part: reviewPart(p), done: false });
    }
    week.days[dayIndex] = items.slice(0, MAX_ITEMS);
  });
}

/** Sessions and items of a week: how many there are and how many are done. */
export function weekProgress(week) {
  const planned = week.days.filter((items) => items.length);
  const items = week.days.flat();
  return {
    sessions: planned.length,
    sessionsDone: planned.filter((list) => list.every((it) => it.done)).length,
    items: items.length,
    itemsDone: items.filter((it) => it.done).length,
  };
}
