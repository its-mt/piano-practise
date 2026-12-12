// Monophonic pitch detection with the McLeod Pitch Method (MPM).
// MPM uses a normalized autocorrelation (NSDF). It finds the period of the
// signal, so it also works when the fundamental is weak, as on low piano notes.

export function rms(buf) {
  let sum = 0;
  for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
  return Math.sqrt(sum / buf.length);
}

/**
 * @param {Float32Array} buf time-domain samples
 * @param {number} sampleRate
 * @returns {{freq: number, clarity: number} | null}
 */
export function detectPitch(buf, sampleRate, opts = {}) {
  const minFreq = opts.minFreq ?? 55;
  const maxFreq = opts.maxFreq ?? 2000;
  const peakRatio = opts.peakRatio ?? 0.9;
  const minClarity = opts.minClarity ?? 0.85;

  const n = buf.length;
  const maxLag = Math.min(Math.floor(sampleRate / minFreq), Math.floor(n / 2));
  const minLag = Math.max(2, Math.floor(sampleRate / maxFreq));

  const nsdf = new Float32Array(maxLag + 2);
  for (let tau = 0; tau <= maxLag + 1; tau++) {
    let acf = 0;
    let m = 0;
    for (let i = 0, end = n - tau; i < end; i++) {
      const a = buf[i];
      const b = buf[i + tau];
      acf += a * b;
      m += a * a + b * b;
    }
    nsdf[tau] = m > 0 ? (2 * acf) / m : 0;
  }

  // Skip the lobe around lag 0.
  let tau = 1;
  while (tau <= maxLag && nsdf[tau] > 0) tau++;

  // Collect the maximum of each positive lobe.
  const peaks = [];
  let highest = 0;
  while (tau <= maxLag) {
    while (tau <= maxLag && nsdf[tau] <= 0) tau++;
    let best = -1;
    let bestV = 0;
    while (tau <= maxLag && nsdf[tau] > 0) {
      if (nsdf[tau] > bestV) {
        bestV = nsdf[tau];
        best = tau;
      }
      tau++;
    }
    const isLocalMax =
      best > 0 && nsdf[best] >= nsdf[best - 1] && nsdf[best] >= nsdf[best + 1];
    if (isLocalMax && best >= minLag) {
      peaks.push(best);
      if (bestV > highest) highest = bestV;
    }
  }

  if (highest < minClarity) return null;

  const chosen = peaks.find((p) => nsdf[p] >= peakRatio * highest);
  const a = nsdf[chosen - 1];
  const b = nsdf[chosen];
  const c = nsdf[chosen + 1];
  const denom = a - 2 * b + c;
  const shift = denom !== 0 ? (0.5 * (a - c)) / denom : 0;
  return { freq: sampleRate / (chosen + shift), clarity: b };
}
