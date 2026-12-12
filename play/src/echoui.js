// Echo game for two players: the screen.

import { EchoGame, ECHO_KEY, loadEcho } from './echo.js';
import { confetti } from './confetti.js';

const $ = (id) => document.getElementById(id);
const PRAISE = ['Match!', 'Great echo!', 'Same!', 'Well copied!'];

let game = null;
let timer = null;

const persist = () => localStorage.setItem(ECHO_KEY, JSON.stringify({ swap: game.swap, best: game.best }));

function restart(el, cls) {
  el.classList.remove(cls);
  el.getBoundingClientRect();
  el.classList.add(cls);
}

function render() {
  const active = game.active;
  const leader = game.leader;
  for (const p of [0, 1]) {
    const side = $('echoSide' + p);
    const isLeader = p === leader;
    const count = game.counts[isLeader ? 0 : 1];
    side.classList.toggle('active', p === active);
    side.classList.toggle('good', game.phase === 'result' && game.match);
    side.classList.toggle('bad', game.phase === 'result' && !game.match && !isLeader);
    $('echoRole' + p).textContent = isLeader ? 'Plays first' : 'Copies';
    $('echoCount' + p).textContent = count;
    // One dot for each note. The copier also sees empty dots for the notes that remain.
    const total = isLeader || game.phase.startsWith('lead') ? count : Math.max(count, game.counts[0]);
    $('echoDots' + p).replaceChildren(
      ...Array.from({ length: total }, (_, i) => {
        const dot = document.createElement('i');
        if (i < count) dot.className = i < game.counts[0] || isLeader ? 'on' : 'on extra';
        return dot;
      }),
    );
  }
  // The ball is on the side of the active player.
  const ballSide = active ?? 1 - leader;
  $('echoBall').dataset.side = ballSide;

  const name = (p) => `Player ${p + 1}`;
  const notes = (n) => (n === 1 ? '1 note' : `${n} notes`);
  const [lead, copy] = game.counts;
  const status = {
    'lead-wait': `${name(leader)}: play something.`,
    lead: `${name(leader)} plays… Stop to pass the turn.`,
    'copy-wait': `${name(1 - leader)}: copy it! Play ${notes(lead)}.`,
    copy: `${name(1 - leader)} copies…`,
    result: game.match
      ? `${PRAISE[game.rounds % PRAISE.length]} ${notes(lead)} each.`
      : `Not the same: ${notes(lead)}, then ${notes(copy)}.`,
  }[game.phase];
  const el = $('echoStatus');
  el.textContent = status;
  el.className = 'echostatus ' + (game.phase === 'result' ? (game.match ? 'correct' : 'wrong') : '');
  $('echoRally').textContent = game.rally;
  $('echoBest').textContent = game.best;
}

// The bar below the active player shows the time until the turn ends.
function renderGap() {
  const left = game.remaining(performance.now());
  for (const p of [0, 1]) {
    $('echoGap' + p).style.width = p === game.active && left != null ? (100 * left) / game.gapMs + '%' : '0';
  }
}

function onEvent(event) {
  if (!event) return;
  if (event === 'result') {
    persist();
    if (game.match) confetti($('confetti'), { count: 50, power: 11 });
  }
  if (event === 'handover') restart($('echoBall'), 'fly');
  render();
}

/** The app calls this when a note starts. */
export function echoNote(time) {
  if (!game) return;
  onEvent(game.note(time));
  if (game.active != null) restart($('echoCount' + game.active), 'bump');
}

/** Start the game. The app shows the screen and starts the microphone. */
export function startEcho() {
  const saved = loadEcho(localStorage.getItem(ECHO_KEY));
  game = new EchoGame(saved);
  $('echoSwap').checked = game.swap;
  clearInterval(timer);
  timer = setInterval(() => {
    onEvent(game.tick(performance.now()));
    renderGap();
  }, 50);
  render();
}

/** The app calls this when the user leaves the screen. */
export function leaveEcho() {
  clearInterval(timer);
  timer = null;
  game = null;
}

export function initEcho() {
  $('echoSwap').addEventListener('input', (e) => {
    if (!game) return;
    game.swap = e.target.checked;
    persist();
  });
  $('echoRestart').addEventListener('click', () => {
    if (!game) return;
    game.leader = 0;
    game.rally = 0;
    game.startRound();
    render();
  });
}
