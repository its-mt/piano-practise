// Turns a stream of analysis frames into "note on" and "note off" events.
//
// A piano note rings for a long time, and its detected pitch can change as it
// decays. Thus a "note on" event needs two conditions:
//   1. an onset: the level rises from silence, or rises sharply, and
//   2. a stable pitch: the same note for `stableFrames` frames in sequence.
// Each onset gives a maximum of one "note on" event.
//
// A held note is not a new strike. While a note rings, its level can move up
// and down. Thus an onset with the same pitch as the note that rings needs a
// larger rise of the level (`restrikeRatio`). Without this rule, a player can
// hold a key down and get more than one "note on" event.
//
// A "note off" event follows each "note on" event. It occurs when:
//   - the level falls sharply (the damper stops the string), or
//   - no pitch is found for some frames (the string does not ring), or
//   - a new note starts.
// A held piano note becomes quiet quickly. Thus the "note off" event does not
// use the level floor: a quiet note continues while it has a pitch. The caller
// must continue to give the pitch of quiet frames while `holding` is true.

export class NoteTracker {
  constructor(opts = {}) {
    this.rmsFloor = opts.rmsFloor ?? 0.01;
    // An onset is a rise of the level by this ratio in 4 frames.
    this.onsetRatio = opts.onsetRatio ?? 1.6;
    // A new strike of the note that rings needs a rise by this ratio.
    this.restrikeRatio = opts.restrikeRatio ?? 2;
    this.stableFrames = opts.stableFrames ?? 3;
    this.armFrames = opts.armFrames ?? 30;
    // Frames after a "note on" event in which a new onset is ignored. This is
    // short, so that the tracker can follow sixteenth notes at 60 beats per minute.
    this.refractoryFrames = opts.refractoryFrames ?? 1;
    // A release is a fall to less than this ratio of the level 4 frames before.
    this.releaseRatio = opts.releaseRatio ?? 0.3;
    // A release is also this number of frames in sequence without a pitch.
    this.quietFramesMax = opts.quietFramesMax ?? 4;
    // The level falls quickly immediately after the attack. Ignore the ratio then.
    this.releaseGuardFrames = opts.releaseGuardFrames ?? 6;
    this.history = [];
    this.armed = false;
    this.armTtl = 0;
    this.armRise = 0; // largest rise ratio since the onset
    this.onsetTime = 0;
    this.refractory = 0;
    this.cand = null;
    this.candTime = 0;
    this.count = 0;
    this.holding = false;
    this.heldMidi = null;
    this.heldFrames = 0;
    this.quietFrames = 0;
    this.quietTime = 0;
  }

  /**
   * @param {number} level RMS level of the frame
   * @param {number|null} midi detected note of the frame, or null
   * @param {number} time time of the frame in milliseconds
   * @returns {Array<{type: 'on', midi: number, time: number} |
   *                 {type: 'off', time: number, reason: 'onset'|'drop'|'quiet'}>}
   *   the events of this frame: none, one, or a "note off" and then a "note on"
   */
  push(level, midi, time = 0) {
    const events = [];
    const h = this.history;
    const prevMin = h.length ? Math.min(...h) : 0;
    const ago = h.length >= 4 ? h[h.length - 4] : null;
    const loud = level >= this.rmsFloor;
    const base = Math.max(prevMin, this.rmsFloor);
    let newOnset = false;

    if (this.refractory > 0) {
      this.refractory--;
    } else if (level > base * this.onsetRatio) {
      // The level must rise clearly. A level that moves around the floor is not an onset.
      newOnset = !this.armed;
      if (newOnset) {
        this.armRise = 0;
        this.onsetTime = time;
      }
      this.armed = true;
      this.armTtl = this.armFrames;
    }
    if (this.armed) this.armRise = Math.max(this.armRise, level / base);
    h.push(level);
    if (h.length > 4) h.shift();

    // The onset frame can contain the previous note. Ignore its pitch.
    if (newOnset || !loud || midi == null) {
      this.cand = null;
      this.count = 0;
    } else if (midi === this.cand) {
      this.count++;
    } else {
      this.cand = midi;
      this.candTime = time;
      this.count = 1;
    }

    if (this.holding) {
      this.heldFrames++;
      if (midi != null) this.quietFrames = 0;
      else if (this.quietFrames++ === 0) this.quietTime = time;
      const dropped =
        this.heldFrames > this.releaseGuardFrames &&
        ago != null &&
        level < ago * this.releaseRatio;
      const reason = dropped ? 'drop' : this.quietFrames >= this.quietFramesMax ? 'quiet' : null;
      if (reason) {
        this.holding = false;
        events.push({ type: 'off', time: reason === 'quiet' ? this.quietTime : time, reason });
      }
    }

    if (this.armed) {
      if (this.count >= this.stableFrames) {
        this.armed = false;
        const sameNoteRings = this.holding && midi === this.heldMidi;
        if (!sameNoteRings || this.armRise >= this.restrikeRatio) {
          if (this.holding) events.push({ type: 'off', time: this.onsetTime, reason: 'onset' });
          this.refractory = this.refractoryFrames;
          this.holding = true;
          this.heldMidi = midi;
          this.heldFrames = 0;
          this.quietFrames = 0;
          events.push({ type: 'on', midi, time: this.candTime });
        }
      } else if (--this.armTtl <= 0) {
        this.armed = false;
      }
    }
    return events;
  }
}
