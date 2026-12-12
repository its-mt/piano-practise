// The daily recap: a short set of flashcards from the levels that the player
// already knows. It has Key cards first, then Timing cards.

import { LEVELS } from './levels.js';
import { pickTarget } from './notes.js';
import { weakestNotes } from './progress.js';

export const RECAP_CARDS = 10;

/**
 * The level numbers (1-based) that the recap can use for one mode.
 * These are the completed levels. If the player completed no level, the recap
 * uses level 1, but for Timing only after the player gave a correct answer there.
 */
export function learntLevels(save, mode) {
  const count = LEVELS[mode].length;
  const completed = save.done[mode] ? count : save.levels[mode].unlocked - 1;
  if (completed > 0) return Array.from({ length: completed }, (_, i) => i + 1);
  return mode === 'key' || save.stats.timing.correct > 0 ? [1] : [];
}

// Later levels get a larger weight, because early levels are a part of them.
function pickLevel(levels, rnd) {
  const total = (levels.length * (levels.length + 1)) / 2;
  let r = rnd() * total;
  for (let i = 0; i < levels.length; i++) {
    r -= i + 1;
    if (r < 0) return levels[i];
  }
  return levels[levels.length - 1];
}

/**
 * Make the cards of one recap.
 * @returns {Array<{kind: 'key'|'timing', levelNo: number, target: object}>}
 */
export function buildRecap(save, count = RECAP_CARDS, rnd = Math.random) {
  const levels = { key: learntLevels(save, 'key'), timing: learntLevels(save, 'timing') };
  const timingCount = levels.timing.length ? Math.floor(count / 2) : 0;
  const weak = new Set(weakestNotes(save).map((n) => n.name));
  const cards = [];
  let prev = null;

  for (let i = 0; i < count; i++) {
    const kind = i < count - timingCount ? 'key' : 'timing';
    const levelNo = pickLevel(levels[kind], rnd);
    const level = LEVELS[kind][levelNo - 1];
    let target = pickTarget(level, prev, rnd);
    // One Key card in three is a note with a low accuracy, if the level has one.
    if (kind === 'key' && weak.size && rnd() < 0.34) {
      for (let n = 0; n < 30 && !weak.has(target.note.name); n++) target = pickTarget(level, prev, rnd);
    }
    cards.push({ kind, levelNo, target });
    prev = target;
  }
  // Timing cards in the sequence of their tempo, so that the metronome changes rarely.
  const tempo = (c) => LEVELS.timing[c.levelNo - 1].bpm;
  const keyCards = cards.filter((c) => c.kind === 'key');
  const timingCards = cards.filter((c) => c.kind === 'timing').sort((a, b) => tempo(a) - tempo(b));
  return [...keyCards, ...timingCards];
}

/** The day before `day`, as 'YYYY-MM-DD'. */
export function dayBefore(day) {
  const d = new Date(day + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/** Record a completed recap. `save.recap.streak` is the number of days in sequence. */
export function recordRecap(save, day) {
  const r = save.recap;
  if (r.last !== day) r.streak = r.last === dayBefore(day) ? r.streak + 1 : 1;
  r.last = day;
  r.total++;
  if (!save.stats.days.includes(day)) save.stats.days.push(day);
}

/** The streak that is still alive on `day`: 0 if the last recap is older than the day before. */
export function recapStreak(save, day) {
  const r = save.recap;
  return r.last === day || r.last === dayBefore(day) ? r.streak : 0;
}
