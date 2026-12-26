// THE COMPUTER PLAYER: turns a level + the search into "which move do I play now?".
// It is plain code with no screen; the game session talks to it through AIController (src/game/aiController.js).

import { legalMoves, withDefaults, isStop } from '../core/rules.js';
import { Engine } from './search.js';
import { levelById } from './levels.js';

export class ComputerPlayer {
  /**
   * @param rules   game rules
   * @param level   a level object from levels.js (or its id)
   * @param options { random (0..1 function), weights, ttBits, timeScale (1 = normal; tests use less to go faster) }
   */
  constructor(rules, level = 3, options = {}) {
    this.rules = withDefaults(rules);
    this.level = typeof level === 'number' ? levelById(level) : level;
    this.random = options.random || Math.random;
    this.timeScale = options.timeScale ?? 1;
    this.engine = new Engine(this.rules, { ttBits: options.ttBits ?? 18, weights: options.weights, ...(options.engine || {}) });
  }

  /** Values of every legal move (best first). Used by the hint, by the move judge and by the computer itself. */
  analyze(state, extra = {}) {
    const L = this.level;
    return this.engine.analyze(state, {
      maxDepth: L.depth,
      timeMs: L.timeMs * this.timeScale,
      exact: L.tolerance > 0 || L.mistake > 0,
      ...extra,
    });
  }

  /** A quiet move that would be the 5th (or later) repeat of the same move is avoided when there is another choice. */
  _avoidRepeats(state, moves) {
    const R = this.rules;
    const seen = state.repeats[state.turn];
    const fine = moves.filter((m) => isStop(m) || m.capture !== null || (seen[`${m.from}-${m.to}`] || 0) + 1 < R.repeatLimit);
    return fine.length ? fine : moves;
  }

  /** Chooses the move to play: { from, to, value, depth, nodes } */
  choose(state) {
    const L = this.level;
    const legal = legalMoves(state, this.rules);
    if (legal.length === 0) return null;
    if (legal.length === 1) return { from: legal[0].from, to: legal[0].to, value: 0, depth: 0, nodes: 0 };
    const analysis = this.analyze(state);
    let candidates = this._avoidRepeats(state, analysis.moves);
    if (L.mistake > 0 && this.random() < L.mistake) {
      const pick = candidates[Math.floor(this.random() * candidates.length)];
      return { from: pick.from, to: pick.to, value: pick.value, depth: analysis.depth, nodes: analysis.nodes, slip: true };
    }
    const best = candidates[0].value;
    const close = candidates.filter((m) => m.value >= best - L.tolerance);
    const pick = close[Math.floor(this.random() * close.length)];
    return { from: pick.from, to: pick.to, value: pick.value, depth: analysis.depth, nodes: analysis.nodes };
  }
}
