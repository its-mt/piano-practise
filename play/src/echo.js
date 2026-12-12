// Echo game for two players: the rules, with no DOM.
//
// The leader plays some notes. The other player copies. The game counts the
// notes only: it does not compare which notes they are. A turn ends when no
// new note starts for `gapMs`.
//
// phase:
//   'lead-wait'  the leader did not start
//   'lead'       the leader plays
//   'copy-wait'  the other player did not start
//   'copy'       the other player plays
//   'result'     the result of the round shows

export const ECHO_KEY = 'piano-sight-reader.echo';
export const GAP_MS = 2000; // silence that ends a turn
export const RESULT_MS = 2600; // time that the result shows
export const MAX_NOTES = 24; // a turn ends at this number of notes

export class EchoGame {
  constructor({ swap = false, best = 0, gapMs = GAP_MS, resultMs = RESULT_MS } = {}) {
    this.swap = swap; // true: the players take turns to lead
    this.best = best; // the longest rally
    this.gapMs = gapMs;
    this.resultMs = resultMs;
    this.leader = 0; // 0 = left player, 1 = right player
    this.rally = 0; // correct rounds in sequence
    this.rounds = 0;
    this.startRound();
  }

  startRound() {
    this.phase = 'lead-wait';
    this.counts = [0, 0]; // [leader, copier]
    this.last = 0;
    this.match = null;
  }

  /** The player (0 or 1) whose turn it is, or null while the result shows. */
  get active() {
    if (this.phase === 'result') return null;
    return this.phase.startsWith('lead') ? this.leader : 1 - this.leader;
  }

  /** Time in milliseconds until the turn ends, or null if no turn is in progress. */
  remaining(time) {
    if (this.phase !== 'lead' && this.phase !== 'copy') return null;
    return Math.max(0, this.gapMs - (time - this.last));
  }

  /**
   * A note started. Returns the event that it caused, or null:
   * 'note' (counted) or 'result' (the copier played too many notes).
   */
  note(time) {
    if (this.phase === 'result') return null;
    if (this.phase === 'lead-wait') this.phase = 'lead';
    if (this.phase === 'copy-wait') this.phase = 'copy';
    this.last = time;
    if (this.phase === 'lead') {
      this.counts[0]++;
      return this.counts[0] >= MAX_NOTES ? this.handOver() : 'note';
    }
    this.counts[1]++;
    // One note too many: the round is lost immediately.
    return this.counts[1] > this.counts[0] ? this.finish(time) : 'note';
  }

  /**
   * Time passes. Returns the event that it caused, or null:
   * 'handover' (the copier's turn starts), 'result', or 'round' (a new round starts).
   */
  tick(time) {
    if (this.phase === 'lead' && time - this.last >= this.gapMs) return this.handOver();
    if (this.phase === 'copy' && time - this.last >= this.gapMs) return this.finish(time);
    if (this.phase === 'result' && time - this.last >= this.resultMs) {
      if (this.swap) this.leader = 1 - this.leader;
      this.startRound();
      return 'round';
    }
    return null;
  }

  handOver() {
    this.phase = 'copy-wait';
    return 'handover';
  }

  finish(time) {
    this.phase = 'result';
    this.last = time;
    this.match = this.counts[0] === this.counts[1];
    this.rounds++;
    this.rally = this.match ? this.rally + 1 : 0;
    this.best = Math.max(this.best, this.rally);
    return 'result';
  }
}

/** Read the saved options of the game. Data that is not valid is ignored. */
export function loadEcho(json) {
  let data = null;
  try {
    data = JSON.parse(json);
  } catch {
    // use the defaults
  }
  return {
    swap: data?.swap === true,
    best: Number.isInteger(data?.best) && data.best > 0 ? data.best : 0,
  };
}
