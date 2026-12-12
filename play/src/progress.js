// Persistent progress: unlocked levels, stats and achievements.
// These functions change the `save` object. The app stores it in localStorage.

import {
  LEVELS,
  FIRST_BASS_LEVEL,
  FIRST_BOTH_CLEFS_LEVEL,
  FIRST_ACCIDENTALS_LEVEL,
} from './levels.js';
import { SONGS } from './songs.js';

// A hold with an error of this many beats or less is an "exact" hold.
const EXACT_HOLD_BEATS = 0.05;

export function newSave() {
  return {
    version: 1,
    mode: 'key',
    levels: {
      key: { unlocked: 1, current: 1 },
      timing: { unlocked: 1, current: 1 },
    },
    done: { key: false, timing: false },
    stats: {
      key: { correct: 0, incorrect: 0 },
      timing: { correct: 0, incorrect: 0 },
      streak: 0,
      bestStreak: 0,
      notes: {}, // note name -> { c: correct, i: incorrect }
      lengths: {}, // beats -> { c: correct, i: incorrect }
      days: [], // 'YYYY-MM-DD' of each day with an answer
      exactHolds: 0,
      levelsCompleted: 0,
      perfectLevels: 0,
    },
    songs: {}, // song id -> { stars: best stars (1 to 3), plays: completed plays }
    recap: { last: null, streak: 0, total: 0 }, // daily recap: last day, days in sequence, completed recaps
    achievements: {}, // id -> day of unlock
  };
}

/** Read a stored save. Missing or damaged data gives a new save. */
export function loadSave(json) {
  const base = newSave();
  let data;
  try {
    data = JSON.parse(json);
  } catch {
    return base;
  }
  if (!data || data.version !== 1) return base;
  for (const mode of ['key', 'timing']) {
    const count = LEVELS[mode].length;
    const lv = { ...base.levels[mode], ...data.levels?.[mode] };
    lv.unlocked = Math.min(count, Math.max(1, lv.unlocked | 0));
    lv.current = Math.min(lv.unlocked, Math.max(1, lv.current | 0));
    base.levels[mode] = lv;
    base.stats[mode] = { ...base.stats[mode], ...data.stats?.[mode] };
  }
  const { key, timing, ...otherStats } = data.stats ?? {};
  Object.assign(base.stats, otherStats);
  base.mode = data.mode === 'timing' ? 'timing' : 'key';
  base.done = { ...base.done, ...data.done };
  base.songs = { ...data.songs };
  base.recap = { ...base.recap, ...data.recap };
  base.achievements = { ...data.achievements };
  return base;
}

function bump(table, id, ok) {
  const row = (table[id] ??= { c: 0, i: 0 });
  if (ok) row.c++;
  else row.i++;
}

/**
 * Record one answer.
 * @param {{mode: 'key'|'timing', ok: boolean, day: string,
 *          note?: string, beats?: number, holdError?: number}} a
 *   note: name of the target note, if the answer scored the pitch.
 *   beats: target length, if the answer scored the hold time.
 *   holdError: absolute error of the hold time in beats.
 */
export function recordAnswer(save, a) {
  const s = save.stats;
  if (a.ok) {
    s[a.mode].correct++;
    s.streak++;
    s.bestStreak = Math.max(s.bestStreak, s.streak);
  } else {
    s[a.mode].incorrect++;
    s.streak = 0;
  }
  if (a.note) bump(s.notes, a.note, a.ok);
  if (a.beats) bump(s.lengths, a.beats, a.ok);
  if (a.ok && a.holdError != null && a.holdError <= EXACT_HOLD_BEATS) s.exactHolds++;
  if (!s.days.includes(a.day)) s.days.push(a.day);
}

/**
 * Record a completed level and move to the next level.
 * @returns {{finishedAll: boolean}} true if this was the last level of the mode
 */
export function completeLevel(save, mode, perfect) {
  const lv = save.levels[mode];
  save.stats.levelsCompleted++;
  if (perfect) save.stats.perfectLevels++;
  if (lv.current >= LEVELS[mode].length) {
    save.done[mode] = true;
    return { finishedAll: true };
  }
  lv.current++;
  lv.unlocked = Math.max(lv.unlocked, lv.current);
  return { finishedAll: false };
}

/** Record a completed song. Keeps the best number of stars. */
export function recordSong(save, id, stars, day) {
  const row = (save.songs[id] ??= { stars: 0, plays: 0 });
  row.stars = Math.max(row.stars, stars);
  row.plays++;
  if (!save.stats.days.includes(day)) save.stats.days.push(day);
}

const totalCorrect = (s) => s.stats.key.correct + s.stats.timing.correct;

export const ACHIEVEMENTS = [
  { id: 'first-note', title: 'First note', desc: 'Give 1 correct answer.', test: (s) => totalCorrect(s) >= 1 },
  { id: 'level-up', title: 'Level up', desc: 'Complete a level.', test: (s) => s.stats.levelsCompleted >= 1 },
  { id: 'perfect-level', title: 'No mistakes', desc: 'Complete a level with no incorrect answers.', test: (s) => s.stats.perfectLevels >= 1 },
  { id: 'streak-10', title: 'Streak of 10', desc: 'Give 10 correct answers in sequence.', test: (s) => s.stats.bestStreak >= 10 },
  { id: 'streak-25', title: 'Streak of 25', desc: 'Give 25 correct answers in sequence.', test: (s) => s.stats.bestStreak >= 25 },
  { id: 'streak-50', title: 'Streak of 50', desc: 'Give 50 correct answers in sequence.', test: (s) => s.stats.bestStreak >= 50 },
  { id: 'correct-100', title: '100 notes', desc: 'Give 100 correct answers.', test: (s) => totalCorrect(s) >= 100 },
  { id: 'correct-500', title: '500 notes', desc: 'Give 500 correct answers.', test: (s) => totalCorrect(s) >= 500 },
  { id: 'correct-1000', title: '1000 notes', desc: 'Give 1000 correct answers.', test: (s) => totalCorrect(s) >= 1000 },
  { id: 'bass-clef', title: 'Left hand', desc: 'Unlock the bass clef levels.', test: (s) => s.levels.key.unlocked >= FIRST_BASS_LEVEL },
  { id: 'both-clefs', title: 'Two hands', desc: 'Unlock the levels with both clefs.', test: (s) => s.levels.key.unlocked >= FIRST_BOTH_CLEFS_LEVEL },
  { id: 'accidentals', title: 'Black keys', desc: 'Unlock the levels with sharps and flats.', test: (s) => s.levels.key.unlocked >= FIRST_ACCIDENTALS_LEVEL },
  { id: 'key-master', title: 'Key master', desc: 'Complete all Key levels.', test: (s) => s.done.key },
  { id: 'in-time', title: 'In time', desc: 'Give 1 correct answer in Timing mode.', test: (s) => s.stats.timing.correct >= 1 },
  { id: 'metronome', title: 'Metronome', desc: 'Hold a note with an error of 0.05 beats or less.', test: (s) => s.stats.exactHolds >= 1 },
  { id: 'jello', title: 'Jello', desc: 'Play a correct pattern of two eighth notes.', test: (s) => s.stats.lengths[0.5]?.c >= 1 },
  { id: 'huckleberry', title: 'Huckleberry', desc: 'Play a correct pattern of four sixteenth notes.', test: (s) => s.stats.lengths[0.25]?.c >= 1 },
  { id: 'timing-master', title: 'Timing master', desc: 'Complete all Timing levels.', test: (s) => s.done.timing },
  { id: 'first-song', title: 'First song', desc: 'Complete a song.', test: (s) => Object.keys(s.songs).length >= 1 },
  { id: 'three-stars', title: 'Three stars', desc: 'Complete a song with no incorrect notes.', test: (s) => Object.values(s.songs).some((r) => r.stars >= 3) },
  { id: 'songbook', title: 'Songbook', desc: 'Complete each song.', test: (s) => SONGS.every((song) => s.songs[song.id]) },
  { id: 'days-3', title: '3 days', desc: 'Practice on 3 different days.', test: (s) => s.stats.days.length >= 3 },
  { id: 'days-7', title: '7 days', desc: 'Practice on 7 different days.', test: (s) => s.stats.days.length >= 7 },
];

/** Unlock each achievement whose condition is now true. Returns the new ones. */
export function unlockAchievements(save, day) {
  const unlocked = [];
  for (const a of ACHIEVEMENTS) {
    if (!save.achievements[a.id] && a.test(save)) {
      save.achievements[a.id] = day;
      unlocked.push(a);
    }
  }
  return unlocked;
}

export function accuracy(correct, incorrect) {
  const total = correct + incorrect;
  return total ? Math.round((100 * correct) / total) : null;
}

/** Notes with the lowest accuracy. Only notes with 3 or more answers and 1 or more errors. */
export function weakestNotes(save, max = 5) {
  return Object.entries(save.stats.notes)
    .map(([name, { c, i }]) => ({ name, correct: c, total: c + i, accuracy: accuracy(c, i) }))
    .filter((n) => n.total >= 3 && n.correct < n.total)
    .sort((a, b) => a.accuracy - b.accuracy || b.total - a.total)
    .slice(0, max);
}
