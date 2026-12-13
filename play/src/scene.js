// The game scene: a drawn SVG picture with animation. It goes behind the
// flashcards and behind the staff of a song.
//
// The scene tells one story, selected at random. In each story, a correct answer
// moves the hero forward and a wrong answer brings the danger nearer. One story
// ("baby") is calm and has no danger.
//
// The picture uses CSS pixels as its units, so it fits a container of any size:
//   - the top strip shows the sky,
//   - the middle is behind the cards,
//   - the bottom band shows the ground, the danger and the hero.
//
// `danger` is 0 (the danger is far) to MAX_DANGER (the danger is at the tail).

const SVG = 'http://www.w3.org/2000/svg';
const TILE = 900; // width of one tile of a layer that scrolls
const BAND = 120; // height of the bottom band, the same as the CSS padding of the stage
const MAX_DANGER = 0.85;
const START_DANGER = 0.3;
let sceneCount = 0;
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * The stories.
 * world:  the background: 'land', 'snow', 'sky' or 'sea'
 * hero:   the animal that the player helps
 * threat: 'flow' (lava, water or snow from the left), 'chaser' (an animal),
 *         'meteors', 'storm', or 'none'
 * lose:   the text when the danger gets the hero in a song
 */
export const STORIES = {
  volcano: { world: 'land', hero: 'runner', threat: 'flow', flow: 'lava', lose: '🌋 The lava got the dinosaur!' },
  predator: { world: 'land', hero: 'herb', threat: 'chaser', chaser: 'rex', lose: '🦖 The predator caught up!' },
  meteors: { world: 'land', hero: 'runner', threat: 'meteors', lose: '☄️ The meteors came too near!' },
  flood: { world: 'land', hero: 'herb', threat: 'flow', flow: 'water', lose: '🌊 The water caught up!' },
  eggs: { world: 'land', hero: 'mom', threat: 'chaser', chaser: 'thief', lose: '🥚 The egg thief caught up!' },
  baby: { world: 'land', hero: 'herb', threat: 'none', lose: '🍃 The baby is still hungry!' },
  iceage: { world: 'snow', hero: 'mammoth', threat: 'flow', flow: 'snow', lose: '❄️ The snow storm caught up!' },
  flying: { world: 'sky', hero: 'ptero', threat: 'storm', lose: '⛈️ The storm caught up!' },
  swim: { world: 'sea', hero: 'plesio', threat: 'chaser', chaser: 'shark', lose: '🦈 The shark caught up!' },
};
export const THEMES = Object.keys(STORIES);

const FLOWS = {
  lava: { fill: null, opacity: 1, top: '#ffe27a', glow: '#ffb22e' }, // fill: the lava gradient
  water: { fill: '#3d9be0', opacity: 0.88, top: '#d9f3ff', glow: '#8fd0ff' },
  snow: { fill: '#cfe0f0', opacity: 0.95, top: '#ffffff', glow: '#ffffff' },
};

function el(tag, attrs = {}, parent) {
  const node = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  parent?.append(node);
  return node;
}

// A small random generator with a seed, so that the picture is the same each time.
function seeded(seed) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

function hillPath(rnd, base, low, high) {
  let d = `M0 ${base} L0 ${-low}`;
  const step = TILE / 6;
  let y = -low;
  for (let i = 1; i <= 6; i++) {
    const next = i === 6 ? -low : -(low + rnd() * (high - low));
    d += ` Q${(i - 0.5) * step} ${Math.min(y, next) - 18 - rnd() * 22} ${i * step} ${next}`;
    y = next;
  }
  return d + ` L${TILE} ${base} Z`;
}

function drawPalm(g, x, scale, rnd) {
  const t = el('g', { class: 'veg', transform: `translate(${x} 0) scale(${scale})` }, g);
  const lean = (rnd() - 0.5) * 16;
  el('path', { d: `M-4 0 Q${lean} -30 ${lean - 2} -62 L${lean + 5} -62 Q${lean + 8} -30 5 0 Z`, fill: 'var(--trunk)' }, t);
  for (const a of [-70, -35, 0, 35, 70]) {
    el('path', {
      d: 'M0 0 Q14 -16 34 -8 Q16 -6 0 4 Z',
      fill: a % 70 === 0 ? 'var(--leaf2)' : 'var(--leaf1)',
      transform: `translate(${lean + 1} -62) rotate(${a - 20})`,
    }, t);
  }
}

function drawFern(g, x, scale) {
  const t = el('g', { class: 'veg', transform: `translate(${x} 0) scale(${scale})` }, g);
  for (const a of [-60, -30, 0, 30, 60]) {
    el('path', { d: 'M0 0 Q-5 -14 0 -26 Q5 -14 0 0 Z', fill: a % 60 === 0 ? 'var(--leaf1)' : 'var(--leaf2)', transform: `rotate(${a})` }, t);
  }
}

/** A layer that scrolls: two copies of one tile, side by side. */
function makeLayer(parent, draw, cls = '') {
  const g = el('g', { class: cls }, parent);
  for (const x of [0, TILE]) draw(el('g', { transform: `translate(${x} 0)` }, g));
  return g;
}

// ---------- Animals ----------
// Each function draws one animal that looks to the right. Its colours come from
// the CSS class `dk-<kind>`. It returns { g, height, pose }.
// pose(phase, run, mood) moves the parts for the leg cycle `phase`.
// mood: { afraid, happy, roar }

function eyeParts(head, x, y, r = 5) {
  const eye = el('circle', { cx: x, cy: y, r, fill: '#fff' }, head);
  const pupil = el('circle', { cx: x + 1.5, cy: y, r: r * 0.46, fill: '#16221a' }, head);
  return (afraid) => {
    eye.setAttribute('r', afraid ? r * 1.24 : r);
    pupil.setAttribute('r', afraid ? r * 0.34 : r * 0.46);
    pupil.setAttribute('cx', afraid ? x - 0.8 : x + 1.5); // the animal looks back at the danger
  };
}

// A dinosaur on two legs: 'runner', 'herb' (long neck), 'mom' (with an egg),
// 'baby', 'rex' (predator) or 'thief' (egg thief).
function makeBiped(parent, kind) {
  const hunter = kind === 'rex' || kind === 'thief';
  const g = el('g', { class: 'dk-' + kind }, parent);
  const body = el('g', {}, g); // this group moves up and down
  const legBack = el('g', {}, body);
  el('path', { d: 'M0 0 L0 17', stroke: 'var(--dino-dark)', 'stroke-width': 10, 'stroke-linecap': 'round' }, legBack);
  el('ellipse', { cx: 5, cy: 20, rx: 9, ry: 4.5, fill: 'var(--dino-dark)' }, legBack);
  const tail = el('path', { d: 'M-16 -46 Q-56 -50 -76 -22 Q-50 -30 -18 -26 Z', fill: 'var(--dino)' }, body);
  if (kind !== 'herb' && kind !== 'baby') {
    for (const [x, y, r] of [[-22, -56, -24], [-9, -61, -8], [4, -62, 6], [15, -66, 20]]) {
      el('path', { d: 'M-6 2 L0 -9 L6 2 Z', fill: 'var(--dino-dark)', transform: `translate(${x} ${y}) rotate(${r})` }, body);
    }
  }
  const long = kind === 'herb';
  el('path', { d: long ? 'M6 -52 Q20 -72 30 -90 L47 -78 Q36 -54 22 -30 Z' : 'M8 -50 Q16 -66 20 -76 L40 -62 Q30 -44 20 -30 Z', fill: 'var(--dino)' }, body);
  el('ellipse', { cx: 0, cy: -40, rx: 27, ry: 21, fill: 'var(--dino)' }, body);
  el('ellipse', { cx: 5, cy: -33, rx: 17, ry: 12, fill: 'var(--dino-belly)' }, body);
  if (long) {
    for (const [x, y] of [[-12, -50], [-2, -54], [-8, -40]]) el('circle', { cx: x, cy: y, r: 3.2, fill: 'var(--dino-dark)', opacity: 0.55 }, body);
  }
  const headAt = long ? 'translate(40 -86) scale(0.8)' : kind === 'rex' ? 'translate(32 -76) scale(1.22)' : kind === 'baby' ? 'translate(30 -76) scale(1.2)' : 'translate(30 -74)';
  const head = el('g', { transform: headAt }, body);
  el('ellipse', { cx: 0, cy: 0, rx: 16, ry: 13, fill: 'var(--dino)' }, head);
  el('ellipse', { cx: 13, cy: 5, rx: 13, ry: 9, fill: 'var(--dino)' }, head); // snout
  el('circle', { cx: 21, cy: 1, r: 1.3, fill: 'var(--dino-dark)' }, head);
  const jaw = hunter ? el('path', { fill: 'var(--dino-dark)' }, head) : null;
  if (kind === 'rex') el('path', { d: 'M7 8 l2.5 5 l2.5 -5 l2.5 5 l2.5 -5 l2.5 5 l2.5 -5 l2.5 5 l2 -5 Z', fill: '#fff' }, head);
  const mouth = el('path', { stroke: 'var(--dino-dark)', 'stroke-width': 2, fill: 'none', 'stroke-linecap': 'round' }, head);
  const setEye = eyeParts(head, 3, -4);
  if (hunter) el('path', { d: 'M-5 -12 L10 -7', stroke: 'var(--dino-dark)', 'stroke-width': 3.2, 'stroke-linecap': 'round' }, head); // an angry brow
  const sweat = el('path', { d: 'M0 0 Q-4 7 0 9 Q4 7 0 0 Z', fill: '#7cc8f5', transform: 'translate(-12 -10)' }, head);
  if (kind === 'mom') el('ellipse', { cx: 27, cy: -36, rx: 8, ry: 10, fill: '#fff8e6', stroke: '#d9c9a0', 'stroke-width': 1.5, transform: 'rotate(12 27 -36)' }, body);
  const arm = el('path', { d: 'M0 0 Q9 3 12 10', stroke: 'var(--dino-dark)', 'stroke-width': 5, 'stroke-linecap': 'round', fill: 'none' }, body);
  const legFront = el('g', {}, body);
  el('path', { d: 'M0 0 L0 17', stroke: 'var(--dino)', 'stroke-width': 10, 'stroke-linecap': 'round' }, legFront);
  el('ellipse', { cx: 5, cy: 20, rx: 9, ry: 4.5, fill: 'var(--dino)' }, legFront);

  function pose(phase, run, mood) {
    const swing = Math.sin(phase) * (22 + 22 * run);
    body.setAttribute('transform', `translate(0 ${-Math.abs(Math.sin(phase)) * (2 + 3 * run)})`);
    legFront.setAttribute('transform', `translate(8 -24) rotate(${swing})`);
    legBack.setAttribute('transform', `translate(-8 -24) rotate(${-swing})`);
    tail.setAttribute('transform', `rotate(${Math.sin(phase * 0.5) * 5} -16 -36)`);
    arm.setAttribute('transform', kind === 'mom' ? 'translate(20 -44) rotate(-20)' : `translate(20 -44) rotate(${-swing * 0.6})`);
    if (hunter) {
      jaw.setAttribute('d', mood.roar ? 'M4 9 Q16 30 28 9 Z' : 'M0 0');
      mouth.setAttribute('d', mood.roar ? 'M4 9 Q16 12 28 9' : 'M7 10 Q16 12 26 9');
      setEye(false);
      sweat.setAttribute('opacity', 0);
      return;
    }
    setEye(mood.afraid);
    sweat.setAttribute('opacity', mood.afraid ? 1 : 0);
    mouth.setAttribute('d', mood.happy ? 'M7 8 Q16 18 25 7' : mood.afraid ? 'M10 12 Q16 8 23 12' : 'M8 10 Q16 14 24 9');
  }
  return { g, pose, lean: true };
}

function makeMammoth(parent) {
  const g = el('g', { class: 'dk-mammoth' }, parent);
  const body = el('g', {}, g);
  const leg = (x, dark) => {
    const l = el('g', {}, body);
    el('path', { d: 'M0 0 L0 22', stroke: dark ? 'var(--dino-dark)' : 'var(--dino)', 'stroke-width': 13, 'stroke-linecap': 'round' }, l);
    return { l, x };
  };
  const far = [leg(-24, true), leg(16, true)];
  el('path', { d: 'M-40 -52 Q-52 -44 -48 -30', stroke: 'var(--dino-dark)', 'stroke-width': 4, fill: 'none', 'stroke-linecap': 'round' }, body);
  el('ellipse', { cx: -4, cy: -46, rx: 38, ry: 26, fill: 'var(--dino)' }, body);
  el('ellipse', { cx: 8, cy: -66, rx: 22, ry: 14, fill: 'var(--dino)' }, body); // the hump
  el('path', { d: 'M-36 -34 l6 10 l6 -8 l6 10 l6 -8 l6 10 l6 -8 l6 10 l6 -8 l6 8 l4 -12 Z', fill: 'var(--dino-dark)' }, body); // fur
  const near = [leg(-14, false), leg(26, false)];
  const head = el('g', { transform: 'translate(34 -54)' }, body);
  el('ellipse', { cx: 0, cy: 0, rx: 18, ry: 20, fill: 'var(--dino)' }, head);
  el('ellipse', { cx: -10, cy: -2, rx: 8, ry: 12, fill: 'var(--dino-dark)' }, head); // the ear
  const trunk = el('path', { d: 'M10 6 Q22 22 14 38 Q12 44 19 46', stroke: 'var(--dino)', 'stroke-width': 10, fill: 'none', 'stroke-linecap': 'round' }, head);
  el('path', { d: 'M4 14 Q20 28 30 12', stroke: '#fff8e0', 'stroke-width': 5, fill: 'none', 'stroke-linecap': 'round' }, head); // the tusk
  const setEye = eyeParts(head, 6, -6, 4);
  const sweat = el('path', { d: 'M0 0 Q-4 7 0 9 Q4 7 0 0 Z', fill: '#7cc8f5', transform: 'translate(-16 -20)' }, head);

  function pose(phase, run, mood) {
    const swing = Math.sin(phase) * (16 + 12 * run);
    body.setAttribute('transform', `translate(0 ${-Math.abs(Math.sin(phase)) * (1.5 + 2 * run)})`);
    near[0].l.setAttribute('transform', `translate(${near[0].x} -26) rotate(${swing})`);
    near[1].l.setAttribute('transform', `translate(${near[1].x} -26) rotate(${-swing})`);
    far[0].l.setAttribute('transform', `translate(${far[0].x} -26) rotate(${-swing})`);
    far[1].l.setAttribute('transform', `translate(${far[1].x} -26) rotate(${swing})`);
    trunk.setAttribute('transform', `rotate(${Math.sin(phase * 0.5) * 8 - (mood.happy ? 50 : 0)} 10 6)`);
    setEye(mood.afraid);
    sweat.setAttribute('opacity', mood.afraid ? 1 : 0);
  }
  return { g, pose, lean: false };
}

// A pterosaur. Its origin is the middle of its body.
function makePtero(parent) {
  const g = el('g', { class: 'dk-ptero' }, parent);
  const wingShape = 'M-10 0 L-40 -50 Q-8 -40 18 0 Z';
  const wingFar = el('path', { d: wingShape, fill: 'var(--dino-dark)' }, g);
  el('path', { d: 'M-20 0 L-46 6 L-22 6 Z', fill: 'var(--dino-dark)' }, g); // the tail
  el('ellipse', { cx: 0, cy: 0, rx: 25, ry: 11, fill: 'var(--dino)' }, g);
  el('ellipse', { cx: 2, cy: 4, rx: 16, ry: 6, fill: 'var(--dino-belly)' }, g);
  const head = el('g', { transform: 'translate(26 -9)' }, g);
  el('path', { d: 'M-4 -4 L-26 -18 L2 2 Z', fill: 'var(--dino-dark)' }, head); // the crest
  el('ellipse', { cx: 0, cy: 0, rx: 11, ry: 8.5, fill: 'var(--dino)' }, head);
  const beak = el('path', { fill: '#f2b33d' }, head);
  const setEye = eyeParts(head, 1, -2, 3.6);
  const wingNear = el('path', { d: wingShape, fill: 'var(--dino)' }, g);

  function pose(phase, run, mood) {
    const flap = Math.sin(phase * 0.7);
    wingNear.setAttribute('transform', `scale(1 ${flap || 0.01})`);
    wingFar.setAttribute('transform', `translate(6 -2) scale(1 ${flap * 0.9 || 0.01})`);
    beak.setAttribute('d', mood.happy ? 'M7 -5 L36 0 L8 0 L34 8 L6 5 Z' : 'M7 -5 L38 2 L6 5 Z');
    setEye(mood.afraid);
  }
  return { g, pose, lean: false };
}

// A sea reptile with a long neck. Its origin is the middle of its body.
function makePlesio(parent) {
  const g = el('g', { class: 'dk-plesio' }, parent);
  const flipper = (x, y, dark) => el('path', { d: 'M0 0 Q-8 18 -22 24 Q-4 20 8 2 Z', fill: dark ? 'var(--dino-dark)' : 'var(--dino)', 'data-x': x, 'data-y': y }, g);
  const far = [flipper(16, 4, true), flipper(-12, 4, true)];
  const tail = el('path', { d: 'M-24 -6 Q-54 -4 -68 8 Q-50 10 -24 8 Z', fill: 'var(--dino)' }, g);
  el('path', { d: 'M16 -8 Q38 -30 58 -30 L62 -18 Q42 -16 26 6 Z', fill: 'var(--dino)' }, g); // the neck
  el('ellipse', { cx: 0, cy: 0, rx: 32, ry: 16, fill: 'var(--dino)' }, g);
  el('ellipse', { cx: 2, cy: 6, rx: 22, ry: 8, fill: 'var(--dino-belly)' }, g);
  const head = el('g', { transform: 'translate(64 -25)' }, g);
  el('ellipse', { cx: 0, cy: 0, rx: 12, ry: 8, fill: 'var(--dino)' }, head);
  const mouth = el('path', { stroke: 'var(--dino-dark)', 'stroke-width': 1.8, fill: 'none', 'stroke-linecap': 'round' }, head);
  const setEye = eyeParts(head, 0, -2, 3.6);
  const near = [flipper(14, 8, false), flipper(-14, 8, false)];

  function pose(phase, run, mood) {
    const flap = Math.sin(phase * 0.6) * (22 + 14 * run);
    near.forEach((f, i) => f.setAttribute('transform', `translate(${f.dataset.x} ${f.dataset.y}) rotate(${i ? -flap : flap})`));
    far.forEach((f, i) => f.setAttribute('transform', `translate(${f.dataset.x} ${f.dataset.y}) rotate(${i ? flap : -flap})`));
    tail.setAttribute('transform', `rotate(${Math.sin(phase * 0.6) * 8} -24 0)`);
    mouth.setAttribute('d', mood.happy ? 'M2 3 Q7 8 11 2' : mood.afraid ? 'M3 5 Q7 2 11 5' : 'M2 4 Q7 6 11 3');
    setEye(mood.afraid);
  }
  return { g, pose, lean: false };
}

// A shark. Its origin is the middle of its body.
function makeShark(parent) {
  const g = el('g', { class: 'dk-shark' }, parent);
  const tail = el('path', { d: 'M4 0 L-22 -24 L-12 0 L-22 18 Z', fill: 'var(--dino-dark)' }, g);
  el('path', { d: 'M-8 -14 L4 -40 L18 -12 Z', fill: 'var(--dino-dark)' }, g); // the back fin
  el('path', { d: 'M-52 0 Q-20 -24 30 -12 Q54 -6 62 3 Q42 16 10 16 Q-24 13 -52 0 Z', fill: 'var(--dino)' }, g);
  el('path', { d: 'M-40 4 Q-6 14 30 12 Q48 10 60 4 Q42 16 10 16 Q-20 14 -40 4 Z', fill: 'var(--dino-belly)' }, g);
  const jaw = el('path', { fill: '#7a1f2b' }, g);
  const teeth = el('path', { d: 'M34 7 l3 5 l3 -5 l3 5 l3 -5 l3 5 l3 -5 l3 4 l2 -5 Z', fill: '#fff' }, g);
  el('path', { d: 'M12 10 L2 28 L26 12 Z', fill: 'var(--dino-dark)' }, g); // the side fin
  for (const x of [14, 19, 24]) el('path', { d: `M${x} -6 q-3 5 0 10`, stroke: 'var(--dino-dark)', 'stroke-width': 1.5, fill: 'none' }, g);
  el('circle', { cx: 42, cy: -3, r: 3, fill: '#16221a' }, g);
  el('path', { d: 'M36 -9 L48 -6', stroke: 'var(--dino-dark)', 'stroke-width': 2.6, 'stroke-linecap': 'round' }, g);

  function pose(phase, run, mood) {
    tail.setAttribute('transform', `translate(-52 0) rotate(${Math.sin(phase * 0.8) * 20})`);
    jaw.setAttribute('d', mood.roar ? 'M32 6 Q46 24 60 5 Z' : 'M0 0');
    teeth.setAttribute('transform', mood.roar ? 'translate(0 0)' : 'translate(0 -1)');
  }
  return { g, pose, lean: false };
}

const ANIMALS = {
  runner: (p) => makeBiped(p, 'runner'),
  herb: (p) => makeBiped(p, 'herb'),
  mom: (p) => makeBiped(p, 'mom'),
  baby: (p) => makeBiped(p, 'baby'),
  rex: (p) => makeBiped(p, 'rex'),
  thief: (p) => makeBiped(p, 'thief'),
  mammoth: makeMammoth,
  ptero: makePtero,
  plesio: makePlesio,
  shark: makeShark,
};

/**
 * Make the scene in `container`.
 * @returns {{theme, loseText, start, stop, reset, set, correct, wrong, celebrate}}
 */
export function createScene(container) {
  // Each scene has its own gradient names, because a page can have two scenes.
  const n = ++sceneCount;
  const ids = { sky: `sceneSky${n}`, glow: `sceneGlow${n}`, lava: `sceneLava${n}` };
  const svg = el('svg', { class: 'scenesvg', 'aria-hidden': 'true' });
  container.append(svg);
  const defs = el('defs', {}, svg);
  const sky = el('linearGradient', { id: ids.sky, x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
  el('stop', { offset: 0, 'stop-color': 'var(--sky1)' }, sky);
  el('stop', { offset: 1, 'stop-color': 'var(--sky2)' }, sky);
  const glowDef = el('radialGradient', { id: ids.glow }, defs);
  el('stop', { offset: 0, 'stop-color': '#ff9a3c', 'stop-opacity': 0.75 }, glowDef);
  el('stop', { offset: 1, 'stop-color': '#ff9a3c', 'stop-opacity': 0 }, glowDef);
  const lavaDef = el('linearGradient', { id: ids.lava, x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
  el('stop', { offset: 0, 'stop-color': '#ffb22e' }, lavaDef);
  el('stop', { offset: 0.5, 'stop-color': '#ff6a1a' }, lavaDef);
  el('stop', { offset: 1, 'stop-color': '#d7301f' }, lavaDef);

  const skyRect = el('rect', { fill: `url(#${ids.sky})` }, svg);
  const sun = el('circle', { class: 'sun', r: 22, fill: 'var(--sun)' }, svg);
  const glow = el('ellipse', { fill: `url(#${ids.glow})` }, svg);

  // Clouds for the sky world. They scroll in the bottom band and behind the cards.
  const clouds = makeLayer(svg, (g) => {
    const r = seeded(5);
    for (let x = 40; x < TILE; x += 150 + r() * 120) {
      const y = -r() * 150;
      const s = 0.7 + r() * 0.7;
      for (const [dx, dy, rx] of [[0, 0, 34], [26, 6, 26], [-26, 8, 24], [4, -12, 22]]) {
        el('ellipse', { cx: x + dx * s, cy: y + dy * s, rx: rx * s, ry: rx * 0.55 * s, fill: '#fff', opacity: 0.9 }, g);
      }
    }
  }, 'clouds');

  // The volcano: its origin is at the middle of the crater.
  const volcano = el('g', { class: 'volcano' }, svg);
  const smoke = [0, 1, 2, 3].map(() => el('circle', { class: 'hot', fill: 'var(--smoke)' }, volcano));
  el('path', { d: 'M-200 250 L-38 4 Q0 -10 38 4 L230 250 Z', fill: 'var(--volc1)' }, volcano);
  el('path', { d: 'M0 -6 Q22 -6 38 4 L230 250 L110 250 Z', fill: 'var(--volc2)' }, volcano);
  el('path', { class: 'snowcap', d: 'M-38 4 Q0 -10 38 4 L70 44 L44 30 L22 52 L0 30 L-22 50 L-40 30 L-64 44 Z', fill: '#fff' }, volcano);
  el('path', { class: 'hot', d: 'M-16 2 Q-26 60 -8 110 Q6 150 -14 250', stroke: '#ff7a1a', 'stroke-width': 9, fill: 'none', 'stroke-linecap': 'round' }, volcano);
  el('path', { class: 'hot', d: 'M18 2 Q32 50 22 96', stroke: '#ff9a2e', 'stroke-width': 6, fill: 'none', 'stroke-linecap': 'round' }, volcano);
  el('ellipse', { class: 'hot', cx: 0, cy: 1, rx: 37, ry: 8, fill: 'var(--volc2)' }, volcano); // the far rim
  const crater = el('ellipse', { class: 'hot', cx: 0, cy: 3, rx: 31, ry: 5.5, fill: '#ffb238' }, volcano);
  el('path', { class: 'hot', d: 'M-38 4 Q0 15 38 4 L40 12 Q0 24 -40 12 Z', fill: 'var(--volc1)' }, volcano); // the near rim

  const rnd = seeded(7);
  const farHills = makeLayer(svg, (g) => el('path', { d: hillPath(seeded(11), 200, 26, 70), fill: 'var(--hill1)' }, g), 'hills');
  const nearHills = makeLayer(svg, (g) => {
    el('path', { d: hillPath(seeded(23), 200, 8, 34), fill: 'var(--hill2)' }, g);
    const r = seeded(31);
    for (let x = 60; x < TILE; x += 150 + r() * 120) drawPalm(g, x, 0.7 + r() * 0.35, r);
  }, 'hills');
  const ground = el('rect', { class: 'ground', fill: 'var(--ground1)' }, svg);
  const groundTop = el('rect', { class: 'ground', fill: 'var(--ground2)', height: 7 }, svg);
  const plants = makeLayer(svg, (g) => {
    const r = seeded(43);
    for (let x = 30; x < TILE; x += 70 + r() * 110) {
      if (r() < 0.3) el('ellipse', { cx: x, cy: 4, rx: 9 + r() * 6, ry: 6, fill: 'var(--rock)' }, g);
      else drawFern(g, x, 0.6 + r() * 0.5);
    }
  }, 'ground');
  const marks = makeLayer(svg, (g) => {
    for (let x = 20; x < TILE; x += 60 + rnd() * 70) {
      el('ellipse', { cx: x, cy: 18 + rnd() * 44, rx: 10 + rnd() * 12, ry: 2.2, fill: 'var(--ground2)', opacity: 0.7 }, g);
    }
  }, 'ground');
  const shadow = el('ellipse', { class: 'ground', rx: 30, ry: 5, fill: '#000', opacity: 0.16 }, svg);

  // The storm of the "flying" story: a dark cloud with lightning.
  const storm = el('g', {}, svg);
  for (const [x, y, r] of [[0, 0, 46], [44, 10, 36], [-40, 12, 34], [10, -26, 34], [-22, -14, 30], [70, 24, 22]]) {
    el('ellipse', { cx: x, cy: y, rx: r, ry: r * 0.7, fill: x % 3 ? '#4a4f63' : '#5b6178' }, storm);
  }
  const bolt = el('path', { d: 'M20 22 L4 62 L22 56 L8 100 L46 44 L26 50 L40 22 Z', fill: '#ffe45c' }, storm);

  const animals = {};
  const animal = (kind) => (animals[kind] ??= ANIMALS[kind](actors));
  const actors = el('g', {}, svg);
  const flowGlow = el('path', { opacity: 0.35 }, svg);
  const flow = el('path', {}, svg);
  const flowTop = el('path', { fill: 'none', 'stroke-width': 3, 'stroke-linecap': 'round' }, svg);
  const fx = el('g', {}, svg); // rocks, stars, dust and other small things

  let w = 0;
  let h = 0;
  let groundY = 0;
  let frame = null;
  let last = 0;
  let time = 0; // seconds
  let scroll = 0; // pixels
  let phase = 0; // leg cycle
  let speed = 70; // pixels per second
  let theme = 'volcano';
  let story = STORIES.volcano;
  let danger = START_DANGER;
  let shown = START_DANGER; // the danger on the screen, which follows `danger` smoothly
  let scared = 0; // seconds that remain
  let happy = 0; // seconds that remain
  let jumps = 0; // jumps that remain in a celebration
  let jumpT = 0;
  let shake = 0;
  let growth = 0; // the size of the baby in the "baby" story, 0 to 1
  const particles = [];

  const calm = () => story.threat === 'none';
  const floats = () => story.world === 'sky' || story.world === 'sea';

  function layout() {
    const box = container.getBoundingClientRect();
    if (!box.width || !box.height) return;
    w = box.width;
    h = box.height;
    // In the sea, the ground is a strip of sand at the bottom. In the sky, there is no ground.
    groundY = story.world === 'sea' ? h - 22 : story.world === 'sky' ? h + 60 : h - BAND + 34;
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    skyRect.setAttribute('width', w);
    skyRect.setAttribute('height', h);
    sun.setAttribute('cx', w - 46);
    sun.setAttribute('cy', 34);
    ground.setAttribute('y', groundY);
    ground.setAttribute('width', w);
    ground.setAttribute('height', Math.max(0, h - groundY));
    groundTop.setAttribute('y', groundY);
    groundTop.setAttribute('width', w);
    const craterX = Math.max(64, w * 0.15);
    const craterY = 40;
    const landY = h - BAND + 34;
    volcano.setAttribute('transform', `translate(${craterX} ${craterY}) scale(${(landY - craterY) / 250})`);
    glow.setAttribute('cx', craterX);
    glow.setAttribute('cy', craterY);
    glow.setAttribute('rx', w * 0.45);
    glow.setAttribute('ry', h * 0.4);
    draw();
  }

  const SHAPES = {
    rock: () => el('circle', { r: 3 + Math.random() * 4, fill: Math.random() < 0.5 ? '#ff7a1a' : '#5b4638' }, fx),
    star: () => el('path', { d: 'M0 -7 L2 -2 L7 0 L2 2 L0 7 L-2 2 L-7 0 L-2 -2 Z', fill: '#ffd43b' }, fx),
    dust: () => el('circle', { r: 4, fill: 'var(--dust)' }, fx),
    drop: () => el('circle', { r: 3, fill: '#bfe6ff' }, fx),
    flake: () => el('circle', { r: 1.5 + Math.random() * 2, fill: '#fff' }, fx),
    bubble: () => el('circle', { r: 2 + Math.random() * 4, fill: 'none', stroke: '#e3f6ff', 'stroke-width': 1.3 }, fx),
    leaf: () => el('path', { d: 'M0 -8 Q7 0 0 8 Q-7 0 0 -8 Z', fill: '#3f9a4b' }, fx),
    meteor: () => {
      const g = el('g', {}, fx);
      el('path', { d: 'M0 0 L-34 -44 L-20 -46 Z', fill: '#ffb22e', opacity: 0.7 }, g);
      el('circle', { r: 7, fill: '#ff6a1a' }, g);
      el('circle', { r: 3.5, fill: '#ffe27a' }, g);
      return g;
    },
  };
  // Gravity of each kind of particle, in pixels per second squared.
  const GRAVITY = { rock: 520, star: 240, drop: 420, leaf: 60, dust: 0, flake: 0, bubble: 0, meteor: 0 };

  function spawn(kind, x, y, vx, vy, life) {
    particles.push({ kind, node: SHAPES[kind](), x, y, vx, vy, life, age: 0 });
  }

  function heroX() {
    return calm() ? w * 0.62 : w * (0.8 - 0.5 * shown);
  }
  // The level of the feet of an animal on the ground, or of the middle of an animal that floats.
  function heroY() {
    return floats() ? h - 62 : groundY + 44;
  }
  // The position of the front of the danger.
  function frontX(gap) {
    return (shown / MAX_DANGER) * (heroX() - gap);
  }

  function draw() {
    if (!w) return;
    const tile = (layer, factor, y) => layer.setAttribute('transform', `translate(${-((scroll * factor) % TILE)} ${y})`);
    const landY = h - BAND + 34;
    tile(farHills, 0.12, landY);
    tile(nearHills, 0.3, landY);
    tile(plants, 1, groundY);
    tile(marks, 1, groundY);
    tile(clouds, 0.5, h - 20);
    const erupts = theme === 'volcano';
    glow.setAttribute('opacity', erupts ? 0.25 + shown * 0.8 : story.threat === 'meteors' ? 0.2 + shown * 0.5 : 0);
    smoke.forEach((c, i) => {
      const p = (time * 0.22 + i / smoke.length) % 1;
      c.setAttribute('cx', Math.sin(p * 5 + i) * 10 + p * 26);
      c.setAttribute('cy', -10 - p * 70);
      c.setAttribute('r', 9 + p * 16);
      c.setAttribute('opacity', 0.55 * (1 - p));
    });
    crater.setAttribute('fill', erupts && scared > 0.6 ? '#fff0a8' : '#ffb238');

    // The hero
    const x = heroX();
    const y = heroY();
    const run = Math.min(1, speed / 220);
    const jump = jumps > 0 || jumpT > 0 ? Math.sin(Math.min(1, jumpT) * Math.PI) * 34 : 0;
    const sx = shake > 0 ? Math.sin(time * 70) * shake * 5 : 0;
    const afraid = !calm() && (scared > 0 || shown > 0.6);
    const mood = { afraid, happy: happy > 0, roar: scared > 0.5 };
    for (const [kind, a] of Object.entries(animals)) {
      const used = kind === story.hero || kind === story.chaser || (kind === 'baby' && theme === 'baby');
      a.g.style.display = used ? '' : 'none';
    }
    const hero = animal(story.hero);
    const drift = floats() ? Math.sin(time * 2.2) * 5 : 0;
    const tilt = hero.lean ? 4 + 6 * run : floats() ? -4 * run : 0;
    hero.g.setAttribute('transform', `translate(${x + sx} ${y - jump + drift}) rotate(${tilt}) scale(0.85)`);
    hero.pose(phase, run, mood);
    shadow.setAttribute('cx', x);
    shadow.setAttribute('cy', y + 3);
    shadow.setAttribute('rx', 30 - jump * 0.3);

    // The baby of the "baby" story walks behind the hero and grows.
    if (theme === 'baby') {
      const baby = animal('baby');
      const s = 0.3 + 0.4 * growth;
      baby.g.setAttribute('transform', `translate(${x - 78 - 30 * growth} ${y}) rotate(4) scale(${s})`);
      baby.pose(phase * 1.4 + 1, run, { afraid: false, happy: happy > 0 });
    }

    // An animal that runs or swims behind the hero.
    if (story.threat === 'chaser') {
      const chaser = animal(story.chaser);
      const big = story.chaser === 'thief' ? 0.72 : 1.12;
      const px = Math.max(-80, frontX(84) - 34);
      chaser.g.setAttribute('transform', `translate(${px} ${y + (floats() ? Math.sin(time * 2.6) * 4 : 2)}) rotate(${chaser.lean ? 6 + 5 * run : 0}) scale(${big})`);
      chaser.pose(phase + 1.7, Math.min(1, run + 0.3), mood);
    }

    // A storm cloud that flies behind the hero.
    storm.style.display = story.threat === 'storm' ? '' : 'none';
    if (story.threat === 'storm') {
      storm.setAttribute('transform', `translate(${Math.max(-60, frontX(110) - 50)} ${h - BAND + 6 + Math.sin(time * 1.4) * 4})`);
      bolt.style.display = scared > 0.9 || (shown > 0.6 && Math.sin(time * 9) > 0.86) ? '' : 'none';
    }

    // A flow from the left edge with a wave on its surface: lava, water or snow.
    const flows = story.threat === 'flow';
    for (const part of [flow, flowGlow, flowTop]) part.style.display = flows ? '' : 'none';
    if (flows) {
      const front = Math.max(26, frontX(66));
      const top = groundY + 16 - (story.flow === 'snow' ? 34 : 0);
      let d = `M-10 ${h + 10} L-10 ${top}`;
      let line = '';
      for (let px = 0; px <= front - 14; px += 12) {
        const py = top + Math.sin(px / 15 - time * 3.2) * 3.5 + Math.sin(px / 37 + time * 1.7) * 2.5;
        d += ` L${px} ${py.toFixed(1)}`;
        line += `${line ? ' L' : 'M'}${px} ${(py + 2).toFixed(1)}`;
      }
      const bulge = Math.sin(time * 2.4) * 3;
      d += ` Q${front + 8 + bulge} ${top + 2} ${front + 6 + bulge} ${top + 26} Q${front + 12 + bulge} ${h} ${front - 6} ${h + 10} Z`;
      flow.setAttribute('d', d);
      flowGlow.setAttribute('d', d);
      flowGlow.setAttribute('transform', 'translate(7 -5)');
      flowTop.setAttribute('d', line || 'M0 0');
    }

    for (const p of particles) {
      const turn = p.kind === 'meteor' || p.kind === 'bubble' || p.kind === 'flake' ? 0 : p.age * 260;
      p.node.setAttribute('transform', `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) rotate(${turn.toFixed(0)})`);
      p.node.setAttribute('opacity', p.kind === 'meteor' ? 1 : Math.max(0, 1 - p.age / p.life));
    }
  }

  // A meteor falls to the point (x, ground).
  function dropMeteor(x) {
    const fall = 0.7;
    const y = groundY + 30 + Math.random() * 30;
    spawn('meteor', x - 200 * fall, y - 320 * fall, 200, 320, fall);
  }

  // Things that occur all the time in a story.
  function ambient(dt) {
    const chance = (perSecond) => Math.random() < dt * perSecond;
    if (story.world === 'snow' && chance(26)) spawn('flake', Math.random() * (w + 120), -6, -50 - Math.random() * 30, 60 + Math.random() * 50, 5);
    if (story.world === 'sea' && chance(5)) spawn('bubble', Math.random() * w, h, 0, -40 - Math.random() * 40, 5);
    if (story.threat === 'meteors' && chance(0.8 + shown * 3)) dropMeteor(Math.random() * Math.max(40, frontX(50)));
    if (story.flow === 'water' && chance(8)) spawn('drop', Math.max(26, frontX(66)), groundY + 20, 40 + Math.random() * 60, -80 - Math.random() * 80, 0.6);
    if (story.flow === 'snow' && chance(20)) spawn('flake', Math.random() * Math.max(26, frontX(66)), groundY - 30 + Math.random() * 60, 90, -20 + Math.random() * 40, 0.8);
    // Dust behind the feet when an animal runs fast on the ground.
    if (!floats() && speed > 150 && chance(14)) spawn('dust', heroX() - 22, heroY(), -40 - Math.random() * 40, -20 - Math.random() * 20, 0.5);
    if (story.world === 'sea' && speed > 150 && chance(12)) spawn('bubble', heroX() - 40, heroY(), -50, -30, 0.8);
  }

  function step(dt) {
    time += dt;
    shown += (danger - shown) * Math.min(1, dt * 2.2);
    const normal = calm() ? 45 : 70 + 60 * shown;
    speed += (normal - speed) * Math.min(1, dt * 0.9); // return to the normal speed
    scroll += speed * dt;
    phase += dt * (5 + speed / 16);
    scared = Math.max(0, scared - dt);
    happy = Math.max(0, happy - dt);
    shake = Math.max(0, shake - dt * 2.2);
    if (jumps > 0) {
      jumpT += dt * 2.6;
      if (jumpT >= 1) {
        jumps--;
        jumpT = 0;
      }
    }
    ambient(dt);
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.age += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += GRAVITY[p.kind] * dt;
      if (p.kind === 'bubble' || p.kind === 'flake') p.x += Math.sin(p.age * 5 + p.y / 20) * 12 * dt;
      if (p.age >= p.life) {
        if (p.kind === 'meteor') {
          for (let k = 0; k < 6; k++) spawn('rock', p.x, p.y, (Math.random() - 0.5) * 220, -90 - Math.random() * 150, 0.7);
        }
        p.node.remove();
        particles.splice(i, 1);
      }
    }
  }

  function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    step(dt);
    draw();
    frame = requestAnimationFrame(loop);
  }

  // With "reduce motion", the picture does not move. It changes only after an answer.
  function still() {
    if (frame != null) return;
    shown = danger;
    for (const p of particles.splice(0)) p.node.remove();
    draw();
  }

  function applyStory() {
    svg.setAttribute('class', `scenesvg world-${story.world} story-${theme}`);
    const f = FLOWS[story.flow];
    if (f) {
      flow.setAttribute('fill', f.fill ?? `url(#${ids.lava})`);
      flow.setAttribute('opacity', f.opacity);
      flowTop.setAttribute('stroke', f.top);
      flowGlow.setAttribute('fill', f.glow);
    }
    for (const p of particles.splice(0)) p.node.remove();
    layout();
  }

  const resize = new ResizeObserver(layout);
  resize.observe(container);

  return {
    start() {
      layout();
      if (reducedMotion() || frame != null) return still();
      last = performance.now();
      frame = requestAnimationFrame(loop);
    },
    stop() {
      cancelAnimationFrame(frame);
      frame = null;
    },
    /** The name of the story in use: one of THEMES. */
    get theme() {
      return theme;
    },
    /** The text when the danger gets the hero. */
    get loseText() {
      return story.lose;
    },
    /**
     * Start again. Without `name`, the scene selects a story at random, not the same as before.
     * `from` is the danger at the start.
     */
    reset(name, from = START_DANGER) {
      const others = THEMES.filter((t) => t !== theme);
      theme = THEMES.includes(name) ? name : others[Math.floor(Math.random() * others.length)];
      story = STORIES[theme];
      danger = shown = Math.max(0, Math.min(MAX_DANGER, from));
      scared = happy = jumps = jumpT = shake = growth = 0;
      applyStory();
      still();
    },
    /** Set the danger directly: 0 (the danger is far) to 1 (the danger covers the hero). */
    set(value) {
      danger = Math.max(0, Math.min(1.05, value));
      still();
    },
    /** A correct answer: the hero moves faster and the danger falls behind by `step`. */
    correct(step = 0.14) {
      danger = Math.max(0, danger - step);
      speed = 330;
      happy = 1.2;
      scared = 0;
      const x = heroX();
      const y = heroY() - 60;
      for (let i = 0; i < 6; i++) {
        spawn('star', x + 10, y, (Math.random() - 0.3) * 160, -120 - Math.random() * 120, 0.9);
      }
      if (theme === 'baby') {
        growth = Math.min(1, growth + 0.1);
        spawn('leaf', x + 20, y - 10, -150, -60, 0.8); // a leaf for the baby
      }
      still();
    },
    /** A wrong answer: the danger comes nearer by `step`. */
    wrong(step = 0.2) {
      if (step) danger = Math.min(MAX_DANGER, danger + step);
      if (calm()) return still(); // the calm story has no danger
      scared = 1.4;
      happy = 0;
      shake = 1;
      if (theme === 'volcano') {
        const cx = Math.max(64, w * 0.15);
        for (let i = 0; i < 12; i++) {
          spawn('rock', cx, 38, (Math.random() - 0.25) * 320, -200 - Math.random() * 220, 1.5);
        }
      }
      if (story.threat === 'meteors') {
        for (const gap of [70, 120, 170]) dropMeteor(heroX() - gap);
      }
      still();
    },
    /** The level is complete: the hero jumps. */
    celebrate() {
      danger = Math.max(0, danger - 0.3);
      scared = 0;
      happy = 3;
      jumps = 3;
      jumpT = 0;
      if (theme === 'baby') growth = 1;
      still();
    },
  };
}
