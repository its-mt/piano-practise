// Run the note detection of the app on a saved recording.
//
// Usage:
//   node tools/analyze.mjs recordings/clip.wav [--sensitivity 6] [--frames]
//
// The recording comes from the "Save last 30 seconds" button of the app
// (Settings, "Debug recording"). It contains the audio after the microphone
// filter, so this tool gives the same events as the live app.
// --frames also prints the level, pitch and clarity of each frame.

import { readFileSync } from 'node:fs';
import { decodeWav } from '../play/src/wav.js';
import { analyzeFrame, floorForSensitivity, WINDOW, FRAME_MS } from '../play/src/listen.js';
import { NoteTracker } from '../play/src/tracker.js';
import { midiName } from '../play/src/notes.js';

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--'));
if (!file) {
  console.error('Usage: node tools/analyze.mjs <file.wav> [--sensitivity 1-10] [--frames]');
  process.exit(1);
}
const sensIndex = args.indexOf('--sensitivity');
const sensitivity = sensIndex >= 0 ? Number(args[sensIndex + 1]) : 6;
const showFrames = args.includes('--frames');

const data = readFileSync(file);
const { samples, sampleRate } = decodeWav(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
const tracker = new NoteTracker({ rmsFloor: floorForSensitivity(sensitivity) });
const hop = Math.round((sampleRate * FRAME_MS) / 1000);
const sec = (ms) => (ms / 1000).toFixed(2).padStart(6);

console.log(`${file}: ${(samples.length / sampleRate).toFixed(1)} s at ${sampleRate} Hz, floor ${tracker.rmsFloor.toFixed(4)}`);
let lastOn = null;
let count = 0;
for (let end = WINDOW; end <= samples.length; end += hop) {
  const time = (end / sampleRate) * 1000;
  const { level, midi, clarity, events } = analyzeFrame(samples.subarray(end - WINDOW, end), sampleRate, tracker, time);
  if (showFrames) {
    const bar = '#'.repeat(Math.min(40, Math.round(level * 200)));
    console.log(`  ${sec(time)}  ${level.toFixed(4)}  ${(midi == null ? '-' : midiName(midi)).padEnd(4)} ${clarity == null ? '    ' : clarity.toFixed(2)}  ${bar}`);
  }
  for (const ev of events) {
    if (ev.type === 'on') {
      count++;
      lastOn = ev;
      console.log(`${sec(ev.time)}  ON   ${midiName(ev.midi)}`);
    } else {
      const held = lastOn ? `  held ${((ev.time - lastOn.time) / 1000).toFixed(2)} s` : '';
      console.log(`${sec(ev.time)}  OFF  (${ev.reason})${held}`);
    }
  }
}
console.log(`${count} notes`);
