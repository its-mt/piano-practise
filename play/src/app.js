import { storeState } from './boot.js'; // keep this import first: it makes the stored data ready
import { SCHEMA, exportBackup, importBackup } from './store.js';
import { analyzeFrame, WINDOW, FRAME_MS } from './listen.js';
import { detectPitch, rms } from './pitch.js';
import { CALIBRATION_KEY, TUNE_NOTES, Calibrator, loadCalibration, effectiveFloor, tuningText } from './calibration.js';
import { encodeWav } from './wav.js';
import {
  midiName,
  pickTarget,
  isMatch,
  judgeHold,
  holdTolerance,
  judgeInterval,
  PATTERN_TOLERANCE,
} from './notes.js';
import { NAME_SYSTEMS, DEFAULT_SYSTEM, lengthName, levelDesc } from './names.js';
import { NoteTracker } from './tracker.js';
import { renderCard, CARD_VIEWBOX } from './staff.js';
import { confetti } from './confetti.js';
import { LEVELS, GOAL } from './levels.js';
import { SONGS, songStars } from './songs.js';
import { renderSong } from './songstaff.js';
import { buildRecap, recordRecap, recapStreak } from './recap.js';
import { initSpinners, renderSpinnerList, leaveSpinner } from './spinnerui.js';
import { SPINNERS_KEY, loadSpinners } from './spinner.js';
import { createPixelScene as createScene } from './pixelscene.js'; // the 8-bit scene; scene.js has the SVG scene
import { initEcho, startEcho, leaveEcho, echoNote } from './echoui.js';
import { ECHO_KEY, loadEcho } from './echo.js';
import { PROFILES_KEY, loadProfiles, saveKey, currentProfile } from './profiles.js';
import { initProfiles, renderProfileList } from './profilesui.js';
import { SPEC_FFT, createSpectrogram, peakNotes, noteName } from './spectrum.js';
import { initPractice, renderPractice, practiceSummary } from './practiceui.js';
import {
  ACHIEVEMENTS,
  newSave,
  loadSave,
  recordAnswer,
  recordSong,
  completeLevel,
  unlockAchievements,
  accuracy,
  weakestNotes,
} from './progress.js';

const $ = (id) => document.getElementById(id);
const SETTINGS_KEY = 'piano-sight-reader.settings';
const KEY_LOW = 36; // C2
const KEY_HIGH = 84; // C6
const SCREENS = ['home', 'levels', 'play', 'songs', 'song', 'settings', 'progress', 'spinners', 'spinner', 'spinneredit', 'echo', 'profiles', 'profileedit', 'practice', 'spectrum', 'calibrate'];
const MIC_SCREENS = ['play', 'song', 'echo', 'spectrum', 'calibrate']; // the microphone is on only in these screens
const MODE_NAMES = { key: 'Key', timing: 'Timing' };
const PRAISE = ['Good job!', 'Great!', 'Super!', 'Well done!', 'Yes!', 'Perfect!', 'Brilliant!'];

const ACCENTS = ['green', 'blue', 'purple', 'rose'];
const darkQuery = matchMedia('(prefers-color-scheme: dark)');

let stored = {};
try {
  stored = JSON.parse(localStorage.getItem(SETTINGS_KEY)) ?? {};
} catch {
  // damaged settings: use the defaults
}
const settings = {
  anyOctave: stored.anyOctave ?? false,
  sensitivity: stored.sensitivity ?? 6,
  names: NAME_SYSTEMS[stored.names] ? stored.names : DEFAULT_SYSTEM,
  keyboard: stored.keyboard ?? false,
  metronome: ['tick', 'tock', 'off'].includes(stored.metronome) ? stored.metronome : 'tick',
  debugRecording: stored.debugRecording ?? false,
  autoFlip: stored.autoFlip ?? true,
  theme: ['light', 'dark', 'system'].includes(stored.theme) ? stored.theme : 'light',
  accent: ACCENTS.includes(stored.accent) ? stored.accent : 'green',
};
// Each player has a profile with their own progress. Settings and spinners are for all players.
const profiles = loadProfiles(localStorage.getItem(PROFILES_KEY));
let save = loadSave(localStorage.getItem(saveKey(profiles.current)));

let screen = 'home';
let streak = 0; // correct answers in sequence, in this visit
let points = 0; // points in the current level
let levelErrors = 0; // incorrect answers since the level started
let target = null;
let card = null; // the card element that shows the target
let locked = false; // true during the short pause after a correct answer
let waiting = false; // true while a correct card waits for a click (auto-flip is off)
let stateTimer = null;
let hold = null; // { start, timer } while the user holds the key
let pattern = null; // { times, timer } while the user plays a rhythm pattern
let ignoreUntil = 0; // ignore keys until this time, after an incorrect pattern
// The daily recap in progress, or null: { cards, index, firstTry, cardErrors }
let recap = null;
// The dinosaur scenes: one behind the cards and one behind the staff of a song.
let scene = null;
let songScene = null;
// On the flashcards, the hero of the scene only moves forward. There is no way to lose.
// The hero starts at this danger and arrives at 0 when the level is complete.
const SCENE_START = 0.6;
let reached = 0; // the largest part of the level that the player completed, 0 to 1
// For tests: `?story=<name>` in the address selects one story of the scene.
const forcedStory = new URLSearchParams(location.search).get('story');
const recapCard = () => recap.cards[recap.index];

// In a recap, each card has its own mode and level.
const mode = () => (recap ? recapCard().kind : save.mode);
const levelNo = () => (recap ? recapCard().levelNo : save.levels[mode()].current);
const level = () => LEVELS[mode()][levelNo() - 1];
const desc = (lv = level()) => levelDesc(lv, settings.names);
const scoresPitch = () => mode() === 'key' || !!level().pitch;
const scoresLength = () => mode() === 'timing';
const today = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD
const persist = () => localStorage.setItem(saveKey(profiles.current), JSON.stringify(save));
// The theme and the accent colour are CSS attributes of the <html> element.
function applyAppearance() {
  const dark = settings.theme === 'dark' || (settings.theme === 'system' && darkQuery.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.dataset.accent = settings.accent;
}
darkQuery.addEventListener('change', applyAppearance);
applyAppearance();
const saveSettings = () => localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));

// ---------- Screens ----------

function show(name) {
  if (screen === 'play' && name !== 'play') leavePlay();
  if (screen === 'song' && name !== 'song') leaveSong();
  if (screen === 'echo' && name !== 'echo') {
    stopMic();
    leaveEcho();
  }
  if (screen === 'spectrum' && name !== 'spectrum') stopMic();
  if (screen === 'calibrate' && name !== 'calibrate') stopMic();
  if (name === 'settings') renderCalibration();
  if (screen === 'spinner' && name !== 'spinner' && name !== 'spinneredit') leaveSpinner();
  screen = name;
  for (const s of SCREENS) $('screen-' + s).hidden = s !== name;
  if (name === 'home') renderHome();
  if (name === 'levels') renderLevels();
  if (name === 'songs') renderSongs();
  if (name === 'spinners') renderSpinnerList();
  if (name === 'profiles') renderProfileList();
  if (name === 'practice') renderPractice();
  if (name === 'progress') renderProgress();
  scrollTo(0, 0);
}

function renderHome() {
  const player = currentProfile(profiles);
  $('profileAvatar').textContent = player.avatar;
  $('profileName').textContent = player.name;
  for (const m of ['key', 'timing']) {
    const count = LEVELS[m].length;
    $(m + 'Progress').textContent = save.done[m]
      ? `All ${count} levels complete`
      : `Level ${save.levels[m].unlocked} of ${count}`;
  }
  const days = recapStreak(save, today());
  $('recapProgress').textContent =
    (save.recap.last === today() ? '✓ Done today' : 'Not done today') +
    (days > 1 ? ` · ${days} days in a row` : '');
  const echoBest = loadEcho(localStorage.getItem(ECHO_KEY)).best;
  $('echoProgress').textContent = echoBest ? `Best rally: ${echoBest}` : '2 players';
  const spinnerCount = loadSpinners(localStorage.getItem(SPINNERS_KEY)).length;
  $('spinnerProgress').textContent = spinnerCount === 1 ? '1 spinner saved' : `${spinnerCount} spinners saved`;
  $('practiceProgress').textContent = practiceSummary();
  $('achCount').textContent = Object.keys(save.achievements).length;
}

function renderLevels() {
  const lv = save.levels[mode()];
  const count = LEVELS[mode()].length;
  $('levelsTitle').textContent = `${MODE_NAMES[mode()]} levels`;
  $('levelGrid').innerHTML = LEVELS[mode()]
    .map((l, i) => {
      const n = i + 1;
      const isDone = n < lv.unlocked || (n === count && save.done[mode()]);
      const isLocked = n > lv.unlocked;
      const state = isLocked ? '🔒 Locked' : isDone ? '✓ Complete' : '▶ Play';
      const cls = isDone ? 'done' : isLocked ? '' : 'current';
      return `<li><button class="leveltile ${cls}" data-level="${n}" ${isLocked ? 'disabled' : ''}>
        <span class="num">${n}</span>
        <span class="ldesc">${desc(l)}</span>
        <span class="lstate">${state}</span>
      </button></li>`;
    })
    .join('');
}

for (const btn of document.querySelectorAll('.modecard')) {
  btn.addEventListener('click', () => {
    if (btn.dataset.mode === 'practice') {
      show('practice');
      return;
    }
    if (btn.dataset.mode === 'echo') {
      enterEcho();
      return;
    }
    if (btn.dataset.mode === 'spinner') {
      show('spinners');
      return;
    }
    if (btn.dataset.mode === 'recap') {
      enterRecap();
      return;
    }
    save.mode = btn.dataset.mode;
    persist();
    show('levels');
  });
}
for (const btn of document.querySelectorAll('.back')) {
  // The play screen goes back to the home screen from a recap.
  btn.addEventListener('click', () => show(recap ? 'home' : btn.dataset.to));
}
$('toSettings').addEventListener('click', () => show('settings'));
$('toProfiles').addEventListener('click', () => show('profiles'));
$('toProgress').addEventListener('click', () => show('progress'));
$('levelGrid').addEventListener('click', (e) => {
  const tile = e.target.closest('.leveltile');
  if (tile && !tile.disabled) enterLevel(Number(tile.dataset.level));
});

// Go into a level. This also starts the microphone.
async function enterLevel(n) {
  save.levels[mode()].current = n;
  persist();
  show('play');
  mountMicPanel('play');
  startLevel();
  await startMic();
}

// Go into the daily recap. This also starts the microphone.
async function enterRecap() {
  recap = { cards: buildRecap(save), index: -1, firstTry: 0, cardErrors: 0 };
  showScene();
  points = 0;
  levelErrors = 0;
  show('play');
  mountMicPanel('play');
  clearTimeout(stateTimer);
  setFeedback('');
  nextTarget();
  await startMic();
}

// Go into the Echo game. This also starts the microphone.
async function enterEcho() {
  show('echo');
  mountMicPanel('echo');
  startEcho();
  await startMic();
}

// ---------- Spectrogram (debug) ----------

let spectro = null;
let specPaused = false;
let specLast = 0;

// Go into the spectrogram screen. This also starts the microphone.
async function enterSpectrum() {
  show('spectrum');
  mountMicPanel('spectrum');
  spectro ??= createSpectrogram($('specCanvas'), $('specKeys'));
  specPaused = false;
  $('specPause').textContent = 'Pause';
  requestAnimationFrame(spectrumFrame);
  await startMic();
}

function spectrumFrame(now) {
  if (screen !== 'spectrum') return;
  requestAnimationFrame(spectrumFrame);
  if (!audio || specPaused || now - specLast < FRAME_MS) return;
  specLast = now;
  audio.spec.getFloatFrequencyData(audio.specBuf);
  const rate = audio.ctx.sampleRate;
  spectro.column(audio.specBuf, rate, tracker.holding ? tracker.heldMidi : null);
  const peaks = peakNotes(audio.specBuf, rate);
  $('specPeaks').textContent = 'Loudest pitches: ' + (peaks.map((p) => noteName(p.midi)).join('  ') || '–');
}

$('toSpectrum').addEventListener('click', enterSpectrum);
$('specPause').addEventListener('click', () => {
  specPaused = !specPaused;
  $('specPause').textContent = specPaused ? 'Continue' : 'Pause';
});

// Leave the play screen. This also stops the microphone.
function leavePlay() {
  recap = null;
  scene?.stop();
  stopMic();
  clearTimeout(stateTimer);
  stopMetronome();
  cancelHold();
  cancelPattern();
  hideOverlay();
  setWaiting(false);
  target = null;
  card = null;
  $('slot').innerHTML = '';
}

// Move the microphone panel (status, error and keyboard) into a screen.
function mountMicPanel(name) {
  $('screen-' + name).append($('micPanel'));
  // An SVG element has no `hidden` property, only the attribute.
  $('keyboard').toggleAttribute('hidden', !settings.keyboard);
}

// ---------- Flashcards ----------

function dealCard() {
  const slot = $('slot');
  slot.innerHTML = '';
  card = document.createElement('div');
  card.className = 'card deal';
  card.innerHTML = `
    <div class="face rear"></div>
    <div class="face front">
      <span class="corner tl">♪</span>
      <span class="corner br">♪</span>
      <svg viewBox="${CARD_VIEWBOX}" role="img" aria-label="The note to play"></svg>
    </div>`;
  slot.append(card);
  setCardState('idle');
  // The card starts on the pile. Then it moves to the left and turns over.
  card.getBoundingClientRect();
  card.classList.remove('deal');
}

function setCardState(state) {
  if (card && target) renderCard(card.querySelector('svg'), target, state);
}

function restartAnimation(el, cls) {
  el.classList.remove(cls);
  el.getBoundingClientRect();
  el.classList.add(cls);
}

function cardCenter() {
  const r = $('slot').getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

// ---------- Game ----------

function nextTarget() {
  cancelHold();
  cancelPattern();
  locked = false;
  if (recap) {
    recap.index++;
    recap.cardErrors = 0;
    target = recapCard().target;
    renderPlay(); // the mode, the hint and the metronome can change with each card
  } else {
    target = pickTarget(level(), target);
  }
  dealCard();
}

function setFeedback(text, cls = '') {
  const el = $('feedback');
  el.textContent = text || ' ';
  el.className = 'feedback ' + cls;
}

function renderPlay() {
  if (recap) {
    const total = recap.cards.length;
    $('levelTitle').textContent = `Daily recap · Card ${recap.index + 1} of ${total}`;
    $('levelDesc').textContent = `${MODE_NAMES[mode()]}: ${desc()}`;
    $('progressFill').style.width = (100 * (recap.index + (locked ? 1 : 0))) / total + '%';
  } else {
    $('levelTitle').textContent = `${MODE_NAMES[mode()]} · Level ${levelNo()}`;
    $('levelDesc').textContent = desc();
    $('progressFill').style.width = (100 * points) / GOAL + '%';
  }
  document.querySelector('#screen-play .back').textContent = recap ? '‹ Home' : '‹ Levels';
  $('streakChip').textContent = `🔥 ${streak}`;
  let hint = !scoresLength()
    ? 'Read the note. Play it on your piano.'
    : scoresPitch()
      ? 'Play the note. Hold it for its length.'
      : 'Play any key. Hold it for the length of the note.';
  if (scoresLength()) hint += ' One beat is one tick of the metronome.';
  if (level().lengths?.some((b) => b < 1)) hint += ' Tap the notes with a beam in one beat.';
  $('hint').textContent = hint;
  $('metro').hidden = !scoresLength();
  if (scoresLength()) $('bpmText').textContent = `${level().bpm} beats per minute`;
  setMetronome(scoresLength() ? level().bpm : 0);
}

function showScene() {
  $('stage').classList.add('withscene');
  $('sceneBg').hidden = false;
  scene ??= createScene($('sceneBg'));
  reached = 0;
  scene.reset(forcedStory, SCENE_START);
  scene.start();
}

// Start the current level: new card, no points.
function startLevel() {
  hideOverlay();
  showScene();
  clearTimeout(stateTimer);
  points = 0;
  levelErrors = 0;
  setFeedback('');
  renderPlay();
  nextTarget();
}

function afterAnswer() {
  const unlocked = unlockAchievements(save, today());
  if (unlocked.length) {
    showToast(unlocked.map((a) => `⭐ Achievement: ${a.title}`).join('\n'));
    confetti($('confetti'), { count: 60, y: innerHeight - 80, power: 14 });
  }
  persist();
  renderPlay();
}

/** @param {object} answer the fields `note`, `beats`, `holdError` for the stats */
function succeed(text, answer) {
  streak++;
  recordAnswer(save, { ...answer, mode: mode(), ok: true, day: today() });
  locked = true;
  setCardState('correct');
  card.classList.remove('shake');
  restartAnimation(card, 'win');
  $('praise').textContent = PRAISE[Math.floor(Math.random() * PRAISE.length)];
  restartAnimation($('praise'), 'show');
  restartAnimation($('streakChip'), 'bump');
  confetti($('confetti'), { count: 16, ...cardCenter(), power: 7 });

  let pause = scoresLength() ? 1300 : 900;
  if (recap) {
    if (recap.cardErrors === 0) recap.firstTry++;
  } else points++;
  moveScene();
  if (recap && recap.index === recap.cards.length - 1) {
    finishRecap(text);
    return;
  }
  if (points >= GOAL) {
    finishLevel(text);
    return;
  }
  if (settings.autoFlip) {
    setFeedback(text, 'correct');
    stateTimer = setTimeout(flipToNext, pause);
  } else {
    // The card stays until the player clicks the pile.
    setFeedback(`${text}. Click the pile for the next card.`, 'correct');
    setWaiting(true);
  }
  afterAnswer();
}

// Move the hero of the scene forward. A wrong answer never moves the hero back.
function moveScene() {
  const done = recap ? (recap.index + 1) / recap.cards.length : points / GOAL;
  reached = Math.max(reached, Math.min(1, done));
  scene?.correct(0);
  scene?.set(SCENE_START * (1 - reached));
}

// The level is complete. The popup stays until the player selects the next level or leaves.
function finishLevel(text) {
  const perfect = levelErrors === 0;
  const doneNo = levelNo();
  const { finishedAll } = completeLevel(save, mode(), perfect);
  const leave = () => show('levels');
  const title = perfect ? '🌟 Perfect level!' : '🎉 Well done!';
  if (finishedAll) {
    showOverlay('🏆 You did it!', `You completed all ${MODE_NAMES[mode()]} levels.`, [['Done', leave]]);
  } else {
    showOverlay(title, `You completed level ${doneNo}. Next is level ${levelNo()}: ${desc()}`, [
      ['Next level ›', startLevel],
      ['Leave', leave],
    ]);
  }
  confetti($('confetti'), { count: 180, power: 16 });
  scene?.celebrate();
  setFeedback(text, 'correct');
  afterAnswer();
  stopMetronome(); // no ticks while the popup shows
}

// The last card of the recap is correct. The popup stays until the player leaves.
function finishRecap(text) {
  const total = recap.cards.length;
  const first = recap.firstTry;
  recordRecap(save, today());
  const days = recapStreak(save, today());
  showOverlay(
    first === total ? '🌟 Perfect recap!' : '🎉 Recap complete!',
    `${first} of ${total} cards correct at the first try.` + (days > 1 ? ` ${days} days in a row!` : ''),
    [['Done', () => show('home')]],
  );
  confetti($('confetti'), { count: 180, power: 16 });
  scene?.celebrate();
  setFeedback(text, 'correct');
  afterAnswer();
  stopMetronome();
}

// Remove the current card, then deal the next card.
function flipToNext() {
  clearTimeout(stateTimer);
  setWaiting(false);
  hideOverlay();
  card?.classList.add('gone');
  stateTimer = setTimeout(() => {
    setFeedback('');
    nextTarget();
  }, 280);
}

function setWaiting(on) {
  waiting = on;
  const pile = $('pile');
  pile.disabled = !on;
  pile.classList.toggle('ready', on);
}

$('pile').addEventListener('click', () => {
  if (waiting) flipToNext();
});
// The Space key and the Enter key also give the next card.
window.addEventListener('keydown', (e) => {
  if (!waiting || screen !== 'play' || (e.key !== ' ' && e.key !== 'Enter')) return;
  if (e.target.closest?.('button, a, input, select')) return;
  e.preventDefault();
  flipToNext();
});

function fail(text, answer) {
  cancelPattern();
  streak = 0;
  recordAnswer(save, { ...answer, mode: mode(), ok: false, day: today() });
  if (recap) recap.cardErrors++;
  else {
    points = Math.max(0, points - 1);
    levelErrors++;
  }
  setCardState('wrong');
  scene?.wrong(0); // a reaction only: the danger does not come nearer
  restartAnimation(card, 'shake');
  setFeedback(text, 'wrong');
  stateTimer = setTimeout(() => setCardState('idle'), 600);
  afterAnswer();
}

function beatsBetween(start, end) {
  return ((end - start) / 1000) * (level().bpm / 60);
}

function cancelHold() {
  if (!hold) return;
  clearTimeout(hold.timer);
  hold = null;
}

// A key goes down. `time` is in milliseconds (performance.now()).
function handleOn(midi, time) {
  lightKey(midi);
  $('heard').textContent = midiName(midi);
  if (screen === 'song') {
    songNote(midi);
    return;
  }
  if (screen === 'echo') {
    echoNote(time);
    return;
  }
  if (locked || !target || time < ignoreUntil) return;
  cancelHold();
  clearTimeout(stateTimer);

  const note = scoresPitch() ? target.note.name : undefined;
  if (scoresPitch() && !isMatch(midi, target.note.midi, settings.anyOctave)) {
    fail(`You played ${midiName(midi)}. Try again.`, { note });
    return;
  }
  if (!scoresLength()) {
    succeed(`Correct: ${target.note.name}`, { note });
    return;
  }
  if (target.beats < 1) {
    patternStrike(time, note);
    return;
  }
  // Measure the hold time until the key goes up.
  setCardState('holding');
  setFeedback('Hold…');
  const start = time;
  // End the hold without a release when it is longer than the permitted time.
  const maxBeats = target.beats + holdTolerance(target.beats) + 0.02;
  const maxMs = (maxBeats * 60000) / level().bpm - (performance.now() - start);
  const timer = setTimeout(() => endHold(beatsBetween(start, performance.now())), maxMs);
  hold = { start, timer };
}

function cancelPattern() {
  if (!pattern) return;
  clearTimeout(pattern.timer);
  pattern = null;
}

// One strike of a rhythm pattern. The app scores the time between the strikes.
function patternStrike(time, note) {
  const count = Math.round(1 / target.beats);
  const answer = { note, beats: target.beats };
  const times = pattern ? pattern.times : [];
  cancelPattern();
  const patternFail = (text) => {
    ignoreUntil = performance.now() + 700; // the remaining strikes are not a new try
    fail(text, answer);
  };

  if (times.length) {
    const verdict = judgeInterval(beatsBetween(times[times.length - 1], time), target.beats);
    if (verdict !== 'ok') {
      patternFail(`Too ${verdict}. Play ${count} equal notes in one beat. Try again.`);
      return;
    }
  }
  times.push(time);
  if (times.length === count) {
    succeed(`Correct: ${lengthName(target.beats, settings.names)}`, answer);
    return;
  }
  setCardState('holding');
  setFeedback(`${times.length} of ${count}`);
  const waitMs = (target.beats * (1 + PATTERN_TOLERANCE) * 60000) / level().bpm + 120;
  const timer = setTimeout(
    () => patternFail(`Too slow: you played ${times.length} of ${count} notes. Try again.`),
    waitMs,
  );
  pattern = { times, timer };
}

// The key goes up.
function handleOff(time) {
  if (hold) endHold(beatsBetween(hold.start, time));
}

function endHold(beats) {
  cancelHold();
  const verdict = judgeHold(beats, target.beats);
  const held = beats.toFixed(1);
  const answer = {
    note: scoresPitch() ? target.note.name : undefined,
    beats: target.beats,
    holdError: Math.abs(beats - target.beats),
  };
  if (verdict === 'ok') {
    succeed(`Correct: ${lengthName(target.beats, settings.names)}, held for ${held} beats`, answer);
  } else {
    const unit = target.beats === 1 ? 'beat' : 'beats';
    fail(`Too ${verdict}: ${held} of ${target.beats} ${unit}. Try again.`, answer);
  }
}

// ---------- Metronome ----------
// A flash and a short sound on each beat, in Timing mode.
//
// The microphone hears the sound of the metronome. Thus the default sound is a
// "tick" at 4800 Hz, and the microphone path has a low-pass filter that removes
// it (see startMic). The "tock" sound is in the range of the piano notes. It can
// start or end a note in the analysis, so it is for use with headphones.

const TICK_HZ = 4800;
let metro = null; // { bpm, timer, next }
let outCtx = null; // audio context for the metronome sound

function playBeatSound() {
  if (settings.metronome === 'off') return;
  outCtx ??= new AudioContext();
  if (outCtx.state === 'suspended') outCtx.resume();
  const t = outCtx.currentTime;
  const osc = outCtx.createOscillator();
  const gain = outCtx.createGain();
  if (settings.metronome === 'tock') {
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(900, t);
    osc.frequency.exponentialRampToValueAtTime(450, t + 0.06);
    gain.gain.setValueAtTime(0.6, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
  } else {
    osc.frequency.setValueAtTime(TICK_HZ, t);
    gain.gain.setValueAtTime(0.4, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
  }
  osc.connect(gain).connect(outCtx.destination);
  osc.start(t);
  osc.stop(t + 0.12);
}

function beat() {
  restartAnimation($('beatLight'), 'flash');
  restartAnimation($('slot'), 'beat');
  playBeatSound();
}

/** Start the metronome at `bpm`, or stop it if `bpm` is 0. */
function setMetronome(bpm) {
  if ((metro?.bpm ?? 0) === bpm) return;
  stopMetronome();
  if (!bpm) return;
  const period = 60000 / bpm;
  metro = { bpm, next: performance.now() + period, timer: null };
  const loop = () => {
    beat();
    // Schedule from the planned time, so that timer errors do not add up.
    metro.next += period;
    metro.timer = setTimeout(loop, Math.max(0, metro.next - performance.now()));
  };
  metro.timer = setTimeout(loop, period);
}

function stopMetronome() {
  if (!metro) return;
  clearTimeout(metro.timer);
  metro = null;
}

// ---------- Songs ----------
// The player plays the melody note by note. The app waits for each correct
// note: it does not score the rhythm. Each correct note moves the dinosaur
// away from the lava. Each incorrect note lets the lava come nearer.

const LAVA_STEP_BACK = 0.34; // part of the gap that one incorrect note removes
const LAVA_STEP_AWAY = 0.17; // part of the gap that one correct note gives back

let song = null;
let songLayout = null; // { xs, width } from renderSong
let songIndex = 0; // index of the note to play
let songErrors = 0;
let lavaGap = 1; // 1 = the lava is far away, 0 = the lava touches the dinosaur
let songBusy = false; // true while a win or lose panel shows
let songTimer = null;

function starText(stars) {
  return '⭐'.repeat(stars) + '☆'.repeat(3 - stars);
}

function renderSongs() {
  $('songGrid').innerHTML = SONGS.map((s, i) => {
    const row = save.songs[s.id];
    return `<li><button class="leveltile ${row ? 'done' : 'current'}" data-song="${s.id}">
      <span class="num">${i + 1}</span>
      <span class="ldesc">${s.title}</span>
      <span class="lstate">${row ? `<span class="stars">${starText(row.stars)}</span>` : `▶ ${s.notes.length} notes`}</span>
    </button></li>`;
  }).join('');
}

$('songGrid').addEventListener('click', (e) => {
  const tile = e.target.closest('.leveltile');
  if (tile) enterSong(tile.dataset.song);
});

// Go into a song. This also starts the microphone.
async function enterSong(id) {
  song = SONGS.find((s) => s.id === id);
  show('song');
  mountMicPanel('song');
  startSong();
  await startMic();
}

function startSong() {
  clearTimeout(songTimer);
  hideOverlay();
  songIndex = 0;
  songErrors = 0;
  lavaGap = 1;
  songBusy = false;
  $('songTitle').textContent = song.title;
  $('songFeedback').textContent = '\u00a0';
  $('songFeedback').className = 'feedback';
  songLayout = renderSong($('songStaff'), song);
  $('songStaff').style.width = songLayout.width + 'px'; // 1 unit of the viewBox = 1 pixel
  songScene ??= createScene($('songSceneBg'));
  songScene.reset(forcedStory);
  songScene.start();
  updateSong();
}

function leaveSong() {
  songScene?.stop();
  stopMic();
  clearTimeout(songTimer);
  hideOverlay();
  song = null;
}

function updateSong() {
  const total = song.notes.length;
  $('songCount').textContent = `${song.credit} · ${songIndex} of ${total} notes`;
  for (const g of $('songStaff').querySelectorAll('.snote')) {
    const i = Number(g.dataset.i);
    g.classList.toggle('done', i < songIndex);
    g.classList.toggle('current', i === songIndex);
  }
  // Keep the current note at approximately one third of the visible width.
  const visible = $('songScroll').clientWidth;
  const x = songLayout.xs[Math.min(songIndex, total - 1)];
  const shift = Math.max(0, Math.min(songLayout.width - visible, x - visible * 0.33));
  $('songStaff').style.translate = `${-shift}px 0`;
  // The scene shows the gap: no danger with a full gap, and the lava covers the dinosaur with no gap.
  songScene.set(lavaGap <= 0.01 ? 1.05 : 0.8 * (1 - lavaGap));
}

function songNote(midi) {
  if (!song || songBusy) return;
  const note = song.notes[songIndex];
  const feedback = $('songFeedback');
  if (isMatch(midi, note.midi, settings.anyOctave)) {
    songIndex++;
    lavaGap = Math.min(1, lavaGap + LAVA_STEP_AWAY);
    feedback.textContent = '\u00a0';
    songScene.correct(0);
    if (songIndex === song.notes.length) winSong();
  } else {
    songErrors++;
    lavaGap -= LAVA_STEP_BACK;
    feedback.textContent = `You played ${midiName(midi)}. Try again.`;
    feedback.className = 'feedback wrong';
    const g = $('songStaff').querySelector(`.snote[data-i="${songIndex}"]`);
    g.classList.add('wrong');
    setTimeout(() => g.classList.remove('wrong'), 500);
    songScene.wrong(0);
    if (lavaGap <= 0.01) loseSong();
  }
  updateSong();
}

function winSong() {
  songBusy = true;
  const stars = songStars(song.notes.length, songErrors);
  recordSong(save, song.id, stars, today());
  const unlocked = unlockAchievements(save, today());
  if (unlocked.length) showToast(unlocked.map((a) => `⭐ Achievement: ${a.title}`).join('\n'));
  persist();
  showOverlay(`🦖 Escaped! ${starText(stars)}`, songErrors ? `${songErrors} incorrect ${songErrors === 1 ? 'note' : 'notes'}` : 'No incorrect notes!');
  confetti($('confetti'), { count: 200, power: 16 });
  songScene.celebrate();
  songTimer = setTimeout(() => show('songs'), 3600);
}

function loseSong() {
  songBusy = true;
  showOverlay(songScene.loseText, 'Start again from the first note.');
  songTimer = setTimeout(startSong, 2600);
}

// ---------- Overlay and toast ----------

/**
 * @param {Array<[string, Function]>} [actions] buttons: label and function. The first button is the main one.
 *   Without actions, the code that shows the overlay also closes it.
 */
function showOverlay(title, text, actions = []) {
  $('overlayTitle').textContent = title;
  $('overlayText').textContent = text;
  const buttons = actions.map(([label, run], i) => {
    const btn = document.createElement('button');
    btn.className = i === 0 ? 'pill primary' : 'pill';
    btn.textContent = label;
    btn.addEventListener('click', run);
    return btn;
  });
  $('overlayBtns').replaceChildren(...buttons);
  $('overlayBtns').hidden = !buttons.length;
  $('overlay').hidden = false;
  buttons[0]?.focus();
}

function hideOverlay() {
  $('overlay').hidden = true;
  $('overlayBtns').replaceChildren();
}

let toastTimer = null;
function showToast(text) {
  const el = $('toast');
  el.textContent = text;
  el.hidden = true;
  el.getBoundingClientRect();
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.hidden = true), 3500);
}

// ---------- Stats and achievements screen ----------

function pct(c, i) {
  const a = accuracy(c, i);
  return a == null ? '–' : a + '%';
}

function renderProgress() {
  const s = save.stats;
  const total = s.key.correct + s.key.incorrect + s.timing.correct + s.timing.incorrect;
  const tile = (value, label) => `<div><b>${value}</b><small>${label}</small></div>`;
  const weak = weakestNotes(save);
  const lengths = [4, 3, 2, 1, 0.5, 0.25].filter((b) => s.lengths[b]);

  let html = '<h3>Stats</h3><div class="statgrid">';
  html += tile(total, 'Answers');
  html += tile(pct(s.key.correct + s.timing.correct, s.key.incorrect + s.timing.incorrect), 'Accuracy');
  html += tile(pct(s.key.correct, s.key.incorrect), 'Key accuracy');
  html += tile(pct(s.timing.correct, s.timing.incorrect), 'Timing accuracy');
  html += tile(s.bestStreak, 'Best streak');
  html += tile(s.days.length, 'Days of practice');
  html += tile(`${save.levels.key.unlocked} / ${LEVELS.key.length}`, 'Key level');
  html += tile(`${save.levels.timing.unlocked} / ${LEVELS.timing.length}`, 'Timing level');
  html += tile(`${Object.keys(save.songs).length} / ${SONGS.length}`, 'Songs complete');
  html += '</div>';

  html += '<h3>Notes to practice</h3>';
  html += weak.length
    ? '<ul class="plain">' +
      weak.map((n) => `<li><b>${n.name}</b>: ${n.accuracy}% (${n.correct} of ${n.total} correct)</li>`).join('') +
      '</ul>'
    : '<p class="muted">No weak notes found. A note shows here after 3 answers with 1 or more errors.</p>';

  html += '<h3>Note lengths</h3>';
  html += lengths.length
    ? '<ul class="plain">' +
      lengths
        .map((b) => {
          const { c, i } = s.lengths[b];
          return `<li><b>${lengthName(b, settings.names)}</b>: ${pct(c, i)} (${c} of ${c + i} correct)</li>`;
        })
        .join('') +
      '</ul>'
    : '<p class="muted">No answers in Timing mode.</p>';

  // Songs are not in the app now. Their achievements show only if the player has them.
  const songIds = ['first-song', 'three-stars', 'songbook'];
  const shownAch = ACHIEVEMENTS.filter((a) => !songIds.includes(a.id) || save.achievements[a.id]);
  const got = shownAch.filter((a) => save.achievements[a.id]).length;
  html += `<h3>Achievements (${got} of ${shownAch.length})</h3><ul class="achievements">`;
  for (const a of shownAch) {
    html += `<li class="${save.achievements[a.id] ? 'got' : ''}"><b>${a.title}</b><small>${a.desc}</small></li>`;
  }
  html += '</ul>';
  $('progressBody').innerHTML = html;
}

// ---------- Microphone ----------

let audio = null; // { ctx, stream, timer }
let micStarting = false;
const tracker = new NoteTracker();
// The calibration of this device, or null: the loudness threshold and the tuning of the piano.
let calibration = loadCalibration(localStorage.getItem(CALIBRATION_KEY));
let calibrator = null; // the calibration in progress

function applySensitivity() {
  tracker.rmsFloor = effectiveFloor(calibration, settings.sensitivity);
}

// Debug recording: the last 30 seconds of the sound that the analysis gets.
const CLIP_SECONDS = 30;
let clip = null; // { ring: Float32Array, pos, filled, sampleRate }

function startClip(ctx, source) {
  const ring = new Float32Array(ctx.sampleRate * CLIP_SECONDS);
  clip = { ring, pos: 0, filled: false, sampleRate: ctx.sampleRate };
  // A ScriptProcessorNode is deprecated, but it needs no second file and it
  // is sufficient for a debug tool. Its output is silence.
  const proc = ctx.createScriptProcessor(4096, 1, 1);
  proc.onaudioprocess = (e) => {
    const input = e.inputBuffer.getChannelData(0);
    for (let i = 0; i < input.length; i++) {
      ring[clip.pos] = input[i];
      clip.pos = (clip.pos + 1) % ring.length;
      if (clip.pos === 0) clip.filled = true;
    }
  };
  source.connect(proc).connect(ctx.destination);
}

$('saveClip').addEventListener('click', () => {
  if (!clip) return;
  const { ring, pos, filled, sampleRate } = clip;
  let samples = ring.slice(0, pos);
  if (filled) {
    // The ring is full: the oldest sample is at `pos`.
    samples = new Float32Array(ring.length);
    samples.set(ring.subarray(pos));
    samples.set(ring.subarray(0, pos), ring.length - pos);
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([encodeWav(samples, sampleRate)], { type: 'audio/wav' }));
  link.download = `piano-${new Date().toISOString().replace(/[:.]/g, '-')}.wav`;
  link.click();
  URL.revokeObjectURL(link.href);
});

function setMicStatus(state, text) {
  $('micDot').className = 'micdot ' + state;
  $('micStatus').textContent = text;
}

async function startMic() {
  if (audio || micStarting) return;
  micStarting = true;
  $('micError').hidden = true;
  setMicStatus('', 'Microphone starts…');
  let stream = null;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    const ctx = new AudioContext();
    await ctx.resume();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = WINDOW;
    // Two low-pass filters remove the metronome tick (4800 Hz) from the analysis.
    // The highest piano note in the app is C6 (1047 Hz), so the notes pass.
    const lowpass = [0, 1].map(() => {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 1800;
      return f;
    });
    const source = ctx.createMediaStreamSource(stream);
    source.connect(lowpass[0]).connect(lowpass[1]).connect(analyser);
    // The spectrogram gets the sound before the filters, with a longer window.
    const spec = ctx.createAnalyser();
    spec.fftSize = SPEC_FFT;
    spec.smoothingTimeConstant = 0;
    source.connect(spec);
    if (settings.debugRecording) {
      startClip(ctx, lowpass[1]);
      $('saveClip').hidden = false;
    }
    const buf = new Float32Array(analyser.fftSize);
    const timer = setInterval(() => micFrame(analyser, buf, ctx.sampleRate), FRAME_MS);
    audio = { ctx, stream, timer, spec, specBuf: new Float32Array(spec.frequencyBinCount) };
    setMicStatus('on', 'Listening');
  } catch (e) {
    stream?.getTracks().forEach((t) => t.stop());
    setMicStatus('err', 'Microphone off');
    // The calibration and the spectrogram need a real microphone.
    const needsMic = screen === 'calibrate' || screen === 'spectrum';
    $('micError').textContent = `The microphone did not start: ${e.message}. ` +
      (needsMic ? 'This screen needs the microphone.' : 'You can use the keyboard below.');
    $('micError').hidden = false;
    if (!needsMic) $('keyboard').removeAttribute('hidden');
  }
  micStarting = false;
  // The user left the screen while the microphone started.
  if (!MIC_SCREENS.includes(screen)) stopMic();
}

function micFrame(analyser, buf, sampleRate) {
  analyser.getFloatTimeDomainData(buf);
  if (screen === 'calibrate') {
    calibrationFrame(buf, sampleRate);
    return;
  }
  const { level: lv, events } = analyzeFrame(buf, sampleRate, tracker, performance.now(), calibration?.cents ?? 0);
  $('level').style.width = Math.min(100, lv * 800) + '%';
  for (const ev of events) {
    if (ev.type === 'on') handleOn(ev.midi, ev.time);
    else {
      console.debug(`note off (${ev.reason}), level ${lv.toFixed(4)}, floor ${tracker.rmsFloor.toFixed(4)}`);
      handleOff(ev.time);
    }
  }
}

function stopMic() {
  if (!audio) return;
  clearInterval(audio.timer);
  audio.stream.getTracks().forEach((t) => t.stop());
  audio.ctx.close();
  audio = null;
  clip = null;
  $('saveClip').hidden = true;
  $('level').style.width = '0';
  setMicStatus('', 'Microphone off');
}

// ---------- Calibration ----------

const CAL_PROMPTS = {
  silence: ['🤫 Stay silent', 'The app listens to the room for 2 seconds.'],
  soft: ['🎹 Play middle C softly', 'Play one key, as soft as you play in a lesson. Then let go.'],
  loud: ['🎹 Play middle C loudly', 'Play one key, as loud as you play in a lesson. Then let go.'],
};

// Go into the calibration screen. This also starts the microphone.
async function enterCalibrate() {
  show('calibrate');
  mountMicPanel('calibrate');
  $('keyboard').setAttribute('hidden', ''); // the on-screen keyboard cannot calibrate a microphone
  restartCalibration();
  await startMic();
}

function restartCalibration() {
  calibrator = new Calibrator();
  renderCalibrator();
}

// One frame of microphone sound for the calibration in progress.
function calibrationFrame(buf, sampleRate) {
  const level = rms(buf);
  $('level').style.width = Math.min(100, level * 800) + '%';
  if (!calibrator || calibrator.phase === 'done') return;
  const pitch = detectPitch(buf, sampleRate);
  const before = `${calibrator.phase} ${calibrator.tuneIndex} ${calibrator.message}`;
  calibrator.feed({ time: performance.now(), level, freq: pitch?.freq ?? null });
  if (calibrator.phase === 'done') {
    calibration = calibrator.result(today());
    localStorage.setItem(CALIBRATION_KEY, JSON.stringify(calibration));
    applySensitivity();
    confetti($('confetti'), { count: 60, power: 12 });
  }
  if (before !== `${calibrator.phase} ${calibrator.tuneIndex} ${calibrator.message}`) renderCalibrator();
}

function renderCalibrator() {
  const c = calibrator;
  const done = c.phase === 'done';
  $('calStep').textContent = done ? 'Complete' : `Step ${c.step} of ${c.steps}`;
  $('calBar').style.width = (100 * (done ? c.steps : c.step - 1)) / c.steps + '%';
  $('calSkipTune').hidden = c.phase !== 'tune';
  $('calDone').hidden = !done;
  if (done) {
    $('calPrompt').textContent = '✅ Calibration saved';
    $('calNote').textContent = calibrationText();
    return;
  }
  const [prompt, note] =
    c.phase === 'tune'
      ? [`🎹 Play ${TUNE_NOTES[c.tuneIndex]}`, 'Hold the key for one second. Then let go. Each C on the piano is correct.']
      : CAL_PROMPTS[c.phase];
  $('calPrompt').textContent = prompt;
  $('calNote').textContent = c.message || note;
}

function calibrationText() {
  if (!calibration) return 'Not calibrated. The app uses the standard values.';
  const room = calibration.noisy
    ? 'The room is loud: the app can miss soft notes.'
    : 'The room is quiet enough.';
  return `The piano is ${tuningText(calibration.cents)}. ${room}`;
}

// The calibration row in Settings.
function renderCalibration() {
  $('calibrationState').textContent = calibration
    ? `Calibrated on ${calibration.day}. ${calibrationText()}`
    : 'Measure the room and the tuning of your piano. It takes 30 seconds.';
  $('resetCalibration').hidden = !calibration;
}

$('toCalibrate').addEventListener('click', enterCalibrate);
$('calRestart').addEventListener('click', restartCalibration);
$('calSkipTune').addEventListener('click', () => {
  calibrator.skipTuning();
  calibration = calibrator.result(today());
  localStorage.setItem(CALIBRATION_KEY, JSON.stringify(calibration));
  applySensitivity();
  renderCalibrator();
});
$('calDone').addEventListener('click', () => show('settings'));
$('resetCalibration').addEventListener('click', () => {
  if (!confirm('Remove the calibration of this device? The app then uses the standard values.')) return;
  calibration = null;
  localStorage.removeItem(CALIBRATION_KEY);
  applySensitivity();
  renderCalibration();
});

// ---------- On-screen keyboard ----------

const litTimers = new Map();
let pointerKeyDown = false;

function buildKeyboard() {
  const W = 20;
  let whites = '';
  let blacks = '';
  let marks = '';
  let x = 0;
  for (let midi = KEY_LOW; midi <= KEY_HIGH; midi++) {
    const isBlack = [1, 3, 6, 8, 10].includes(midi % 12);
    if (isBlack) {
      blacks += `<rect class="black" data-midi="${midi}" x="${x - 6}" y="0" width="12" height="50" rx="1.5"/>`;
    } else {
      whites += `<rect class="white" data-midi="${midi}" x="${x}" y="0" width="${W}" height="80" rx="2"/>`;
      if (midi === 60) marks += `<circle cx="${x + W / 2}" cy="68" r="3"/>`;
      x += W;
    }
  }
  const svg = $('keyboard');
  svg.innerHTML = whites + blacks + marks;
  svg.addEventListener('pointerdown', (e) => {
    const midi = e.target.dataset?.midi;
    if (!midi) return;
    pointerKeyDown = true;
    handleOn(Number(midi), performance.now());
  });
  const up = () => {
    if (!pointerKeyDown) return;
    pointerKeyDown = false;
    handleOff(performance.now());
  };
  addEventListener('pointerup', up);
  addEventListener('pointercancel', up);
}

function lightKey(midi) {
  const key = $('keyboard').querySelector(`[data-midi="${midi}"]`);
  if (!key) return;
  key.classList.add('lit');
  clearTimeout(litTimers.get(midi));
  litTimers.set(midi, setTimeout(() => key.classList.remove('lit'), 350));
}

// ---------- Settings screen ----------

$('names').innerHTML = Object.entries(NAME_SYSTEMS)
  .map(([id, sys]) => `<option value="${id}">${sys.label}</option>`)
  .join('');
$('names').value = settings.names;
$('names').addEventListener('input', (e) => {
  settings.names = e.target.value;
  saveSettings();
});
$('theme').value = settings.theme;
$('theme').addEventListener('input', (e) => {
  settings.theme = e.target.value;
  applyAppearance();
  saveSettings();
});
$('accent').value = settings.accent;
$('accent').addEventListener('input', (e) => {
  settings.accent = e.target.value;
  applyAppearance();
  saveSettings();
});
$('metronome').value = settings.metronome;
$('metronome').addEventListener('input', (e) => {
  settings.metronome = e.target.value;
  saveSettings();
});
$('sensitivity').value = settings.sensitivity;
$('sensitivity').addEventListener('input', (e) => {
  settings.sensitivity = Number(e.target.value);
  saveSettings();
  applySensitivity();
});
$('anyOctave').checked = settings.anyOctave;
$('anyOctave').addEventListener('input', (e) => {
  settings.anyOctave = e.target.checked;
  saveSettings();
});
$('debugRecording').checked = settings.debugRecording;
$('debugRecording').addEventListener('input', (e) => {
  settings.debugRecording = e.target.checked;
  saveSettings();
});
$('autoFlip').checked = settings.autoFlip;
$('autoFlip').addEventListener('input', (e) => {
  settings.autoFlip = e.target.checked;
  saveSettings();
});
$('showKeyboard').checked = settings.keyboard;
$('showKeyboard').addEventListener('input', (e) => {
  settings.keyboard = e.target.checked;
  saveSettings();
});
$('resetProgress').addEventListener('click', () => {
  const who = currentProfile(profiles).name;
  if (!confirm(`Erase all levels, stats and achievements of ${who}? You cannot undo this.`)) return;
  save = newSave();
  persist();
  streak = 0;
  showToast('Progress erased');
});

// ---------- Backup and restore ----------

$('saveBackup').addEventListener('click', () => {
  const backup = exportBackup(localStorage);
  const url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 1)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `pianosaur-backup-${today()}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast('Backup file saved');
});
$('restoreBackup').addEventListener('click', () => $('backupFile').click());
$('backupFile').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  let backup = null;
  try {
    backup = JSON.parse(await file.text());
  } catch {
    // not JSON: importBackup gives the error text
  }
  const when = backup?.exported ? ` from ${String(backup.exported).slice(0, 10)}` : '';
  if (!confirm(`Replace all data on this device with the backup${when}? This includes all players, spinners and practice schedules.`)) return;
  const result = importBackup(localStorage, backup);
  if (!result.ok) {
    showToast(result.error);
    return;
  }
  location.reload(); // the app reads all data again
});

// Ask the browser to keep the data when the device has little free space.
async function protectStorage() {
  let text = 'This browser cannot protect the data from automatic clean-up. Save a backup file from time to time.';
  try {
    if (navigator.storage?.persist) {
      const kept = (await navigator.storage.persisted()) || (await navigator.storage.persist());
      if (kept) text = 'The browser protects this data from automatic clean-up.';
    }
  } catch {
    // keep the default text
  }
  $('storageState').textContent = `${text} Data version ${SCHEMA}.`;
}
protectStorage();

if (storeState.status === 'newer') {
  // A newer version of the app wrote the data. This old page must not change it.
  showOverlay('🔄 Update necessary', 'This page is an old version of the app. Reload the page to get the new version.', [
    ['Reload', () => location.reload()],
  ]);
} else if (storeState.status === 'failed') {
  showToast('The app could not update the saved data. The data did not change.');
} else if (storeState.damaged.length) {
  showToast('Some saved data was damaged. The app kept a copy of it.');
}

initSpinners(show);
initPractice({ profileId: () => profiles.current, today });
initProfiles({
  show,
  store: profiles,
  // The current player or the list of players changed: read the progress again.
  onChange() {
    save = loadSave(localStorage.getItem(saveKey(profiles.current)));
    streak = 0;
  },
});
initEcho();
applySensitivity();
buildKeyboard();
show('home');
