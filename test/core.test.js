import test from 'node:test';
import assert from 'node:assert/strict';
import { detectPitch } from '../play/src/pitch.js';
import { freqToMidi, midiToFreq, makeNote, midiName, pickTarget, isMatch, judgeHold, judgeInterval } from '../play/src/notes.js';
import { LEVELS, KEY_LEVELS, TIMING_LEVELS, FIRST_BASS_LEVEL, FIRST_BOTH_CLEFS_LEVEL, FIRST_ACCIDENTALS_LEVEL } from '../play/src/levels.js';
import { newSave, loadSave, recordAnswer, recordSong, completeLevel, unlockAchievements, weakestNotes } from '../play/src/progress.js';
import { SONGS, parseMelody, songStars } from '../play/src/songs.js';
import { NoteTracker } from '../play/src/tracker.js';
import { NAME_SYSTEMS, lengthName, levelDesc } from '../play/src/names.js';
import { encodeWav, decodeWav } from '../play/src/wav.js';
import { analyzeFrame, WINDOW, FRAME_MS } from '../play/src/listen.js';
import { newSpinner, cleanSpinner, loadSpinners, sectionAt, rotationFor, sectionPath, textColor, MAX_SECTIONS, MAX_LABEL } from '../play/src/spinner.js';
import { EchoGame, loadEcho, MAX_NOTES } from '../play/src/echo.js';
import { newProfiles, loadProfiles, addProfile, editProfile, removeProfile, currentProfile, saveKey, MAX_PROFILES, MAX_PROFILE_NAME, AVATARS } from '../play/src/profiles.js';
import { newPractice, loadPractice, practiceKey, weekStart, addDays, dayName, getWeek, setStartDay, addPiece, removePiece, toggleFocus, addItem, buildSchedule, weekProgress, MAX_TITLE } from '../play/src/practice.js';
import { PREFIX, META_KEY, SCHEMA, MIGRATIONS, snapshot, prepareStore, exportBackup, importBackup } from '../play/src/store.js';
import { SPEC_FFT, SPEC_LOW, SPEC_HIGH, rowBins, levelColour, peakNotes, noteName } from '../play/src/spectrum.js';
import { Calibrator, computeFloor, centsOff, effectiveFloor, loadCalibration, tuningText, SILENCE_MS } from '../play/src/calibration.js';
import { floorForSensitivity } from '../play/src/listen.js';
import { buildRecap, learntLevels, recordRecap, recapStreak, dayBefore, RECAP_CARDS } from '../play/src/recap.js';

function synth(freq, sampleRate, harmonics, n = 4096) {
  const buf = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let v = 0;
    harmonics.forEach((amp, h) => {
      v += amp * Math.sin((2 * Math.PI * freq * (h + 1) * i) / sampleRate + h);
    });
    buf[i] = 0.2 * v;
  }
  return buf;
}

for (const sampleRate of [44100, 48000]) {
  for (const [label, harmonics] of [
    ['normal harmonics', [1, 0.5, 0.3, 0.2]],
    ['weak fundamental', [0.1, 1, 0.6, 0.4]],
  ]) {
    test(`detects each note C2-C6 (${label}, ${sampleRate} Hz)`, () => {
      for (let midi = 36; midi <= 84; midi++) {
        const res = detectPitch(synth(midiToFreq(midi), sampleRate, harmonics), sampleRate);
        assert.ok(res, `no pitch for ${midiName(midi)}`);
        assert.equal(freqToMidi(res.freq), midi, `wrong pitch for ${midiName(midi)}`);
      }
    });
  }
}

test('gives null for silence and for noise', () => {
  assert.equal(detectPitch(new Float32Array(4096), 48000), null);
  let seed = 1;
  const noise = Float32Array.from({ length: 4096 }, () => {
    seed = (seed * 16807) % 2147483647;
    return (seed / 2147483647) * 2 - 1;
  });
  assert.equal(detectPitch(noise, 48000), null);
});

test('note helpers', () => {
  assert.equal(makeNote(28).midi, 60);
  assert.equal(makeNote(28).name, 'C4');
  assert.equal(makeNote(33, -1).midi, 68);
  assert.equal(makeNote(33, -1).name, 'A♭4');
  assert.equal(midiName(61), 'C♯4');
  assert.equal(isMatch(48, 60, false), false);
  assert.equal(isMatch(48, 60, true), true);
});

test('pickTarget stays in the range of each level', () => {
  for (const level of [...KEY_LEVELS, ...TIMING_LEVELS]) {
    const pool = Object.values(level.ranges).reduce((n, [lo, hi]) => n + hi - lo + 1, 0);
    let prev = null;
    let alters = 0;
    for (let i = 0; i < 500; i++) {
      const t = pickTarget(level, prev);
      const [low, high] = level.ranges[t.clef];
      assert.ok(t.note.di >= low && t.note.di <= high);
      assert.ok((level.lengths ?? [4]).includes(t.beats));
      if (prev && pool >= 4) assert.notEqual(t.note.midi, prev.note.midi);
      if (t.note.alter) alters++;
      prev = t;
    }
    assert.equal(alters > 0, !!level.accidentals);
  }
});

test('level 1 of Key mode has only C4 and D4, with repeats', () => {
  const seen = new Set();
  let repeats = 0;
  let prev = null;
  for (let i = 0; i < 200; i++) {
    const t = pickTarget(KEY_LEVELS[0], prev);
    assert.equal(t.clef, 'treble');
    seen.add(t.note.name);
    if (prev && prev.note.midi === t.note.midi) repeats++;
    prev = t;
  }
  assert.deepEqual([...seen].sort(), ['C4', 'D4']);
  assert.ok(repeats > 0);
});

test('level constants agree with the level list', () => {
  assert.ok(KEY_LEVELS[FIRST_BASS_LEVEL - 1].ranges.bass && !KEY_LEVELS[FIRST_BASS_LEVEL - 2].ranges.bass);
  const both = (l) => !!(l.ranges.bass && l.ranges.treble);
  assert.ok(both(KEY_LEVELS[FIRST_BOTH_CLEFS_LEVEL - 1]) && !both(KEY_LEVELS[FIRST_BOTH_CLEFS_LEVEL - 2]));
  assert.ok(KEY_LEVELS[FIRST_ACCIDENTALS_LEVEL - 1].accidentals && !KEY_LEVELS[FIRST_ACCIDENTALS_LEVEL - 2].accidentals);
});

test('recordAnswer keeps stats', () => {
  const save = newSave();
  recordAnswer(save, { mode: 'key', ok: true, note: 'C4', day: '2026-12-12' });
  recordAnswer(save, { mode: 'key', ok: true, note: 'D4', day: '2026-12-12' });
  recordAnswer(save, { mode: 'key', ok: false, note: 'D4', day: '2026-12-13' });
  recordAnswer(save, { mode: 'timing', ok: true, beats: 2, holdError: 0.03, day: '2026-12-13' });
  recordAnswer(save, { mode: 'timing', ok: false, beats: 2, holdError: 0.9, day: '2026-12-13' });
  const s = save.stats;
  assert.deepEqual(s.key, { correct: 2, incorrect: 1 });
  assert.deepEqual(s.timing, { correct: 1, incorrect: 1 });
  assert.equal(s.bestStreak, 2);
  assert.equal(s.streak, 0);
  assert.deepEqual(s.notes, { C4: { c: 1, i: 0 }, D4: { c: 1, i: 1 } });
  assert.deepEqual(s.lengths, { 2: { c: 1, i: 1 } });
  assert.deepEqual(s.days, ['2026-12-12', '2026-12-13']);
  assert.equal(s.exactHolds, 1);
});

test('completeLevel unlocks levels and finishes a mode', () => {
  const save = newSave();
  for (let i = 1; i < LEVELS.key.length; i++) {
    assert.equal(completeLevel(save, 'key', i === 1).finishedAll, false);
    assert.equal(save.levels.key.current, i + 1);
    assert.equal(save.levels.key.unlocked, i + 1);
  }
  assert.equal(save.done.key, false);
  assert.equal(completeLevel(save, 'key', false).finishedAll, true);
  assert.equal(save.done.key, true);
  assert.equal(save.levels.key.current, LEVELS.key.length);
  assert.equal(save.stats.perfectLevels, 1);
  // A replay of an old level does not lower the unlocked level.
  save.levels.key.current = 2;
  completeLevel(save, 'key', false);
  assert.equal(save.levels.key.current, 3);
  assert.equal(save.levels.key.unlocked, LEVELS.key.length);
});

test('achievements unlock one time', () => {
  const save = newSave();
  assert.deepEqual(unlockAchievements(save, 'd'), []);
  recordAnswer(save, { mode: 'timing', ok: true, beats: 1, holdError: 0.01, day: 'd' });
  assert.deepEqual(unlockAchievements(save, 'd').map((a) => a.id), ['first-note', 'in-time', 'metronome']);
  assert.deepEqual(unlockAchievements(save, 'd'), []);
  for (let i = 0; i < 9; i++) recordAnswer(save, { mode: 'key', ok: true, note: 'C4', day: 'd' });
  completeLevel(save, 'key', true);
  assert.deepEqual(unlockAchievements(save, 'd').map((a) => a.id), ['level-up', 'perfect-level', 'streak-10']);
});

test('loadSave accepts damaged data and survives a round trip', () => {
  assert.deepEqual(loadSave(null), newSave());
  assert.deepEqual(loadSave('{bad'), newSave());
  const save = newSave();
  recordAnswer(save, { mode: 'key', ok: true, note: 'C4', day: 'd' });
  completeLevel(save, 'key', true);
  unlockAchievements(save, 'd');
  assert.deepEqual(loadSave(JSON.stringify(save)), save);
  const bad = loadSave(JSON.stringify({ version: 1, levels: { key: { unlocked: 99, current: 99 } } }));
  assert.equal(bad.levels.key.unlocked, LEVELS.key.length);
});

test('weakestNotes lists notes with errors, lowest accuracy first', () => {
  const save = newSave();
  save.stats.notes = { C4: { c: 9, i: 1 }, D4: { c: 2, i: 2 }, E4: { c: 5, i: 0 }, F4: { c: 0, i: 2 } };
  assert.deepEqual(weakestNotes(save).map((n) => n.name), ['D4', 'C4']);
});

test('tracker gives one event for each strike', () => {
  const tr = new NoteTracker();
  const events = [];
  const feed = (level, midi, times) => {
    for (let i = 0; i < times; i++) {
      for (const e of tr.push(level, midi)) if (e.type === 'on') events.push(e.midi);
    }
  };
  feed(0.001, null, 5); // silence
  feed(0.2, 60, 6); // strike C4
  // Decay: the level falls and the detected pitch jumps an octave. No event.
  for (let l = 0.19; l > 0.03; l *= 0.93) feed(l, l < 0.08 ? 72 : 60, 1);
  assert.deepEqual(events, [60]);
  feed(0.25, 60, 1); // strike D4 while C4 rings; first frame is mixed
  feed(0.25, 62, 5);
  assert.deepEqual(events, [60, 62]);
  feed(0.001, null, 5);
  feed(0.2, 62, 6); // same note again after silence
  assert.deepEqual(events, [60, 62, 62]);
});

test('tracker ignores noise without a stable pitch', () => {
  const tr = new NoteTracker();
  const events = [];
  for (let i = 0; i < 50; i++) {
    for (const e of tr.push(i % 7 === 0 ? 0.3 : 0.001, i % 2 ? 50 + i : null)) {
      if (e.type === 'on') events.push(e.midi);
    }
  }
  assert.deepEqual(events, []);
});

// Feed frames at 40 ms intervals. `shape` gives [level, midi, frames] segments.
function run(shape) {
  const tr = new NoteTracker();
  const events = [];
  let t = 0;
  for (const [level, midi, frames] of shape) {
    for (let i = 0; i < frames; i++, t += 40) {
      const lv = typeof level === 'function' ? level(i) : level;
      events.push(...tr.push(lv, midi, t));
    }
  }
  return events;
}

test('tracker measures the hold time: release to silence', () => {
  const ev = run([[0.001, null, 5], [(i) => 0.2 * 0.98 ** i, 60, 50], [0.001, null, 5]]);
  assert.deepEqual(ev.map((e) => e.type), ['on', 'off']);
  const held = ev[1].time - ev[0].time;
  assert.ok(Math.abs(held - 2000) <= 120, `held ${held} ms`);
});

test('tracker measures the hold time: release in a room with noise', () => {
  // After the release the level stays above half of the floor.
  const ev = run([[0.001, null, 5], [(i) => 0.2 * 0.98 ** i, 60, 25], [0.008, null, 10]]);
  assert.deepEqual(ev.map((e) => e.type), ['on', 'off']);
  const held = ev[1].time - ev[0].time;
  assert.ok(Math.abs(held - 1000) <= 120, `held ${held} ms`);
});

test('tracker ends the hold when a new note starts', () => {
  const ev = run([[0.001, null, 5], [0.2, 60, 20], [0.4, 64, 10]]);
  assert.deepEqual(ev.map((e) => e.type), ['on', 'off', 'on']);
  assert.equal(ev[2].midi, 64);
});

test('tracker does not end the hold during a slow decay', () => {
  const ev = run([[0.001, null, 5], [(i) => 0.3 * 0.97 ** i, 60, 100]]);
  assert.deepEqual(ev.map((e) => e.type), ['on']);
});

test('judgeHold', () => {
  assert.equal(judgeHold(1.0, 1), 'ok');
  assert.equal(judgeHold(0.7, 1), 'short');
  assert.equal(judgeHold(1.3, 1), 'long');
  assert.equal(judgeHold(3.3, 4), 'ok');
  assert.equal(judgeHold(3.1, 4), 'short');
  assert.equal(judgeHold(4.9, 4), 'long');
});

test('each name system names each length of each level', () => {
  for (const system of Object.keys(NAME_SYSTEMS)) {
    for (const level of [...KEY_LEVELS, ...TIMING_LEVELS]) {
      for (const beats of level.lengths ?? [4]) assert.ok(lengthName(beats, system));
      assert.ok(levelDesc(level, system).length > 5);
    }
  }
  assert.equal(levelDesc(TIMING_LEVELS[0], 'bluejello'), 'Four and Too, 60 beats per minute');
  assert.equal(levelDesc(TIMING_LEVELS[1], 'uk'), 'Minim and crotchet, 60 beats per minute');
  assert.equal(levelDesc(TIMING_LEVELS[2], 'us'), 'Whole note, half note and quarter note, 60 beats per minute');
  assert.equal(levelDesc(TIMING_LEVELS[3], 'bluejello'), 'Blue and Jello, 60 beats per minute');
  assert.equal(levelDesc(TIMING_LEVELS[6], 'uk'), 'Crotchet, two quavers and four semiquavers, 60 beats per minute');
  assert.equal(levelDesc(KEY_LEVELS[0], 'uk'), 'C and D, treble clef');
});

test('tracker follows sixteenth notes at 60 beats per minute', () => {
  // A strike each 240 ms (6 frames): 4 loud frames, then 2 frames of dip.
  const strike = [[0.2, 60, 4], [0.05, 60, 2]];
  const ev = run([[0.001, null, 5], ...strike, ...strike, ...strike, ...strike, [0.001, null, 5]]);
  const ons = ev.filter((e) => e.type === 'on');
  assert.equal(ons.length, 4);
  for (let i = 1; i < 4; i++) assert.equal(ons[i].time - ons[i - 1].time, 240);
});

test('judgeInterval', () => {
  assert.equal(judgeInterval(0.5, 0.5), 'ok');
  assert.equal(judgeInterval(0.3, 0.5), 'fast');
  assert.equal(judgeInterval(0.7, 0.5), 'slow');
  assert.equal(judgeInterval(0.24, 0.25), 'ok');
  assert.equal(judgeInterval(0.15, 0.25), 'fast');
});

test('pattern achievements', () => {
  const save = newSave();
  recordAnswer(save, { mode: 'timing', ok: true, beats: 0.5, day: 'd' });
  const ids = unlockAchievements(save, 'd').map((a) => a.id);
  assert.ok(ids.includes('jello') && !ids.includes('huckleberry'));
});

test('tracker continues the hold when the note becomes quiet but has a pitch', () => {
  // The level falls below the floor (0.01) after approximately 0.6 seconds.
  const ev = run([[0.001, null, 5], [(i) => 0.05 * 0.9 ** i, 60, 110], [0.0002, null, 8]]);
  assert.deepEqual(ev.map((e) => e.type), ['on', 'off']);
  assert.equal(ev[1].reason, 'quiet');
  const held = ev[1].time - ev[0].time;
  assert.ok(Math.abs(held - 4400) <= 120, `held ${held} ms`);
});

test('tracker ignores a level that moves around the floor', () => {
  const ev = run([[0.001, null, 5], [0.2, 60, 10], [(i) => (i % 2 ? 0.013 : 0.008), 60, 60]]);
  assert.deepEqual(ev.map((e) => e.type), ['on', 'off']);
  assert.equal(ev[1].reason, 'drop');
  const quiet = run([[(i) => (i % 2 ? 0.013 : 0.004), 60, 60]]);
  assert.deepEqual(quiet, []);
});

test('tracker ignores short frames without a pitch during a hold', () => {
  const ev = run([[0.001, null, 5], [0.2, 60, 20], [0.15, null, 3], [0.12, 60, 20]]);
  assert.deepEqual(ev.map((e) => e.type), ['on']);
});

test('each song has full bars and notes in a playable range', () => {
  assert.ok(SONGS.length >= 5);
  for (const song of SONGS) {
    let beats = 0;
    for (const item of [...song.items, { bar: true }]) {
      if (item.bar) {
        assert.equal(beats, song.beatsPerBar, `${song.id}: a bar has ${beats} beats`);
        beats = 0;
      } else {
        beats += item.beats;
        assert.ok([4, 3, 2, 1].includes(item.beats), `${song.id}: length ${item.beats}`);
        assert.ok(item.midi >= 55 && item.midi <= 81, `${song.id}: ${item.name}`);
      }
    }
    assert.equal(song.notes.length, song.items.filter((i) => !i.bar).length);
  }
});

test('parseMelody reads octaves, accidentals and lengths', () => {
  const [a, bar, b, c] = parseMelody('C | F#5/2 Bb3/3');
  assert.deepEqual([a.name, a.midi, a.beats], ['C4', 60, 1]);
  assert.ok(bar.bar);
  assert.deepEqual([b.name, b.midi, b.beats], ['F♯5', 78, 2]);
  assert.deepEqual([c.name, c.midi, c.beats], ['B♭3', 58, 3]);
  assert.throws(() => parseMelody('H'));
});

test('Twinkle starts with the correct notes', () => {
  const twinkle = SONGS.find((s) => s.id === 'twinkle');
  assert.deepEqual(twinkle.notes.slice(0, 7).map((n) => n.name), ['C4', 'C4', 'G4', 'G4', 'A4', 'A4', 'G4']);
});

test('song stars, song record and song achievements', () => {
  assert.equal(songStars(40, 0), 3);
  assert.equal(songStars(40, 4), 2);
  assert.equal(songStars(40, 5), 1);
  const save = newSave();
  recordSong(save, 'mary', 2, 'd');
  recordSong(save, 'mary', 1, 'd');
  assert.deepEqual(save.songs.mary, { stars: 2, plays: 2 });
  assert.deepEqual(unlockAchievements(save, 'd').map((a) => a.id), ['first-song']);
  for (const song of SONGS) recordSong(save, song.id, 3, 'd');
  assert.deepEqual(unlockAchievements(save, 'd').map((a) => a.id), ['three-stars', 'songbook']);
  assert.deepEqual(loadSave(JSON.stringify(save)).songs, save.songs);
});

test('tracker ignores a held note whose level moves up and down', () => {
  // The player holds the key down. The level rises by a ratio of 1.8, less than a new strike.
  const wave = [[0.1, 60, 6], [0.18, 60, 6]];
  const ev = run([[0.001, null, 5], [0.2, 60, 10], ...wave, ...wave, ...wave, ...wave]);
  assert.deepEqual(ev.map((e) => e.type), ['on']);
});

test('tracker accepts a new strike of the note that rings', () => {
  const ev = run([[0.001, null, 5], [0.2, 60, 10], [0.08, 60, 10], [0.3, 60, 10]]);
  assert.deepEqual(ev.map((e) => e.type), ['on', 'off', 'on']);
  assert.equal(ev[1].reason, 'onset');
});

test('tracker accepts a different note with a small rise while a note rings', () => {
  const ev = run([[0.001, null, 5], [0.2, 60, 10], [0.1, 60, 6], [0.18, 62, 6]]);
  assert.deepEqual(ev.map((e) => e.type), ['on', 'off', 'on']);
  assert.equal(ev[2].midi, 62);
});

test('WAV round trip', () => {
  const samples = Float32Array.from({ length: 1000 }, (_, i) => Math.sin(i / 10) * 0.5);
  const out = decodeWav(encodeWav(samples, 44100));
  assert.equal(out.sampleRate, 44100);
  assert.equal(out.samples.length, 1000);
  for (let i = 0; i < 1000; i++) assert.ok(Math.abs(out.samples[i] - samples[i]) < 1e-4);
  assert.throws(() => decodeWav(new ArrayBuffer(64)));
});

test('analyzeFrame finds the notes of a synthetic recording', () => {
  // 0.5 s silence, C4 for 1 s, 0.3 s silence, E4 for 1 s, 0.5 s silence.
  const sr = 48000;
  const parts = [[0, 0.5], [60, 1], [0, 0.3], [64, 1], [0, 0.5]];
  const samples = new Float32Array(sr * 3.3);
  let pos = 0;
  for (const [midi, secs] of parts) {
    const n = Math.round(sr * secs);
    if (midi) {
      const tone = synth(midiToFreq(midi), sr, [1, 0.5, 0.3], n);
      for (let i = 0; i < n; i++) samples[pos + i] = tone[i] * Math.exp(-i / sr);
    }
    pos += n;
  }
  const tr = new NoteTracker();
  const events = [];
  const hop = (sr * FRAME_MS) / 1000;
  for (let end = WINDOW; end <= samples.length; end += hop) {
    events.push(...analyzeFrame(samples.subarray(end - WINDOW, end), sr, tr, (end / sr) * 1000).events);
  }
  assert.deepEqual(events.filter((e) => e.type === 'on').map((e) => e.midi), [60, 64]);
  assert.equal(events.filter((e) => e.type === 'off').length, 2);
});

test('recap uses only the levels that the player knows', () => {
  const save = newSave();
  assert.deepEqual(learntLevels(save, 'key'), [1]);
  assert.deepEqual(learntLevels(save, 'timing'), []);
  let cards = buildRecap(save);
  assert.equal(cards.length, RECAP_CARDS);
  assert.ok(cards.every((c) => c.kind === 'key' && c.levelNo === 1));
  assert.ok(cards.every((c) => ['C4', 'D4'].includes(c.target.note.name)));

  save.levels.key.unlocked = 4; // levels 1 to 3 are complete
  save.levels.timing.unlocked = 3; // levels 1 and 2 are complete
  assert.deepEqual(learntLevels(save, 'key'), [1, 2, 3]);
  assert.deepEqual(learntLevels(save, 'timing'), [1, 2]);
  for (let n = 0; n < 50; n++) {
    cards = buildRecap(save);
    assert.equal(cards.length, RECAP_CARDS);
    const kinds = cards.map((c) => c.kind);
    assert.equal(kinds.filter((k) => k === 'timing').length, 5);
    assert.deepEqual(kinds, [...kinds].sort()); // Key cards first
    for (const c of cards) {
      assert.ok(c.levelNo <= (c.kind === 'key' ? 3 : 2));
      if (c.kind === 'key') assert.ok(c.target.note.midi >= 60 && c.target.note.midi <= 67);
      else assert.ok([4, 2, 1].includes(c.target.beats));
    }
  }
  save.done.key = true;
  assert.equal(learntLevels(save, 'key').length, KEY_LEVELS.length);
});

test('recap uses Timing level 1 after a correct Timing answer', () => {
  const save = newSave();
  recordAnswer(save, { mode: 'timing', ok: true, beats: 4, day: '2026-01-01' });
  assert.deepEqual(learntLevels(save, 'timing'), [1]);
});

test('recap streak counts days in sequence', () => {
  assert.equal(dayBefore('2026-03-01'), '2026-02-28');
  const save = loadSave(JSON.stringify({ version: 1 })); // an old save without `recap`
  assert.deepEqual(save.recap, { last: null, streak: 0, total: 0 });
  recordRecap(save, '2026-01-01');
  recordRecap(save, '2026-01-01');
  assert.deepEqual(save.recap, { last: '2026-01-01', streak: 1, total: 2 });
  recordRecap(save, '2026-01-02');
  assert.equal(save.recap.streak, 2);
  assert.equal(recapStreak(save, '2026-01-03'), 2);
  assert.equal(recapStreak(save, '2026-01-04'), 0);
  recordRecap(save, '2026-01-05');
  assert.equal(save.recap.streak, 1);
  assert.ok(save.stats.days.includes('2026-01-05'));
});

test('spinner: the stop rotation gives the selected section', () => {
  for (const count of [2, 3, 4, 7, 16]) {
    for (let index = 0; index < count; index++) {
      for (const within of [0, 0.5, 1]) {
        for (const from of [0, 123.4, 5000]) {
          const r = rotationFor(index, count, from, 5, within);
          assert.ok(r >= from + 5 * 360 && r < from + 6 * 360);
          assert.equal(sectionAt(r, count), index);
        }
      }
    }
  }
  assert.equal(sectionAt(0, 4), 0);
  assert.equal(sectionAt(-100, 4), 1); // the wheel turned 100 degrees counter-clockwise
  assert.equal(sectionAt(100, 4), 2); // 100 degrees clockwise: the angle 260 is at the pointer
});

test('spinner: saved data is made valid', () => {
  assert.deepEqual(loadSpinners(null), []);
  assert.deepEqual(loadSpinners('not json'), []);
  assert.deepEqual(loadSpinners('{"a":1}'), []);
  const fresh = newSpinner();
  assert.deepEqual(loadSpinners(JSON.stringify([fresh])), [fresh]);
  const many = Array.from({ length: 40 }, () => ({ label: 'x'.repeat(99), color: 'red' }));
  const [s] = loadSpinners(JSON.stringify([{ id: 'a', name: '  ', sections: many }, { id: 'b', sections: [{}] }, null]));
  assert.equal(s.name, 'Spinner');
  assert.equal(s.sections.length, MAX_SECTIONS);
  assert.equal(s.sections[0].label.length, MAX_LABEL);
  assert.match(s.sections[0].color, /^#[0-9a-f]{6}$/);
  assert.equal(loadSpinners(JSON.stringify([{ id: 'a', sections: many }, { id: 'a', sections: many }])).length, 1);
  assert.equal(cleanSpinner({ sections: [{ label: 'A' }] }), null);
});

test('spinner: geometry and text colour', () => {
  assert.equal(sectionPath(0, 4, 100), 'M0 0L0.00 -100.00A100 100 0 0 1 100.00 0.00Z');
  assert.equal(textColor('#ffffff'), '#111111');
  assert.equal(textColor('#3e63dd'), '#ffffff');
});

test('echo: a round with the same number of notes is a match', () => {
  const g = new EchoGame({ gapMs: 2000, resultMs: 2500 });
  assert.equal(g.active, 0);
  assert.equal(g.tick(99999), null); // the game waits for the first note
  assert.equal(g.note(1000), 'note');
  assert.equal(g.note(1500), 'note');
  assert.equal(g.note(3000), 'note'); // 1.5 s after the last note: the same turn
  assert.equal(g.remaining(4000), 1000);
  assert.equal(g.tick(4999), null);
  assert.equal(g.tick(5000), 'handover');
  assert.equal(g.active, 1);
  assert.equal(g.tick(60000), null); // the game waits for the copier
  g.note(60000);
  g.note(60500);
  assert.equal(g.note(61000), 'note');
  assert.equal(g.tick(63000), 'result');
  assert.equal(g.match, true);
  assert.deepEqual([g.rally, g.best, g.rounds, g.active], [1, 1, 1, null]);
  assert.equal(g.note(63100), null); // notes during the result are ignored
  assert.equal(g.tick(65499), null);
  assert.equal(g.tick(65500), 'round');
  assert.deepEqual([g.phase, g.leader, g.counts], ['lead-wait', 0, [0, 0]]);
});

test('echo: too few or too many notes end the rally', () => {
  const g = new EchoGame({ gapMs: 1000, resultMs: 1000, best: 4 });
  g.rally = 3;
  g.note(0);
  g.note(100);
  g.tick(1100);
  g.note(2000);
  assert.equal(g.tick(3000), 'result'); // 1 note of 2
  assert.deepEqual([g.match, g.rally, g.best], [false, 0, 4]);
  g.tick(4000);
  g.note(5000);
  g.tick(6000);
  g.note(7000);
  assert.equal(g.note(7100), 'result'); // one note too many: the result comes immediately
  assert.equal(g.match, false);
});

test('echo: the players take turns to lead, and a long turn ends', () => {
  const g = new EchoGame({ gapMs: 1000, resultMs: 1000, swap: true });
  g.note(0);
  g.tick(1000);
  assert.equal(g.active, 1);
  g.note(2000);
  g.tick(3000);
  g.tick(4000);
  assert.deepEqual([g.leader, g.active], [1, 1]);
  for (let i = 1; i < MAX_NOTES; i++) assert.equal(g.note(5000 + i), 'note');
  assert.equal(g.note(5100), 'handover');
  assert.equal(g.active, 0);
  assert.deepEqual(loadEcho('x'), { swap: false, best: 0 });
  assert.deepEqual(loadEcho('{"swap":true,"best":7}'), { swap: true, best: 7 });
  assert.deepEqual(loadEcho('{"swap":1,"best":-2}'), { swap: false, best: 0 });
});

test('profiles: the first profile keeps the progress from before profiles', () => {
  const store = newProfiles();
  assert.equal(store.list.length, 1);
  assert.equal(saveKey(store.current), 'piano-sight-reader.save');
  const second = addProfile(store, '  Mia  ', AVATARS[2]);
  assert.deepEqual(second, { id: 'p2', name: 'Mia', avatar: AVATARS[2] });
  assert.equal(saveKey(second.id), 'piano-sight-reader.save.p2');
  assert.equal(currentProfile(store).id, 'p1'); // a new profile does not change the current player
});

test('profiles: an id is not used again after a delete', () => {
  const store = newProfiles();
  const a = addProfile(store, 'A', AVATARS[1]);
  store.current = a.id;
  assert.equal(removeProfile(store, a.id), true);
  assert.equal(store.current, 'p1'); // the current player moves to the first profile
  assert.equal(removeProfile(store, 'p1'), false); // the last profile stays
  assert.equal(addProfile(store, 'B', AVATARS[1]).id, 'p3');
  const again = loadProfiles(JSON.stringify(store));
  assert.deepEqual(again, store);
  for (let i = 0; i < 10; i++) addProfile(store, '', '?');
  assert.equal(store.list.length, MAX_PROFILES);
  assert.equal(addProfile(store, 'x', AVATARS[0]), null);
});

test('profiles: damaged data gives safe profiles', () => {
  assert.deepEqual(loadProfiles(null), newProfiles());
  assert.deepEqual(loadProfiles('{bad'), newProfiles());
  assert.deepEqual(loadProfiles('{"list":[]}'), newProfiles());
  const store = loadProfiles(JSON.stringify({
    current: 'p9',
    next: 1,
    list: [{ id: 'p4', name: 'x'.repeat(40), avatar: '💩' }, { id: 'p4', name: 'copy' }, { id: '../x', name: 'bad' }, null],
  }));
  assert.equal(store.list.length, 1);
  assert.equal(store.list[0].name.length, MAX_PROFILE_NAME);
  assert.equal(store.list[0].avatar, AVATARS[0]);
  assert.equal(store.current, 'p4');
  assert.equal(store.next, 5);
  editProfile(store, 'p4', '   ', AVATARS[3]);
  assert.equal(store.list[0].name.length, MAX_PROFILE_NAME); // an empty name keeps the old name
  assert.equal(store.list[0].avatar, AVATARS[3]);
});

test('practice: the week starts on the selected day', () => {
  // 2026-12-13 is a Sunday.
  assert.equal(weekStart('2026-12-13', 0), '2026-12-13');
  assert.equal(weekStart('2026-12-13', 1), '2026-12-07');
  assert.equal(weekStart('2026-12-16', 3), '2026-12-16');
  assert.equal(weekStart('2026-12-15', 3), '2026-12-09');
  assert.equal(addDays('2026-12-30', 3), '2027-01-02');
  assert.equal(dayName(3, 0), 'Wednesday');
  assert.equal(dayName(3, 6), 'Tuesday');
  assert.equal(practiceKey('p1'), 'piano-sight-reader.practice');
  assert.equal(practiceKey('p2'), 'piano-sight-reader.practice.p2');
});

test('practice: the schedule gives each focus piece to each day, and one review piece', () => {
  const p = newPractice();
  const a = addPiece(p, '  Minuet 1 ');
  const b = addPiece(p, 'Gavotte');
  const c = addPiece(p, 'Twinkle');
  const d = addPiece(p, 'New piece');
  assert.equal(addPiece(p, '   '), null);
  assert.equal(a.title, 'Minuet 1');
  a.can.rh = true; // focus, the left hand is missing
  c.can.both = true; // a review piece
  b.can.lh = true; // a review piece
  const week = getWeek(p, '2026-12-07');
  toggleFocus(week, a.id);
  toggleFocus(week, d.id);
  buildSchedule(p, week);
  assert.equal(week.days.length, 7);
  for (const items of week.days) assert.equal(items.length, 3);
  // Piece `a` needs only the left hand. Piece `d` needs the two hands in turn.
  assert.deepEqual(week.days.map((items) => items[0].part), ['lh', 'lh', 'lh', 'lh', 'lh', 'lh', 'lh']);
  assert.deepEqual(week.days.map((items) => items[1].part), ['lh', 'rh', 'lh', 'rh', 'lh', 'rh', 'lh']);
  // The review pieces take turns, each with the best part that the player can play.
  assert.deepEqual(week.days.slice(0, 3).map((items) => [items[2].piece, items[2].part]), [[b.id, 'lh'], [c.id, 'both'], [b.id, 'lh']]);
  a.can.lh = true;
  buildSchedule(p, week, [0, 2]);
  assert.deepEqual(week.days.map((items) => items.length), [3, 0, 3, 0, 0, 0, 0]);
  assert.equal(week.days[0][0].part, 'both'); // the two hands are known: hands together
});

test('practice: the progress counts complete sessions', () => {
  const p = newPractice();
  const a = addPiece(p, 'A');
  const b = addPiece(p, 'B');
  const week = getWeek(p, '2026-12-07');
  assert.deepEqual(weekProgress(week), { sessions: 0, sessionsDone: 0, items: 0, itemsDone: 0 });
  assert.equal(addItem(week, 0, a.id, 'lh'), true);
  assert.equal(addItem(week, 0, a.id, 'lh'), false); // the same item two times
  addItem(week, 0, b.id, 'both');
  addItem(week, 3, b.id, 'rh');
  week.days[0][0].done = true;
  assert.deepEqual(weekProgress(week), { sessions: 2, sessionsDone: 0, items: 3, itemsDone: 1 });
  week.days[0][1].done = true;
  assert.deepEqual(weekProgress(week), { sessions: 2, sessionsDone: 1, items: 3, itemsDone: 2 });
  toggleFocus(week, b.id);
  removePiece(p, b.id);
  assert.deepEqual(week.focus, []);
  assert.deepEqual(weekProgress(week), { sessions: 1, sessionsDone: 1, items: 1, itemsDone: 1 });
});

test('practice: stored data is read safely, and a new start day keeps the week', () => {
  assert.deepEqual(loadPractice(null), newPractice());
  assert.deepEqual(loadPractice('{bad'), newPractice());
  const p = newPractice();
  const a = addPiece(p, 'x'.repeat(80));
  assert.equal(a.title.length, MAX_TITLE);
  addItem(getWeek(p, weekStart('2026-12-13', 1)), 2, a.id, 'rh');
  assert.deepEqual(loadPractice(JSON.stringify(p)), p);
  const bad = JSON.parse(JSON.stringify(p));
  bad.startDay = 9;
  bad.pieces.push({ id: 'evil', title: 'x' }, { id: a.id, title: 'copy' });
  bad.weeks['2026-12-07'].days[1] = [{ piece: 's99', part: 'lh' }, { piece: a.id, part: 'feet' }];
  bad.weeks.nonsense = { days: [] };
  assert.deepEqual(loadPractice(JSON.stringify(bad)), p);
  setStartDay(p, 3, '2026-12-13'); // Sunday: the week moves from Monday 7 to Wednesday 9
  assert.deepEqual(Object.keys(p.weeks), ['2026-12-09']);
  assert.equal(p.weeks['2026-12-09'].days[2][0].part, 'rh');
  for (let i = 1; i <= 12; i++) getWeek(p, addDays('2026-12-09', 7 * i));
  assert.equal(Object.keys(p.weeks).length, 8); // only the last weeks stay
});

// A fake localStorage for the tests of the store.
class FakeStorage {
  constructor(data = {}) {
    this.map = new Map(Object.entries(data));
  }
  get length() {
    return this.map.size;
  }
  key(i) {
    return [...this.map.keys()][i] ?? null;
  }
  getItem(key) {
    return this.map.has(key) ? this.map.get(key) : null;
  }
  setItem(key, value) {
    this.map.set(key, String(value));
  }
  removeItem(key) {
    this.map.delete(key);
  }
}

// The data of schema 1, exactly as the app stored it in December 2026.
// DO NOT CHANGE THESE STRINGS. They are data that is on the devices of users.
const SCHEMA_1 = {
  'piano-sight-reader.settings': '{"anyOctave":true,"sensitivity":7,"names":"uk","keyboard":true,"metronome":"tock","debugRecording":false,"autoFlip":false,"theme":"dark","accent":"blue"}',
  'piano-sight-reader.profiles': '{"current":"p2","next":3,"list":[{"id":"p1","name":"Player 1","avatar":"🦕"},{"id":"p2","name":"Mia","avatar":"🦄"}]}',
  'piano-sight-reader.save': '{"version":1,"mode":"timing","levels":{"key":{"unlocked":4,"current":3},"timing":{"unlocked":2,"current":2}},"done":{"key":false,"timing":false},"stats":{"key":{"correct":40,"incorrect":5},"timing":{"correct":9,"incorrect":2},"streak":3,"bestStreak":12,"notes":{"C4":{"c":10,"i":1}},"lengths":{"1":{"c":4,"i":0}},"days":["2026-12-12","2026-12-13"],"exactHolds":1,"levelsCompleted":4,"perfectLevels":1},"songs":{"twinkle":{"stars":2,"plays":1}},"recap":{"last":"2026-12-13","streak":2,"total":2},"achievements":{"first-note":"2026-12-12"}}',
  'piano-sight-reader.save.p2': '{"version":1,"mode":"key","levels":{"key":{"unlocked":2,"current":2},"timing":{"unlocked":1,"current":1}},"done":{"key":false,"timing":false},"stats":{"key":{"correct":11,"incorrect":0},"timing":{"correct":0,"incorrect":0},"streak":11,"bestStreak":11,"notes":{},"lengths":{},"days":["2026-12-13"],"exactHolds":0,"levelsCompleted":1,"perfectLevels":1},"songs":{},"recap":{"last":null,"streak":0,"total":0},"achievements":{}}',
  'piano-sight-reader.spinners': '[{"id":"sp1","name":"Warm up","sections":[{"label":"Scales","color":"#f25c54"},{"label":"Twinkle","color":"#3d9be0"},{"label":"Bow","color":"#43aa8b"}]}]',
  'piano-sight-reader.echo': '{"swap":true,"best":6}',
  'piano-sight-reader.practice': '{"startDay":3,"nextId":3,"pieces":[{"id":"s1","title":"Minuet 1","can":{"lh":false,"rh":true,"both":false}},{"id":"s2","title":"Gavotte","can":{"lh":true,"rh":true,"both":true}}],"weeks":{"2026-12-09":{"focus":["s1"],"days":[[{"piece":"s1","part":"lh","done":true},{"piece":"s2","part":"both","done":false}],[],[],[],[],[],[]]}}}',
};

test('store: the stored formats of schema 1 still load', () => {
  // If this test fails, a loader dropped data of an older version.
  // Correct the loader, or add a function to MIGRATIONS in store.js. Do not change SCHEMA_1.
  const storage = new FakeStorage(SCHEMA_1);
  const state = prepareStore(storage);
  assert.equal(state.to, SCHEMA);
  assert.deepEqual(state.damaged, []);
  const get = (name) => storage.getItem(PREFIX + name);

  const profiles = loadProfiles(get('profiles'));
  assert.deepEqual(profiles.list.map((p) => [p.id, p.name, p.avatar]), [['p1', 'Player 1', '🦕'], ['p2', 'Mia', '🦄']]);
  assert.equal(profiles.current, 'p2');

  const save = loadSave(storage.getItem(saveKey('p1')));
  assert.deepEqual(save.levels, { key: { unlocked: 4, current: 3 }, timing: { unlocked: 2, current: 2 } });
  assert.deepEqual([save.stats.key.correct, save.stats.bestStreak, save.stats.notes.C4.c, save.stats.days.length], [40, 12, 10, 2]);
  assert.deepEqual(save.recap, { last: '2026-12-13', streak: 2, total: 2 });
  assert.deepEqual(save.achievements, { 'first-note': '2026-12-12' });
  assert.deepEqual(save.songs, { twinkle: { stars: 2, plays: 1 } });
  assert.equal(loadSave(storage.getItem(saveKey('p2'))).stats.key.correct, 11);

  const spinners = loadSpinners(get('spinners'));
  assert.equal(spinners.length, 1);
  assert.deepEqual([spinners[0].name, spinners[0].sections.length, spinners[0].sections[1].label, spinners[0].sections[1].color], ['Warm up', 3, 'Twinkle', '#3d9be0']);

  assert.deepEqual(loadEcho(get('echo')), { swap: true, best: 6 });

  const practice = loadPractice(storage.getItem(practiceKey('p1')));
  assert.deepEqual(practice, JSON.parse(SCHEMA_1['piano-sight-reader.practice']));

  const settings = JSON.parse(get('settings'));
  assert.deepEqual([settings.theme, settings.accent, settings.sensitivity, settings.autoFlip, settings.metronome], ['dark', 'blue', 7, false, 'tock']);
});

test('store: a migration changes the data and keeps a copy of the old data', () => {
  const storage = new FakeStorage({ [PREFIX + 'echo']: '{"best":3}', [PREFIX + 'old']: '"x"', other: 'not ours' });
  // Data with no meta key is schema 1. With no migrations, nothing changes.
  assert.deepEqual(prepareStore(storage, [], '2026-12-14'), { status: 'ok', from: 1, to: 1, damaged: [] });
  assert.equal(storage.getItem(META_KEY), '{"schema":1,"day":"2026-12-14"}');
  const before = snapshot(storage);
  assert.deepEqual(Object.keys(before), [PREFIX + 'echo', PREFIX + 'old']); // no meta key, no other keys

  const migrations = [
    (data) => {
      data[PREFIX + 'new'] = data[PREFIX + 'old'];
      delete data[PREFIX + 'old'];
    },
    (data) => {
      data[PREFIX + 'echo'] = JSON.stringify({ ...JSON.parse(data[PREFIX + 'echo']), swap: true });
    },
  ];
  const state = prepareStore(storage, migrations, '2026-12-15');
  assert.deepEqual([state.status, state.from, state.to], ['migrated', 1, 3]);
  assert.deepEqual(snapshot(storage), { [PREFIX + 'echo']: '{"best":3,"swap":true}', [PREFIX + 'new']: '"x"' });
  assert.deepEqual(JSON.parse(storage.getItem(PREFIX + 'backup.migration')), { schema: 1, day: '2026-12-15', data: before });
  assert.equal(storage.getItem('other'), 'not ours');
  assert.equal(prepareStore(storage, migrations).status, 'ok'); // the migrations run one time only

  // An old page with data from a newer version does not change the data.
  const copy = new Map(storage.map);
  assert.equal(prepareStore(storage, []).status, 'newer');
  assert.deepEqual(storage.map, copy);

  // A migration that fails does not change the data.
  const bad = new FakeStorage({ [PREFIX + 'echo']: '{"best":3}' });
  const fail = prepareStore(bad, [() => { throw new Error('bug'); }]);
  assert.equal(fail.status, 'failed');
  assert.deepEqual(bad.map, new Map([[PREFIX + 'echo', '{"best":3}']]));
});

test('store: damaged data gets a copy, and a backup file restores all data', () => {
  const damaged = new FakeStorage({ [PREFIX + 'spinners']: '[{"id":"sp1"', [PREFIX + 'echo']: '{"best":2}' });
  assert.deepEqual(prepareStore(damaged).damaged, [PREFIX + 'spinners']);
  assert.equal(damaged.getItem(PREFIX + 'damaged.spinners'), '[{"id":"sp1"');

  const tablet = new FakeStorage(SCHEMA_1);
  prepareStore(tablet);
  const file = JSON.parse(JSON.stringify(exportBackup(tablet, '2026-12-14T10:00:00.000Z')));
  assert.deepEqual([file.app, file.format, file.schema, file.exported], ['pianosaur', 1, SCHEMA, '2026-12-14T10:00:00.000Z']);
  assert.deepEqual(file.data, SCHEMA_1);

  const phone = new FakeStorage({ [PREFIX + 'echo']: '{"best":1}', [PREFIX + 'save.p7']: '{"version":1}', other: 'stays' });
  assert.deepEqual(importBackup(phone, file), { ok: true, keys: 7 });
  assert.deepEqual(snapshot(phone), SCHEMA_1); // the old keys of the phone are gone
  assert.equal(phone.getItem('other'), 'stays');
  assert.equal(JSON.parse(phone.getItem(PREFIX + 'backup.restore')).data[PREFIX + 'echo'], '{"best":1}');

  for (const wrong of [null, {}, { app: 'pianosaur', format: 1, schema: 1, data: {} }, { app: 'x', format: 1, schema: 1, data: SCHEMA_1 }]) {
    assert.equal(importBackup(new FakeStorage(), wrong).ok, false);
  }
  assert.match(importBackup(new FakeStorage(), { ...file, schema: SCHEMA + 1 }).error, /newer version/);
  // Keys that are not from the app, and internal keys, do not go into the storage.
  const mixed = new FakeStorage();
  importBackup(mixed, { ...file, data: { evil: '1', [META_KEY]: '{"schema":99}', [PREFIX + 'echo']: '{"best":4}', [PREFIX + 'n']: 5 } });
  assert.deepEqual(snapshot(mixed), { [PREFIX + 'echo']: '{"best":4}' });
  assert.equal(mixed.getItem('evil'), null);
  assert.equal(MIGRATIONS.length + 1, SCHEMA);
});

test('spectrum: each key has its own rows, and the loudest pitches of a chord are found', () => {
  const rate = 48000;
  const bins = rowBins(rate);
  const keys = SPEC_HIGH - SPEC_LOW + 1;
  assert.equal(bins.length, keys * 6);
  // The rows go from high to low. The rows of A4 (440 Hz) are near bin 440 / (48000 / 16384).
  assert.ok(bins[0] > bins[bins.length - 1]);
  const a4 = (SPEC_HIGH - 69) * 6 + 3;
  assert.ok(Math.abs(bins[a4] - (440 * SPEC_FFT) / rate) < 2.5);
  // Two adjacent low keys are in different bins, so the picture shows them apart.
  const c2 = (SPEC_HIGH - 36) * 6 + 3;
  assert.ok(bins[c2 - 6] - bins[c2] > 1);

  assert.deepEqual(levelColour(-200), [8, 6, 20]);
  assert.deepEqual(levelColour(0), [255, 255, 255]);
  assert.deepEqual([noteName(60), noteName(61), noteName(33)], ['C4', 'C#4', 'A1']);

  // A C major chord: C4, E4, G4, with a weaker overtone of C4 at C5, and noise at -90 dB.
  const db = new Float32Array(SPEC_FFT / 2).fill(-90);
  const put = (freq, level) => {
    const i = Math.round((freq * SPEC_FFT) / rate);
    db[i - 1] = level - 12;
    db[i] = level;
    db[i + 1] = level - 12;
  };
  put(261.63, -30);
  put(329.63, -34);
  put(392.0, -32);
  put(523.25, -45);
  put(4800, -20); // the metronome tick is out of the range of the keys
  assert.deepEqual(peakNotes(db, rate).map((p) => noteName(p.midi)), ['C4', 'E4', 'G4', 'C5']);
  assert.deepEqual(peakNotes(db, rate, SPEC_FFT, { range: 10 }).map((p) => p.midi), [60, 64, 67]);
  assert.deepEqual(peakNotes(db, rate, SPEC_FFT, { max: 2 }).map((p) => p.midi), [60, 67]);
  assert.deepEqual(peakNotes(new Float32Array(SPEC_FFT / 2).fill(-90), rate), []);
});

// Give frames to a calibrator: `ms` of sound with a level and a frequency, one frame each 40 ms.
function feedFor(cal, clock, ms, level, freq = null) {
  for (let t = 0; t < ms; t += 40) {
    cal.feed({ time: clock.now, level, freq });
    clock.now += 40;
  }
}

test('calibration: the threshold is between the room noise and a soft note', () => {
  const quiet = computeFloor(0.0004, 0.02);
  assert.equal(quiet.noisy, false);
  assert.ok(quiet.floor > 0.0004 * 2.5 && quiet.floor < 0.02 * 0.5);
  assert.deepEqual(computeFloor(0.01, 0.02), { floor: 0.01, noisy: true }); // a loud room: half of the soft note
  assert.equal(computeFloor(0, 0.0001).floor, 0.0008); // never below the lowest threshold

  // Without a calibration, the sensitivity setting gives the threshold, as before.
  assert.equal(effectiveFloor(null, 4), floorForSensitivity(4));
  const cal = { floor: 0.004 };
  assert.equal(effectiveFloor(cal, 6), 0.004); // 6 is no change
  assert.ok(effectiveFloor(cal, 8) < 0.004 && effectiveFloor(cal, 3) > 0.004);

  assert.deepEqual(centsOff(440), { midi: 69, cents: 0 });
  const low = centsOff(440 * Math.pow(2, -20 / 1200));
  assert.equal(low.midi, 69);
  assert.ok(Math.abs(low.cents + 20) < 1e-6);
  assert.deepEqual([tuningText(0), tuningText(-12), tuningText(7)], ['in tune', '12 cents low', '7 cents high']);
});

test('calibration: the steps measure the room, the level and the tuning', () => {
  const cal = new Calibrator();
  const clock = { now: 1000 };
  const flat = Math.pow(2, -15 / 1200); // a piano that is 15 cents low
  assert.deepEqual([cal.phase, cal.step, cal.steps], ['silence', 1, 6]);
  feedFor(cal, clock, SILENCE_MS + 80, 0.0005);
  assert.equal(cal.phase, 'soft');
  assert.ok(Math.abs(cal.noise - 0.0005) < 1e-9);
  feedFor(cal, clock, 400, 0.0005); // nothing occurs until a note starts
  assert.equal(cal.phase, 'soft');
  feedFor(cal, clock, 500, 0.02, 261.63 * flat);
  feedFor(cal, clock, 600, 0.001); // the note ends
  assert.equal(cal.phase, 'loud');
  feedFor(cal, clock, 1000, 0.15, 261.63 * flat); // a long note ends after the capture time
  assert.deepEqual([cal.phase, cal.tuneIndex, cal.step], ['tune', 0, 4]);
  feedFor(cal, clock, 400, 0.15, 261.63 * flat); // the same key still sounds: it is not a new note
  feedFor(cal, clock, 400, 0.0006);
  assert.equal(cal.tuneIndex, 0);

  feedFor(cal, clock, 800, 0.05, 293.66); // a D, not a C
  feedFor(cal, clock, 400, 0.0006);
  assert.equal(cal.tuneIndex, 0);
  assert.match(cal.message, /not a C/);
  for (const c of [130.81, 261.63, 523.25]) {
    feedFor(cal, clock, 800, 0.05, c * flat);
    feedFor(cal, clock, 400, 0.0006);
  }
  assert.equal(cal.phase, 'done');
  const result = cal.result('2026-12-14');
  assert.equal(result.cents, -15);
  assert.equal(result.noisy, false);
  assert.deepEqual([result.soft, result.loud, result.day], [0.02, 0.15, '2026-12-14']);
  assert.ok(result.floor > 0.00125 && result.floor < 0.01);
  assert.deepEqual(loadCalibration(JSON.stringify(result)), result);

  // The tuning steps are optional.
  const short = new Calibrator();
  feedFor(short, clock, SILENCE_MS + 80, 0.001);
  feedFor(short, clock, 500, 0.03, 262);
  feedFor(short, clock, 400, 0.001);
  feedFor(short, clock, 500, 0.01, 262); // the "loud" note is softer: the result puts the two in order
  feedFor(short, clock, 400, 0.001);
  assert.equal(short.phase, 'tune');
  short.skipTuning();
  assert.equal(short.phase, 'done');
  assert.deepEqual([short.result().cents, short.result().soft, short.result().loud], [0, 0.01, 0.03]);

  assert.equal(loadCalibration(null), null);
  assert.equal(loadCalibration('{"version":1,"floor":"x"}'), null);
  assert.equal(loadCalibration('{"version":1,"floor":0.004,"cents":300}').cents, 45);
});

test('calibration: the tuning moves the detected key, and a backup file leaves the calibration alone', () => {
  // A piano that is 40 cents low: its C#4 is nearer to the standard C4 than a piano key must be.
  const sr = 44100;
  const freq = 277.18 * Math.pow(2, -60 / 1200); // C#4 on a piano that is 60 cents low
  const buf = synth(freq, sr, [1, 0.5, 0.25], WINDOW);
  const plain = analyzeFrame(buf, sr, new NoteTracker({ rmsFloor: 0.001 }), 0);
  const tuned = analyzeFrame(buf, sr, new NoteTracker({ rmsFloor: 0.001 }), 0, -45);
  assert.equal(plain.midi, 60); // without the tuning, the app hears a C
  assert.equal(tuned.midi, 61); // with the tuning, the app hears the C sharp

  const storage = new FakeStorage({ ...SCHEMA_1, [PREFIX + 'calibration']: '{"version":1,"floor":0.004}' });
  assert.equal(exportBackup(storage).data[PREFIX + 'calibration'], undefined);
  importBackup(storage, exportBackup(new FakeStorage({ [PREFIX + 'echo']: '{"best":1}' })));
  assert.equal(storage.getItem(PREFIX + 'calibration'), '{"version":1,"floor":0.004}');
  assert.equal(storage.getItem(PREFIX + 'spinners'), null);
});
