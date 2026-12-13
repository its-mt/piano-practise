// The pixel scene: the game scene in an 8-bit style.
//
// It has the same API as `createScene` in scene.js. It draws on a small canvas
// and the browser makes each pixel larger (`image-rendering: pixelated`).
//
// The rules of the style:
//   - one fixed palette of 24 colours, with a second palette for the night,
//   - sprites that are small grids of characters in this file (no image files),
//   - layers that scroll in whole pixels,
//   - sprite animation at 10 frames per second.
//
// The flashcards have no way to lose. A correct answer moves the hero forward.
// A wrong answer moves nothing: the danger only makes a show. A song can pass a
// `step` to `wrong(step)`, and then the danger comes nearer, as in scene.js.

import { STORIES } from './scene.js';

/** The stories that the pixel scene can draw: all the stories of scene.js. */
export const PIXEL_THEMES = Object.keys(STORIES);

const BAND = 120; // CSS pixels: the height of the bottom band, as in scene.js
const MAX_DANGER = 0.85;
const START_DANGER = 0.3;
const SPRITE_FPS = 10;
const DRAW_FPS = 30;
const TILE = 256; // canvas pixels: the width of one tile of a layer that scrolls
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- The palette ----------
// One character is one colour. '.' is transparent.
export const DAY = {
  k: '#1b1b2f', w: '#fcfcfc', e: '#a8b0b8', E: '#5a6070',
  G: '#4cb848', g: '#1f7a3a', l: '#b8e86c', y: '#fce060',
  o: '#f8a020', r: '#e84818', R: '#a02020', m: '#f09090',
  n: '#b8743c', N: '#6c4428', s: '#f0d090', S: '#d8a860',
  c: '#a0e0fc', b: '#58b0f0', B: '#2868c8', D: '#183878',
  p: '#c070d0', P: '#703090', h: '#8cd07c', H: '#48a058',
};
// The night: the same keys with dark values. The hot colours stay bright.
export const NIGHT = {
  k: '#0c0c1c', w: '#d8dcf0', e: '#7880a0', E: '#3c4260',
  G: '#2c8c58', g: '#145040', l: '#78b878', y: '#fce060',
  o: '#f08828', r: '#d03c20', R: '#701c28', m: '#c07080',
  n: '#6c4c48', N: '#3c2838', s: '#54508c', S: '#403c70',
  c: '#2c3c80', b: '#1c2860', B: '#141c48', D: '#0c1030',
  p: '#8050a8', P: '#482870', h: '#2c5068', H: '#1c3c50',
};

// ---------- The sprites ----------
// Each sprite looks to the right. Short rows are permitted.
export const ART = {
  runner: [
    '..............kkkkkkkk',
    '.............kGGGGGGGGk',
    '............kGGGGwwkGGGk',
    '............kGGGGwkkGGGGk',
    '............kGGGGGGGGGGGk',
    '............kGGGGGGGGGGGk',
    '............kGGGGGkkkkkkk',
    '...........gkGGGGGGGGk',
    '..........ggkGGGGGkkkk',
    'k........gggkGGGGk',
    'kk......ggkkGGGGGk',
    'kGk....ggkGGGGGllkkk',
    'kGGk..gkkGGGGGGlllGk',
    '.kGGkkkGGGGGGGlllkkk',
    '.kGGGGGGGGGGGGllllk',
    '..kGGGGGGGGGGGllllk',
    '...kGGGGGGGGGGlllk',
    '....kkGGGGGGGGGkk',
  ],
  herb: [
    '...................kkkkkkk',
    '..................kGGGGGGGk',
    '..................kGGGwwkGGk',
    '..................kGGGwkkGGk',
    '..................kGGGGGGGGk',
    '..................kGGGGGkkkk',
    '..................kGGGGk',
    '..................kGGGk',
    '.................kGGGGk',
    '.................kGGGk',
    'k...............kGGGGk',
    'kk.......kkkkkkkGGGGGk',
    'kGk....kkGGgGGGGGGGGGk',
    'kGGk..kGGGGGGgGGGlllk',
    '.kGGkkGGgGGGGGGGGlllk',
    '.kGGGGGGGGGgGGGGlllk',
    '..kGGGGGGGGGGGGllllk',
    '...kGGGGGGGGGGGlllk',
    '....kkGGGGGGGGGkkk',
  ],
  rex: [
    '...............kkkkkkkkkkk',
    '..............kGGGGGGGGGGGk',
    '.............kGGGkkkGGGGGGGk',
    '.............kGGGGwkGGGGGGGGk',
    '.............kGGGGGGGGGGGGGgk',
    '.............kGGGGGGGGGGGGGGk',
    '.............kGGGwkwkwkwkwkwk',
    '.............kGGGkkkkkkkkkkk',
    '............gkGGGGGGGGGGGk',
    '...........ggkGGGGGGkkkkk',
    'k.........gggkGGGGGk',
    'kk.......ggkkGGGGGGk',
    'kGk....gggkGGGGGGllkkk',
    'kGGk..ggkkGGGGGGGlllGk',
    '.kGGkkkGGGGGGGGlllkkk',
    '.kGGGGGGGGGGGGGGlllk',
    '..kGGGGGGGGGGGGGlllk',
    '..kGGGGGGGGGGGGllllk',
    '...kGGGGGGGGGGGGlllk',
    '....kkGGGGGGGGGGGkk',
  ],
  rexRoar: [
    'kGGGwkwkwkwkwkwk',
    'kGGkRRRRRRRRRRk',
    'kGGkwRwRwRwRwk',
    'kGGGkkkkkkkkk',
  ],
  // The legs of an animal on two legs: four frames. 'G' is the near leg, 'g' is the far leg.
  legs0: [
    '....kggk...kGGGk',
    '...kggk.....kGGGk',
    '..kggk.......kGGk',
    '..kgk........kGGkk',
    '..kkk........kkkkk',
  ],
  legs1: [
    '......kGGGkggk',
    '......kGGGkggk',
    '.......kGGkkgk',
    '.......kGGkkk',
    '.......kkkkk',
  ],
  legs2: [
    '....kGGk...kgggk',
    '...kGGk.....kgggk',
    '..kGGk.......kggk',
    '..kGk........kggkk',
    '..kkk........kkkkk',
  ],
  legs3: [
    '......kgggkGGk',
    '......kgggkGGk',
    '.......kggkkGk',
    '.......kggkkk',
    '.......kkkkk',
  ],
  legsStand: [
    '.....kggk.kGGk',
    '.....kggk.kGGk',
    '.....kggk.kGGk',
    '.....kggkkkGGkk',
    '.....kkkkkkkkkk',
  ],
  plesio: [
    '.........................kkkkk',
    '........................kGGGGGkk',
    '.......................kGGGwwkGGk',
    '......................kGGGGwkkGGk',
    '.....................kGGGkGGGGGGk',
    '....................kGGGk.kkkkkk',
    '...................kGGGk',
    '.........kkkkkkkkkkGGGGk',
    '......kkkGGGGGGGGGGGGGk',
    'k...kkGGGGgGGGGgGGGGGGk',
    'kkkkGGGGGGGGGGGGGGGGGlk',
    'kggGGGGGGgGGGGGGGGlllk',
    '.kkkkGGGGGGGGGGllllkk',
    '.....kkkGllllllllkk',
    '........kkkkkkkkk',
  ],
  flip0: [
    '..kgk.....kgk',
    '.kggk....kggk',
    'kggk....kggk',
    'kkk.....kkk',
  ],
  flip1: [
    '.kkgk....kkgk',
    'kgggk...kgggk',
    'kkkk....kkkk',
  ],
  shark: [
    '..............kk',
    '.............kEk',
    'k...........kEEk',
    'kk.........kEEEkkkkkkk',
    'kEk....kkkkeeeeeeeeeeekkkk',
    'kEEk.kkeeeeeeeeeeeeeeekkkeekk',
    '.kEEkeeeeeeeeeeeeeeeeeeekkeeekk',
    '.kEEkeeeeeeeeeeEeEeEeeewkeeeeeek',
    'kEEk.kkeeeeeeeeEeEeEeeeeeeeekkkk',
    'kEk....kkwwwwwwwwwwwwwwwwkwkwkwk',
    'kk.......kkkwwwwwwwwwwwwwwkkkkk',
    'k...........kkkEEkkkkkkkkk',
    '...............kEEk',
    '................kkk',
  ],
  sharkRoar: [
    'kkkkkkkk',
    'kRRRRRRk',
    'kwRwRwk',
    '.kkkkk',
  ],
  egg: [
    '.kkk',
    'kwwwk',
    'kwwwk',
    'kwswk',
    'kwwwk',
    '.kkk',
  ],
  babyS: [
    '.....kkkkk',
    '....kyyyyyk',
    '....kywkyyk',
    '....kyyyyyk',
    'k...kyykkk',
    'kk.kkyyk',
    'kykkyyysk',
    '.kyyyyssk',
    '..kyyyyk',
  ],
  babyM: [
    '........kkkkkk',
    '.......kyyyyyyk',
    '.......kyywkyyk',
    '.......kyykkyyk',
    '.......kyyyyyyk',
    '.......kyyykkkk',
    'k......kyyyk',
    'kk....kkyyyk',
    'kyk..kyyyyysk',
    'kyykkyyyyyssk',
    '.kyyyyyyyyssk',
    '..kyyyyyyyssk',
    '...kkyyyyykk',
  ],
  bleg0: [
    '..kok.kyk',
    '..kk..kkk',
  ],
  bleg1: [
    '...kykok',
    '...kkkkk',
  ],
  mammoth: [
    '....................kkkkkkk',
    '.........kkkkkkk..kknnnnnnnkk',
    '.......kknnnnnnnkknnnnnnnnnnnk',
    '.....kknnnnnnnnnnnnnnnnnnnnnnnk',
    '....knnnnnnnnnnnnnnnNNNnnnnnnnk',
    '...knnnnnnnnnnnnnnnNNNNNnnwknnk',
    '..knnnnnnnnnnnnnnnnNNNNNnnkknnk',
    '.knnnnnnnnnnnnnnnnnNNNNNnnnnnnk',
    'kkknnnnnnnnnnnnnnnnnNNNnnnnnnnk',
    'kNknnnnnnnnnnnnnnnnnnnnnnnnnnnk',
    'kNknnnnnnnnnnnnnnnnnnnnnkknnnkkkk',
    '.kknnnnnnnnnnnnnnnnnnnnk.knnnkwwk',
    '..kNnNnNnNnNnNnNnNnNnnk..knnnkkwwk',
    '..kNNNNNNNNNNNNNNNNNNnk..knnk.kwwk',
    '..kkNNNNNNNNNNNNNNNNNk...knnkkwwk',
    '....kkkkkkkkkkkkkkkkk....knnkwwk',
    '.........................knnkkk',
    '........................knnk',
    '........................kkk',
  ],
  // The legs of the mammoth: two frames. 'n' is a near leg, 'N' is a far leg.
  mleg0: [
    'knnnk.kNNk.kNNk.knnnk',
    'knnnk.kNNk.kNNk.knnnk',
    'knnnk..kNNkkNNk..knnnk',
    'knnnk..kNNkkNNk..knnnk',
    'kkkkk..kkkkkkkk..kkkkk',
  ],
  mleg1: [
    '.knnnkkNNk..kNNkknnnk',
    '.knnnkkNNk..kNNkknnnk',
    '..knnnkNNk.kNNk.knnnk',
    '..knnnkNNk.kNNk.knnnk',
    '..kkkkkkkk.kkkk.kkkkk',
  ],
  ptero: [
    '................kkk',
    '..............kkrrk',
    '............kkrrrkkkkkk',
    '...........krrrkkooooook',
    '...........kkkkooowkoooookkkkkkkk',
    '.............koookkooooyyyyyyyyyk',
    'k...........kooooooooookkkkkkkkk',
    'kk....kkkkkkooooooooook',
    'kokkkkoooooooooooossk',
    '.kkoooooooooooosssssk',
    '...kkoooooooooosssskk',
    '.....kkkkoooosssskk',
    '.........kkkkkkkk',
  ],
  // The wing of the pterosaur: up, flat and down.
  pwUp: [
    '.kk',
    'krrkk',
    'krrrrkk',
    '.krrrrrkk',
    '.krrRrrrrkk',
    '..krrRrrrrrk',
    '..krrrRrrrrrk',
    '...krrrRrrrrk',
    '...krrrrRrrrrk',
    '....kkkkkkkkkk',
  ],
  pwMid: [
    'kkkkkkkkkkkkkk',
    '.krrrrRRrrrrrk',
    '..kkrrrrrrrrk',
    '....kkkkkkkk',
  ],
  pwDown: [
    '....kkkkkkkkkk',
    '...krrrrRrrrk',
    '...krrrRrrrk',
    '..krrrRrrrk',
    '..krrRrrkk',
    '.krrrrkk',
    '.krrkk',
    'kkkk',
  ],
  bolt: [
    '...yy',
    '..yy',
    '.yyyy',
    '...yy',
    '..yy',
    '.yy',
    '.y',
  ],
  pine: [
    '...g',
    '..gGg',
    '..gwg',
    '.gGGGg',
    '.gGwGg',
    'gGGGGGg',
    'gwGGGwg',
    '...N',
    '...N',
  ],
  palm: [
    '...gg....gg',
    '.gGGGg..gGGGg',
    'gGGlGGggGGlGGg',
    'gG.gGGGGGGg.Gg',
    'g..gGgNNgGg..g',
    '..gGg.NN.gGg',
    '..gg..Nn..gg',
    '......Nn',
    '......nN',
    '......nN',
    '.....nN',
    '.....nN',
    '.....Nn',
    '.....Nn',
    '....NNnn',
  ],
  fern: [
    'G..g..G',
    '.G.g.G',
    '.gGgGg',
    '..GgG',
    '..ggg',
  ],
  rock: [
    '.eee',
    'eeeEE',
    'eeEEEE',
    'EEEEEE',
  ],
  weed: [
    '..G',
    '.G',
    '.Gg',
    '..G',
    '..Gg',
    '.G',
    'gG',
    '.G',
    '.Gg',
    '..G',
    '.gG',
    '.G',
  ],
  coral: [
    'm.m..m',
    'm.mm.m',
    'mmm.mm',
    '.mmmm',
    '..mm',
    '..mm',
  ],
  cloud: [
    '.....wwww',
    '...wwwwwwww..www',
    '.wwwwwwwwwwwwwwwww',
    'wwwwwwwwwwwwwwwwwww',
    '.eewwwwwwwwwwweee',
  ],
  star: [
    '.y',
    'ywy',
    '.y',
  ],
  bubble: [
    '.c',
    'c.c',
    '.c',
  ],
  meteor: [
    'r',
    '.r',
    '..o',
    '...ooo',
    '...oyyo',
    '...oywo',
    '....oo',
  ],
};

/**
 * The animals.
 * body:   the sprite, with an optional list of colour changes
 * legs:   the frames of the legs, for an animal that walks. `stand` is the frame of a still picture.
 * legX, legY: the position of the legs below the body. `slow` halves the speed of the legs.
 * foot:   the column of the middle of the feet (or of the body, for an animal that floats)
 * eye, mouth, sweat: the positions of the small changes for a mood
 */
const BIPED = ['legs0', 'legs1', 'legs2', 'legs3'];
const ANIMALS = {
  runner: { body: 'runner', legs: BIPED, stand: 'legsStand', foot: 10, eye: [17, 1], mouth: [19, 7], sweat: [11, 2] },
  herb: { body: 'herb', swap: { G: 'o', g: 'r', l: 's' }, legs: BIPED, stand: 'legsStand', foot: 10, eye: [22, 1], mouth: [24, 5], sweat: [16, 2] },
  mom: { body: 'runner', swap: { G: 'm', g: 'R', l: 's' }, legs: BIPED, stand: 'legsStand', foot: 10, eye: [17, 1], mouth: [19, 7], mouthKey: 'R', sweat: [11, 2], carry: ['egg', 18, 9] },
  rex: { body: 'rex', swap: { G: 'p', g: 'P', l: 's' }, legs: BIPED, stand: 'legsStand', legX: 1, foot: 11, hunter: true, roar: ['rexRoar', 13, 6] },
  thief: { body: 'runner', swap: { G: 'p', g: 'P', l: 'c' }, legs: BIPED, stand: 'legsStand', foot: 10, hunter: true, brow: [16, 1] },
  babyS: { body: 'babyS', swap: { o: 'o' }, legs: ['bleg0', 'bleg1'], stand: 'bleg0', slow: true, foot: 5, mouth: [7, 4] },
  babyM: { body: 'babyM', legs: ['bleg0', 'bleg1'], stand: 'bleg0', legX: 2, slow: true, foot: 7, mouth: [11, 5] },
  mammoth: { body: 'mammoth', legs: ['mleg0', 'mleg1'], stand: 'mleg0', legX: 2, legY: 15, slow: true, foot: 13, eye: [25, 4], sweat: [20, 0] },
  ptero: { body: 'ptero', wings: [['pwUp', 3, -2], ['pwMid', 1, 6], ['pwDown', 3, 9], ['pwMid', 1, 6]], foot: 14, mid: 8, mouth: [24, 6], sweat: [10, 1] },
  plesio: { body: 'plesio', flippers: [8, 12], foot: 16, mid: 10, eye: [27, 1], mouth: [29, 5], sweat: [21, 2] },
  shark: { body: 'shark', foot: 16, mid: 7, hunter: true, roar: ['sharkRoar', 24, 9] },
};

// A small random generator with a seed, so that the picture is the same each time.
function seeded(seed) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

function makeCanvas(width, height) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, width);
  c.height = Math.max(1, height);
  return c;
}

/** Draw the rows of a sprite on a new canvas with the colours of `pal`. */
export function bake(rows, pal, swap = {}) {
  const c = makeCanvas(Math.max(...rows.map((r) => r.length)), rows.length);
  const ctx = c.getContext('2d');
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      if (ch === '.') continue;
      ctx.fillStyle = pal[swap[ch] ?? ch];
      ctx.fillRect(x, y, 1, 1);
    }
  });
  return c;
}

/**
 * Make the pixel scene in `container`.
 * @returns {{theme, loseText, start, stop, reset, set, correct, wrong, celebrate}}
 */
export function createPixelScene(container) {
  const canvas = document.createElement('canvas');
  canvas.className = 'pixelscene';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:absolute;left:0;bottom:0;image-rendering:pixelated;';
  if (getComputedStyle(container).position === 'static') container.style.position = 'relative';
  container.style.overflow = 'hidden';
  container.append(canvas);
  const ctx = canvas.getContext('2d');

  let scale = 3; // CSS pixels for each canvas pixel
  let W = 0;
  let H = 0;
  let groundY = 0; // the top of the ground
  let landY = 0; // the base of the hills
  let frame = null;
  let last = 0;
  let lastDraw = 0;
  let time = 0; // seconds
  let scroll = 0; // canvas pixels
  let speed = 24; // canvas pixels per second
  let theme = 'volcano';
  let story = STORIES.volcano;
  let danger = START_DANGER;
  let shown = START_DANGER; // the danger on the screen, which follows `danger`
  let scared = 0; // seconds that remain
  let happy = 0; // seconds that remain
  let jumps = 0; // jumps that remain in a celebration
  let jumpT = 0;
  let shake = 0;
  let growth = 0; // the size of the baby in the "baby" story, 0 to 1
  let pal = DAY;
  let layers = null; // the tiles of the layers that scroll
  const sprites = new Map();
  const particles = [];

  const sea = () => story.world === 'sea';
  const sky = () => story.world === 'sky';
  const snow = () => story.world === 'snow';
  const floats = () => sea() || sky();
  const calm = () => story.threat === 'none';
  const px = (n) => Math.round(n / scale); // CSS pixels to canvas pixels

  function sprite(name, swap) {
    const key = name + (swap ? JSON.stringify(swap) : '');
    let s = sprites.get(key);
    if (!s) sprites.set(key, (s = bake(ART[name], pal, swap)));
    return s;
  }
  const put = (img, x, y) => ctx.drawImage(img, Math.round(x), Math.round(y));
  function rect(x, y, w, h, key) {
    ctx.fillStyle = pal[key];
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  }
  // A filled circle with hard edges. With `dither`, it has holes in a check pattern.
  function disc(target, cx, cy, r, key, dither) {
    target.fillStyle = pal[key];
    for (let y = -r; y <= r; y++) {
      const half = Math.round(Math.sqrt(r * r - y * y));
      for (let x = -half; x <= half; x++) {
        if (!dither || (cx + x + cy + y) % 2 === 0) target.fillRect(cx + x, cy + y, 1, 1);
      }
    }
  }
  // Bands of flat colour with a check pattern between them. `bands`: [key, end] with end from 0 to 1.
  function bands(list, height) {
    let top = 0;
    list.forEach(([key, end], i) => {
      const bottom = Math.round(end * height);
      rect(0, top, W, bottom - top, key);
      const next = list[i + 1];
      if (next) {
        ctx.fillStyle = pal[next[0]];
        for (let row = 0; row < 3; row++) {
          const y = bottom - 3 + row;
          const gap = row === 0 ? 4 : 2;
          for (let x = (row * 2 + y) % gap; x < W; x += gap) if (row < 2 || x % 4 !== 1) ctx.fillRect(x, y, 1, 1);
        }
      }
      top = bottom;
    });
  }

  // ---------- The layers that scroll ----------
  // A line of hills that repeats after TILE pixels.
  function hillTile(seed, low, high, key, decorate) {
    const c = makeCanvas(TILE, high + 24);
    const t = c.getContext('2d');
    const r = seeded(seed);
    const a = r() * 6;
    const b = r() * 6;
    const heights = [];
    for (let x = 0; x < TILE; x += 2) {
      const wave = Math.sin((x / TILE) * Math.PI * 4 + a) * 0.6 + Math.sin((x / TILE) * Math.PI * 10 + b) * 0.4;
      const height = Math.round(low + (high - low) * (0.5 + 0.5 * wave));
      heights.push(height);
      t.fillStyle = pal[key];
      t.fillRect(x, c.height - height, 2, height);
    }
    decorate?.(t, c.height, heights, r);
    return c;
  }

  // A tile of clouds for the sky world. `size` is the scale of the clouds.
  function cloudTile(seed, height, size, step) {
    const c = makeCanvas(TILE, height);
    const t = c.getContext('2d');
    t.imageSmoothingEnabled = false;
    const r = seeded(seed);
    const img = sprite('cloud');
    for (let x = 4; x < TILE - img.width * size; x += step + Math.floor(r() * step)) {
      t.drawImage(img, x, Math.floor(r() * (height - img.height * size)), img.width * size, img.height * size);
    }
    return c;
  }

  function buildLayers() {
    sprites.clear();
    if (sky()) {
      layers = { far: cloudTile(5, Math.round(H * 0.7), 1, 34), near: cloudTile(8, px(BAND) + 20, 2, 60), floor: makeCanvas(1, 1) };
      return;
    }
    const plant = (name) => (t, base, heights, r) => {
      for (let x = 10; x < TILE - 16; x += 40 + Math.floor(r() * 36)) {
        const img = sprite(name);
        t.drawImage(img, x, base - heights[(x + (img.width >> 1)) >> 1] - img.height + 2);
      }
    };
    const far = sea() ? hillTile(11, px(20), px(64), 'D') : hillTile(11, px(26), px(70), snow() ? 'e' : 'h');
    const near = sea()
      ? hillTile(23, px(6), px(26), 'B', (t, base, heights, r) => {
        for (let x = 12; x < TILE - 8; x += 22 + Math.floor(r() * 30)) {
          const img = sprite(r() < 0.35 ? 'coral' : 'weed');
          t.drawImage(img, x, base - heights[x >> 1] - img.height + 3);
        }
      })
      : hillTile(23, px(8), px(34), snow() ? 'w' : 'H', plant(snow() ? 'pine' : 'palm'));
    // The things on the ground: plants, rocks and marks.
    const floorH = Math.max(8, H - groundY + 8);
    const floor = makeCanvas(TILE, floorH);
    const t = floor.getContext('2d');
    const r = seeded(43);
    for (let x = 6; x < TILE - 10; x += 18 + Math.floor(r() * 34)) {
      const img = sprite(r() < 0.3 || snow() ? 'rock' : sea() ? 'coral' : 'fern');
      t.drawImage(img, x, 8 - img.height + 1);
    }
    t.fillStyle = pal[sea() ? 'S' : snow() ? 'e' : 'n'];
    for (let x = 3; x < TILE - 8; x += 14 + Math.floor(r() * 22)) {
      t.fillRect(x, 8 + 4 + Math.floor(r() * Math.max(1, floorH - 14)), 3 + Math.floor(r() * 4), 1);
    }
    layers = { far, near, floor };
  }

  function tile(img, factor, bottom) {
    const off = Math.floor(scroll * factor) % TILE;
    for (let x = -off; x < W; x += TILE) ctx.drawImage(img, x, bottom - img.height);
  }

  function layout() {
    const box = container.getBoundingClientRect();
    if (!box.width || !box.height) return;
    // The hero must stay in the bottom band, so the largest scale is 3.
    scale = box.width < 480 ? 2 : 3;
    W = Math.ceil(box.width / scale);
    H = Math.ceil(box.height / scale);
    canvas.width = W;
    canvas.height = H;
    canvas.style.width = W * scale + 'px';
    canvas.style.height = H * scale + 'px';
    landY = H - px(BAND) + px(34);
    groundY = sea() ? H - px(22) : landY;
    layers = null;
    draw();
  }

  // ---------- Positions ----------
  const heroX = () => Math.round(calm() ? W * 0.62 : W * (0.8 - 0.5 * shown));
  // The level of the feet of an animal on the ground, or of the middle of an animal that floats.
  const heroY = () => (floats() ? H - px(62) : H - px(42));
  // The position of the front of the danger.
  const frontX = (gap) => (shown / MAX_DANGER) * (heroX() - gap);
  const craterX = () => Math.max(px(64), Math.round(W * 0.15));
  const craterY = () => px(40);

  // ---------- Particles ----------
  // Gravity of each kind of particle, in canvas pixels per second squared.
  const GRAVITY = { rock: 170, star: 80, drop: 140, leaf: 20, dust: 0, flake: 0, bubble: 0, meteor: 0 };
  function spawn(kind, x, y, vx, vy, life) {
    particles.push({ kind, x, y, vx, vy, life, age: 0, hot: Math.random() < 0.5 });
  }
  function dropMeteor(x) {
    const fall = 0.7;
    const y = groundY + 8 + Math.random() * 10;
    spawn('meteor', x - 66 * fall, y - 106 * fall, 66, 106, fall);
  }
  function drawParticles() {
    const tick = Math.floor(time * SPRITE_FPS);
    for (const p of particles) {
      // A particle near its end flickers. There is no transparency in this style.
      if (p.kind !== 'meteor' && p.age > p.life * 0.7 && tick % 2) continue;
      const x = Math.round(p.x);
      const y = Math.round(p.y);
      if (p.kind === 'star') put(sprite('star'), x - 1, y - 1);
      else if (p.kind === 'bubble') put(sprite('bubble'), x - 1, y - 1);
      else if (p.kind === 'meteor') put(sprite('meteor'), x - 5, y - 5);
      else if (p.kind === 'rock') rect(x, y, 2, 2, p.hot ? 'o' : 'N');
      else if (p.kind === 'drop') rect(x, y, 1, 2, 'w');
      else if (p.kind === 'flake') rect(x, y, 1, 1, 'w');
      else if (p.kind === 'leaf') rect(x, y, 2, 2, 'G');
      else rect(x, y, p.age < p.life * 0.5 ? 2 : 1, p.age < p.life * 0.5 ? 2 : 1, snow() ? 'e' : 's');
    }
  }

  // ---------- The parts of the picture ----------
  function drawSky() {
    if (sea()) {
      bands([['c', 0.12], ['b', 0.5], ['B', 1]], H);
      // The surface of the sea: a line of light that moves.
      const tick = Math.floor(time * 4);
      for (let x = 0; x < W; x += 2) rect(x, (Math.floor(x / 6) + tick) % 3 === 0 ? 1 : 0, 2, 1, 'w');
      return;
    }
    const night = pal === NIGHT;
    if (sky()) bands([['b', 0.5], ['c', 1]], H);
    else if (snow()) bands([['b', 0.45], ['c', 1]], landY);
    else if (theme === 'meteors') bands([['D', 0.3], ['P', 0.6], ['r', 0.85], ['o', 1]], landY);
    else if (theme === 'volcano') bands([['b', 0.35], ['c', 0.75], ['s', 1]], landY);
    else bands([['b', 0.4], ['c', 1]], landY);
    if (night || theme === 'meteors') {
      // Stars at fixed positions. Some of them blink.
      const r = seeded(77);
      const tick = Math.floor(time * 2);
      for (let i = 0; i < 26; i++) {
        const x = Math.floor(r() * W);
        const y = Math.floor(r() * landY * 0.55);
        if ((i + tick) % 7) rect(x, y, 1, 1, i % 3 ? 'w' : 'y');
      }
    }
    // The sun or the moon.
    const sx = W - px(46);
    const sy = px(34);
    disc(ctx, sx, sy, px(20), night ? 'w' : 'y');
    if (night) disc(ctx, sx + px(8), sy - px(5), px(15), theme === 'meteors' ? 'D' : 'b'); // the dark part of the moon
    if (theme !== 'volcano' && !sky()) {
      const cloud = sprite('cloud');
      const off = Math.floor(scroll * 0.04);
      for (const [x, y] of [[20, 14], [110, 6], [190, 20]]) {
        put(cloud, ((x - off) % (W + 40) + W + 40) % (W + 40) - 20, px(y * 3));
      }
    }
  }

  // The mountain. It erupts only in the "volcano" story.
  function drawVolcano() {
    const cx = craterX();
    const cy = craterY();
    const k = (landY - cy) / 250;
    const erupts = theme === 'volcano';
    const tick = Math.floor(time * SPRITE_FPS);
    if (erupts) {
      // Smoke: puffs that grow and then break up.
      for (let i = 0; i < 4; i++) {
        const p = (time * 0.22 + i / 4) % 1;
        const x = cx + Math.round(Math.sin(p * 5 + i) * 3 + p * 9);
        disc(ctx, x, cy - 3 - Math.round(p * 22), 3 + Math.round(p * 5), p < 0.5 ? 'E' : 'e', p > 0.7);
      }
    }
    for (let y = cy; y < landY; y++) {
      const t = (y - cy) / (landY - cy);
      const left = cx - Math.round(((38 + 162 * t) * k) / 2) * 2;
      const right = cx + Math.round(((38 + 192 * t) * k) / 2) * 2;
      rect(left, y, right - left, 1, 'N');
      // The side in the shade: the outline colour in a check pattern.
      const shade = cx + Math.round(((8 + 100 * t) * k) / 2) * 2;
      ctx.fillStyle = pal.k;
      for (let x = shade + ((y + shade) % 2); x < right; x += 2) ctx.fillRect(x, y, 1, 1);
      if (!erupts && t < 0.09) {
        const edge = Math.round(Math.abs(Math.sin(y * 1.7)) * 3);
        rect(left + edge, y, right - left - edge * 2, 1, 'w'); // snow on the top
      }
    }
    if (!erupts) return;
    // Two lines of lava on the side.
    for (let y = cy + 2; y < landY; y++) {
      const x = cx - 5 + Math.round(Math.sin(y / 7) * 3) - Math.round((y - cy) * 0.12);
      rect(x, y, 3, 1, (y + tick) % 6 < 2 ? 'y' : 'o');
      rect(x + 3, y, 1, 1, 'r');
      if (y < cy + (landY - cy) * 0.4) rect(cx + 6 + Math.round(Math.sin(y / 5) * 2 + (y - cy) * 0.1), y, 2, 1, 'o');
    }
    const half = Math.round(38 * k);
    rect(cx - half, cy - 1, half * 2, 2, scared > 0.6 && tick % 2 ? 'w' : 'y');
    rect(cx - half - 1, cy + 1, half * 2 + 2, 1, 'o');
  }

  function drawGround() {
    if (sea()) {
      rect(0, groundY, W, H - groundY, 's');
      rect(0, groundY, W, 1, 'w');
    } else if (snow()) {
      rect(0, groundY, W, H - groundY, 'w');
      rect(0, groundY, W, 1, 'c');
    } else {
      rect(0, groundY, W, H - groundY, 'S');
      rect(0, groundY, W, 2, 'G');
      // Grass with small points, which scroll with the ground.
      const off = Math.floor(scroll) % 8;
      for (let x = -off; x < W; x += 8) {
        rect(x + 1, groundY - 1, 1, 1, 'G');
        rect(x + 5, groundY, 2, 1, 'l');
        rect(x + 3, groundY + 2, 1, 1, 'G');
      }
    }
    tile(layers.floor, 1, groundY - 8 + layers.floor.height);
  }

  // A flow from the left edge: lava or water. The surface moves in steps.
  function drawFlow() {
    const [top1, top2, body, deep] = { lava: ['y', 'o', 'r', 'R'], water: ['w', 'c', 'b', 'B'], snow: ['w', 'w', 'c', 'e'] }[story.flow];
    const front = Math.max(8, Math.round(frontX(22)));
    const top = groundY + px(16) - (story.flow === 'snow' ? px(30) : 0); // the snow is high
    const tick = Math.floor(time * SPRITE_FPS);
    const round = [0, 0, 1, 2, 4, 7]; // the round shape of the front
    for (let x = 0; x < front; x += 1) {
      const wave = Math.round(Math.sin((x >> 1) / 2.5 - tick * 0.35) * 1.2 + Math.sin((x >> 1) / 6 + tick * 0.2));
      const fromFront = front - 1 - x;
      const y = top + wave + (fromFront < 6 ? round[5 - fromFront] : 0);
      rect(x, y, 1, 1, top1);
      rect(x, y + 1, 1, 2, top2);
      rect(x, y + 3, 1, H - y - 3, body);
      // The deep part, with a check pattern at its top.
      const d = top + 10 + ((x + tick) >> 2) % 2;
      if ((x + d) % 2 === 0) rect(x, d, 1, 1, deep);
      rect(x, d + 1, 1, H - d, deep);
    }
    // Bright points that move in the flow.
    const r = seeded(9);
    for (let i = 0; i < 10; i++) {
      const x = Math.floor(r() * 200 + tick * 0.6) % Math.max(8, front - 4);
      const y = top + 5 + Math.floor(r() * Math.max(1, H - top - 6));
      if ((i + tick) % 5 < 3) rect(x, y, 2, 1, top2);
    }
  }

  /** Draw one animal. (x, y) is the middle of its feet, or the middle of its body if it floats. */
  function drawAnimal(kind, x, y, tick, mood) {
    const a = ANIMALS[kind];
    const body = sprite(a.body, a.swap);
    const left = x - a.foot;
    const moves = frame != null;
    const wag = moves ? Math.floor(tick / 3) % 2 : 0; // the tail moves up and down by one pixel
    let top = y - (a.mid ?? 0);
    if (a.legs) {
      const beat = a.slow ? tick >> 1 : tick;
      const legs = sprite(moves ? a.legs[beat % a.legs.length] : a.stand, a.swap);
      const legTop = y - legs.height + 1;
      top = legTop - (a.legY ?? body.height) + (moves && beat % 2 ? -1 : 0);
      put(legs, left + (a.legX ?? 0), legTop);
    }
    if (a.flippers) put(sprite('flip' + ((tick >> 1) % 2)), left + a.flippers[0], top + a.flippers[1]);
    ctx.drawImage(body, 0, 0, 5, body.height, left, top + wag, 5, body.height);
    ctx.drawImage(body, 5, 0, body.width - 5, body.height, left + 5, top, body.width - 5, body.height);
    if (a.wings) {
      const [name, wx, wy] = a.wings[moves ? (tick >> 1) % a.wings.length : 0];
      put(sprite(name, a.swap), left + wx, top + wy);
    }
    if (a.carry) put(sprite(a.carry[0]), left + a.carry[1], top + a.carry[2]);
    overlays(a, left, top, mood, tick);
  }

  // The small changes for a mood: the eye, the mouth, the sweat and the open mouth of a hunter.
  function overlays(a, left, top, mood, tick) {
    if (a.hunter) {
      if (a.roar && mood.roar) put(sprite(a.roar[0], a.swap), left + a.roar[1], top + a.roar[2]);
      if (a.brow) rect(left + a.brow[0], top + a.brow[1], 3, 1, 'k'); // an angry brow
      return;
    }
    if (mood.afraid) {
      if (a.eye) {
        const [ex, ey] = a.eye;
        rect(left + ex, top + ey, 3, 3, 'w');
        rect(left + ex, top + ey + 1, 1, 1, 'k'); // the animal looks back at the danger
      }
      const [sx, sy] = a.sweat;
      const fall = tick % 4;
      rect(left + sx - fall, top + sy + fall, 1, 2, 'c');
      rect(left + sx - 3 + (fall >> 1), top + sy - 2 + fall, 1, 1, 'c');
    }
    if (mood.happy && a.mouth) rect(left + a.mouth[0], top + a.mouth[1], 2, 1, a.mouthKey ?? 'm');
  }

  // The storm of the "flying" story: a dark cloud with lightning.
  function drawStorm(tick) {
    const x = Math.max(-20, Math.round(frontX(37)) - 17);
    const y = H - px(BAND) + 12 + (frame != null ? Math.round(Math.sin(time * 1.4) * 1.3) : 0);
    if (scared > 0.9 || (shown > 0.6 && tick % 10 < 2)) put(sprite('bolt'), x + 2, y + 7);
    for (const [dx, dy, r, key] of [[3, -6, 7, 'e'], [-6, -3, 6, 'e'], [0, 0, 9, 'E'], [11, 2, 7, 'E'], [-10, 3, 7, 'E'], [18, 5, 5, 'E']]) {
      disc(ctx, x + dx, y + dy, r, key);
    }
    disc(ctx, x + 2, y + 5, 5, 'k', true); // the dark part below
  }

  function draw() {
    if (!W) return;
    const want = document.documentElement.dataset.theme === 'dark' ? NIGHT : DAY;
    if (want !== pal || !layers) {
      pal = want;
      buildLayers();
    }
    const tick = Math.floor(time * SPRITE_FPS);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    // A wrong answer moves the complete picture by one pixel for a short time.
    if (shake > 0.5 && frame != null) ctx.translate(tick % 2 ? 1 : -1, 0);

    drawSky();
    if (sky()) {
      tile(layers.far, 0.12, Math.round(H * 0.8));
      tile(layers.near, 0.5, H + 6);
    } else {
      if (!sea()) drawVolcano();
      tile(layers.far, 0.12, sea() ? groundY : landY);
      tile(layers.near, 0.3, sea() ? groundY : landY);
      drawGround();
    }

    const x = heroX();
    const y = heroY();
    const jump = jumps > 0 || jumpT > 0 ? Math.round(Math.sin(Math.min(1, jumpT) * Math.PI) * 11) : 0;
    const afraid = !calm() && (scared > 0 || shown > 0.6);
    const mood = { afraid, happy: happy > 0, roar: scared > 0.5 };
    const drift = floats() && frame != null ? Math.round(Math.sin(time * 2.2) * 1.6) : 0;
    if (!floats()) rect(x - 8 + (jump >> 2), y + 1, 16 - (jump >> 1), 1, snow() ? 'e' : 'N'); // the shadow

    // The baby of the "baby" story walks behind the hero and grows.
    if (theme === 'baby') {
      drawAnimal(growth < 0.5 ? 'babyS' : 'babyM', x - 24 - Math.round(growth * 6), y, tick + 1, { happy: happy > 0 });
    }
    if (story.threat === 'storm') drawStorm(tick);

    if (story.threat === 'chaser') {
      const cx = Math.max(-30, Math.round(frontX(30)) - 12);
      const bob = floats() && frame != null ? Math.round(Math.sin(time * 2.6) * 1.4) : 0;
      drawAnimal(story.chaser, cx, y + bob, tick + 2, mood);
    }
    drawAnimal(story.hero, x, y - jump + drift, speed > 60 ? tick * 2 : tick, mood);
    if (story.threat === 'flow') drawFlow();
    drawParticles();
  }

  // Things that occur all the time in a story.
  function ambient(dt) {
    const chance = (perSecond) => Math.random() < dt * perSecond;
    if (sea() && chance(4)) spawn('bubble', Math.random() * W, H, 0, -14 - Math.random() * 14, 5);
    if (sea() && speed > 50 && chance(10)) spawn('bubble', heroX() - 14, heroY(), -16, -10, 0.8);
    if (story.threat === 'meteors' && chance(0.8 + shown * 3)) dropMeteor(Math.random() * Math.max(14, frontX(16)));
    if (story.flow === 'water' && chance(8)) spawn('drop', Math.max(8, frontX(22)), groundY + 7, 14 + Math.random() * 20, -26 - Math.random() * 26, 0.6);
    if (story.flow === 'lava' && chance(3)) spawn('rock', Math.random() * Math.max(8, frontX(22)), groundY + 6, (Math.random() - 0.5) * 20, -30 - Math.random() * 30, 0.6);
    if (snow() && chance(20)) spawn('flake', Math.random() * (W + 40), -2, -16 - Math.random() * 10, 20 + Math.random() * 16, 5);
    if (story.flow === 'snow' && chance(14)) spawn('flake', Math.random() * Math.max(8, frontX(22)), groundY - 6 + Math.random() * 16, 30, -8 + Math.random() * 14, 0.8);
    if (!floats() && speed > 50 && chance(12)) spawn('dust', heroX() - 8, heroY(), -14 - Math.random() * 14, -6 - Math.random() * 8, 0.5);
  }

  function step(dt) {
    time += dt;
    shown += (danger - shown) * Math.min(1, dt * 2.2);
    const normal = calm() ? 15 : 24 + 20 * shown;
    speed += (normal - speed) * Math.min(1, dt * 0.9); // return to the normal speed
    scroll += speed * dt;
    scared = Math.max(0, scared - dt);
    happy = Math.max(0, happy - dt);
    shake = Math.max(0, shake - dt * 2.2);
    if (jumps > 0) {
      jumpT += dt * 2.6;
      if (jumpT >= 1) {
        jumps--;
        jumpT = 0;
        for (let i = 0; i < 5; i++) spawn('star', heroX(), heroY() - 20, (Math.random() - 0.5) * 60, -40 - Math.random() * 40, 0.9);
      }
    }
    ambient(dt);
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.age += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += GRAVITY[p.kind] * dt;
      if (p.kind === 'bubble' || p.kind === 'flake') p.x += Math.sin(p.age * 5 + p.y / 7) * 4 * dt;
      if (p.age >= p.life) {
        if (p.kind === 'meteor') {
          for (let k = 0; k < 6; k++) spawn('rock', p.x, p.y, (Math.random() - 0.5) * 72, -30 - Math.random() * 50, 0.7);
        }
        particles.splice(i, 1);
      }
    }
  }

  function loop(now) {
    const dt = Math.max(0, Math.min(0.05, (now - last) / 1000)); // the first frame can have a time before `last`
    last = now;
    step(dt);
    if (now - lastDraw >= 1000 / DRAW_FPS - 2) {
      lastDraw = now;
      draw();
    }
    frame = requestAnimationFrame(loop);
  }

  // With "reduce motion", the picture does not move. It changes only after an answer.
  function still() {
    if (frame != null) return;
    shown = danger;
    particles.length = 0;
    draw();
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
    /** The name of the story in use: one of PIXEL_THEMES. */
    get theme() {
      return theme;
    },
    /** The text when the danger gets the hero in a song. */
    get loseText() {
      return story.lose;
    },
    /** How far the hero is on its way: 0 (at the danger) to 1 (as far forward as possible). */
    get progress() {
      return 1 - danger / MAX_DANGER;
    },
    /**
     * Start again. Without `name`, the scene selects a story at random, not the same as before.
     * `from` is the danger at the start.
     */
    reset(name, from = START_DANGER) {
      const others = PIXEL_THEMES.filter((t) => t !== theme);
      theme = PIXEL_THEMES.includes(name) ? name : others[Math.floor(Math.random() * others.length)];
      story = STORIES[theme];
      danger = shown = Math.max(0, Math.min(MAX_DANGER, from));
      scared = happy = jumps = jumpT = shake = growth = 0;
      particles.length = 0;
      layout();
      still();
    },
    /** Set the danger directly: 0 (the danger is far) to 1 (the danger covers the hero). */
    set(value) {
      danger = Math.max(0, Math.min(1.05, value));
      still();
    },
    /** A correct answer: the hero moves forward by `step` and runs faster for a moment. */
    correct(step = 0.14) {
      danger = Math.max(0, danger - step);
      speed = 110;
      happy = 1.2;
      scared = 0;
      for (let i = 0; i < 6; i++) {
        spawn('star', heroX() + 3, heroY() - 20, (Math.random() - 0.3) * 54, -40 - Math.random() * 40, 0.9);
      }
      if (theme === 'baby') {
        growth = Math.min(1, growth + 0.1);
        spawn('leaf', heroX() + 8, heroY() - 22, -40, -16, 0.8); // a leaf for the baby
      }
      still();
    },
    /**
     * A wrong answer. The danger makes a show, and the hero is afraid for a moment.
     * The default `step` is 0: the hero does not move back. A song can pass a step.
     */
    wrong(step = 0) {
      if (step) danger = Math.min(MAX_DANGER, danger + step);
      if (calm()) return still(); // the calm story has no danger
      scared = 1.4;
      happy = 0;
      shake = 1;
      if (theme === 'volcano') {
        for (let i = 0; i < 12; i++) {
          spawn('rock', craterX(), craterY(), (Math.random() - 0.25) * 106, -66 - Math.random() * 72, 1.5);
        }
      }
      if (story.threat === 'meteors') {
        for (const gap of [24, 40, 56]) dropMeteor(heroX() - gap);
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
