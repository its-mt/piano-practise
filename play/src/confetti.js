// Confetti on a full-screen canvas.

const OTHER_COLORS = ['#8bc34a', '#f5c542', '#ff8a3d', '#4fc3f7', '#ff6b81'];
// The first colour is the accent colour of the page.
const colors = () => [getComputedStyle(document.documentElement).getPropertyValue('--a').trim() || '#2a8038', ...OTHER_COLORS];
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

let canvas = null;
let ctx = null;
let particles = [];
let running = false;

function frame() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  particles = particles.filter((p) => p.life > 0 && p.y < canvas.height + 20);
  for (const p of particles) {
    p.vy += 0.25; // gravity
    p.vx *= 0.99;
    p.x += p.vx;
    p.y += p.vy;
    p.angle += p.spin;
    p.life--;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);
    ctx.globalAlpha = Math.min(1, p.life / 20);
    ctx.fillStyle = p.color;
    ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
    ctx.restore();
  }
  if (particles.length) requestAnimationFrame(frame);
  else running = false;
}

/**
 * Start a burst of confetti.
 * @param {HTMLCanvasElement} target the full-screen canvas
 * @param {{count?: number, x?: number, y?: number, power?: number}} opts
 *   x and y are the origin in pixels of the viewport.
 */
export function confetti(target, { count = 120, x, y, power = 12 } = {}) {
  if (reducedMotion()) return;
  canvas = target;
  ctx = canvas.getContext('2d');
  canvas.width = innerWidth;
  canvas.height = innerHeight;
  const ox = x ?? innerWidth / 2;
  const oy = y ?? innerHeight / 3;
  const palette = colors();
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = power * (0.3 + Math.random() * 0.7);
    particles.push({
      x: ox,
      y: oy,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v - power * 0.5,
      size: 6 + Math.random() * 6,
      angle: Math.random() * Math.PI,
      spin: (Math.random() - 0.5) * 0.4,
      color: palette[i % palette.length],
      life: 70 + Math.random() * 50,
    });
  }
  if (!running) {
    running = true;
    requestAnimationFrame(frame);
  }
}
