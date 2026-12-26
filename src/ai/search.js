// THE SEARCH of the computer player: it looks ahead through the possible moves of both sides and picks the best.
//
// The value of a position, for the player to move, is "the points I will still gain minus the points the opponent will still gain"
// (captures, declined captures and the win bonus count exactly as in core/rules.js). Because it only depends on the position,
// not on how we got there, results can be remembered in a table (TT) and reused.
//
// Techniques: negamax with alpha-beta cuts, iterative deepening (depth 1, 2, 3 ... until time or depth runs out),
// a position memory (TT), move ordering (remembered best move, captures first, killer and history moves),
// and a "quiescence" extension at the end of the search (captures are followed to the end so a fight is never cut in the middle).

import { CELLS } from '../core/rules.js';
import { FULL, NONE, NEAR, genMoves, info, canJump, popcount, mvFrom, mvTo, mvCap, fromState, toCoreMove, rulesFor } from './fastGame.js';

const INF = 100000;
const MAX_PLY = 160;
const COL0 = 0b00001_00001_00001_00001_00001; // cells of the first column
const COL4 = COL0 << 4;

export const DEFAULT_WEIGHTS = Object.freeze({
  piece: 10, // value of one piece (in match points)
  mobility: 1, // value of one free step
  trapped: 0, // penalty for each piece that has no move at all (a trapped piece is as good as lost)
  exposure: 0, // penalty per "line of attack" open to a piece: centre cells can be jumped in 2 directions, edges in 1, corners never
});

// how many directions an enemy could jump over a piece standing on each cell (0 corner, 1 edge, 2 centre)
const EXPOSURE = Array.from({ length: CELLS }, (_, c) => {
  const r = Math.floor(c / 5);
  const k = c % 5;
  return (r > 0 && r < 4 ? 1 : 0) + (k > 0 && k < 4 ? 1 : 0);
});

export class Engine {
  /**
   * @param rules the game rules (same object the game uses)
   * @param opts  { ttBits (table size 2^ttBits), weights, quiescence (true/false), qMax (how deep captures are followed) }
   */
  constructor(rules, opts = {}) {
    this.R = rulesFor(rules);
    this.W = { ...DEFAULT_WEIGHTS, ...(opts.weights || {}) };
    this.useQ = opts.quiescence !== false;
    this.pvs = opts.pvs === true; // (tested: no gain on this game, so off)
    this.fastWin = opts.preferFast !== false; // a quicker win (or a slower loss) is worth a little more
    this.qMax = opts.qMax ?? 10;
    const bits = opts.ttBits ?? 18;
    this.ttMask = (1 << bits) - 1;
    const size = 1 << bits;
    this.ttMine = new Int32Array(size);
    this.ttTheirs = new Int32Array(size);
    this.ttChain = new Int8Array(size).fill(-2); // -2 = empty slot
    this.ttDepth = new Int8Array(size);
    this.ttFlag = new Int8Array(size);
    this.ttValue = new Int32Array(size);
    this.ttMove = new Int32Array(size);
    this.moves = Array.from({ length: MAX_PLY }, () => new Int32Array(80));
    this.scores = Array.from({ length: MAX_PLY }, () => new Int32Array(80));
    this.killers = new Int32Array(MAX_PLY * 2);
    this.history = new Int32Array(1 << 10);
    this.nodes = 0;
    this.deadline = 0;
    this.aborted = false;
  }

  reset() {
    this.ttChain.fill(-2);
    this.history.fill(0);
    this.killers.fill(0);
  }

  /** Static value of a quiet position for the player to move. */
  evaluate(mine, theirs, W = this.W) {
    let v = (popcount(mine) - popcount(theirs)) * W.piece;
    const empty = ~(mine | theirs) & FULL;
    if (W.mobility) {
      const mob = (x) =>
        popcount((x >>> 5) & empty) + popcount((x << 5) & FULL & empty) + popcount(((x & ~COL0) >>> 1) & empty) + popcount(((x & ~COL4) << 1) & FULL & empty);
      v += (mob(mine) - mob(theirs)) * W.mobility;
    }
    if (W.trapped || W.exposure) {
      v += this._side(mine, theirs, empty, W) - this._side(theirs, mine, empty, W);
    }
    return v;
  }

  // positional score of one side: pieces without any move and pieces open to attack count against it
  _side(own, enemy, empty, W) {
    let score = 0;
    let bits = own;
    while (bits) {
      const low = bits & -bits;
      bits ^= low;
      const cell = 31 - Math.clz32(low);
      score -= W.exposure * EXPOSURE[cell];
      if (W.trapped) {
        let free = false;
        for (let d = 0; d < 4; d++) {
          const near = NEAR[cell * 4 + d];
          if (near >= 0 && (empty >> near) & 1) { free = true; break; }
        }
        if (!free && !canJump(cell, own, enemy)) score -= W.trapped;
      }
    }
    return score;
  }

  // value (for the player who moves `m`) of playing move m in the position
  childValue(mine, theirs, m, jumps, depth, alpha, beta, ply) {
    const R = this.R;
    const from = mvFrom(m);
    const to = mvTo(m);
    const cap = mvCap(m);
    if (from === to) {
      const gain = -R.declinePenalty;
      return gain - this.search(theirs, mine, -1, depth - 1, gain - beta, gain - alpha, ply + 1);
    }
    const nm = (mine ^ (1 << from)) | (1 << to);
    if (cap !== NONE) {
      const gain = R.captureScore;
      const nt = theirs ^ (1 << cap);
      if (R.multiJump !== 'off' && nt !== 0 && canJump(to, nm, nt)) {
        return gain + this.search(nm, nt, to, depth, alpha - gain, beta - gain, ply + 1);
      }
      return gain - this.search(nt, nm, -1, depth - 1, gain - beta, gain - alpha, ply + 1);
    }
    const gain = jumps > 0 ? -R.declinePenalty : 0;
    return gain - this.search(theirs, nm, -1, depth - 1, gain - beta, gain - alpha, ply + 1);
  }

  search(mine, theirs, chain, depth, alpha, beta, ply) {
    if ((++this.nodes & 2047) === 0 && this.deadline && performance.now() > this.deadline) this.aborted = true;
    if (this.aborted) return 0;
    const R = this.R;
    if (mine === 0) return -R.winBonus + (this.fastWin ? ply : 0);
    if (ply >= MAX_PLY - 2) return this.evaluate(mine, theirs);

    const useQ = this.useQ;
    const leaf = depth <= 0;
    if (leaf && chain < 0 && (!useQ || depth < -this.qMax)) {
      // (the player to move must still have a move, otherwise the match is over)
      const buf0 = this.moves[ply];
      if (genMoves(mine, theirs, chain, R, buf0) === 0) return R.blockedLoses ? -R.winBonus + (this.fastWin ? ply : 0) : 0;
      return this.evaluate(mine, theirs);
    }

    // memory of positions
    let h = Math.imul(mine, 0x9e3779b1) ^ Math.imul(theirs, 0x85ebca6b) ^ Math.imul(chain + 2, 0xc2b2ae35);
    h ^= h >>> 15;
    const slot = h & this.ttMask;
    let ttMove = 0;
    const known = !leaf && this.ttChain[slot] === chain && this.ttMine[slot] === mine && this.ttTheirs[slot] === theirs;
    if (known) {
      ttMove = this.ttMove[slot];
      if (this.ttDepth[slot] >= depth) {
        const v = this.ttValue[slot];
        const f = this.ttFlag[slot];
        if (f === 0) return v;
        if (f === 1 && v >= beta) return v;
        if (f === 2 && v <= alpha) return v;
      }
    }

    const buf = this.moves[ply];
    const n = genMoves(mine, theirs, chain, R, buf);
    const jumps = info.jumps;
    if (n === 0) return R.blockedLoses ? -R.winBonus + (this.fastWin ? ply : 0) : 0;

    const alphaOrig = alpha;
    let best = -INF;
    let bestMove = 0;
    let count = n;
    if (leaf) {
      // quiescence: only captures are followed; "not capturing" is the stand-still value
      if (chain < 0) {
        if (jumps === 0) return this.evaluate(mine, theirs);
        count = jumps;
        if (!R.mustCapture) {
          const stand = this.evaluate(mine, theirs) - R.declinePenalty;
          if (stand >= beta) return stand;
          best = stand;
          if (stand > alpha) alpha = stand;
        }
      }
    }

    // order the moves: remembered best move, captures, killers, history, "stop" last
    const sc = this.scores[ply];
    const k1 = this.killers[ply * 2];
    const k2 = this.killers[ply * 2 + 1];
    for (let i = 0; i < count; i++) {
      const m = buf[i];
      let s;
      if (m === ttMove) s = 1e7;
      else if (mvFrom(m) === mvTo(m)) s = -1;
      else if (mvCap(m) !== NONE) s = 1e6;
      else if (m === k1) s = 5e5;
      else if (m === k2) s = 4e5;
      else s = this.history[m & 1023];
      sc[i] = s;
    }

    for (let i = 0; i < count; i++) {
      let b = i;
      for (let j = i + 1; j < count; j++) if (sc[j] > sc[b]) b = j;
      if (b !== i) {
        const tm = buf[i]; buf[i] = buf[b]; buf[b] = tm;
        const ts = sc[i]; sc[i] = sc[b]; sc[b] = ts;
      }
      const m = buf[i];
      let v;
      if (this.pvs && i > 0 && best > -INF) {
        // the first move was searched fully; the others only have to prove they are not better (narrow window), else they are searched again
        v = this.childValue(mine, theirs, m, jumps, depth, alpha, alpha + 1, ply);
        if (!this.aborted && v > alpha && v < beta) v = this.childValue(mine, theirs, m, jumps, depth, alpha, beta, ply);
      } else {
        v = this.childValue(mine, theirs, m, jumps, depth, alpha, beta, ply);
      }
      if (this.aborted) return 0;
      if (v > best) {
        best = v;
        bestMove = m;
        if (v > alpha) {
          alpha = v;
          if (alpha >= beta) {
            if (mvCap(m) === NONE && mvFrom(m) !== mvTo(m)) {
              if (this.killers[ply * 2] !== m) {
                this.killers[ply * 2 + 1] = this.killers[ply * 2];
                this.killers[ply * 2] = m;
              }
              if (depth > 0) this.history[m & 1023] += depth * depth;
            }
            break;
          }
        }
      }
    }

    if (!leaf) {
      if (!known || this.ttDepth[slot] <= depth || this.ttChain[slot] !== chain) {
        this.ttMine[slot] = mine;
        this.ttTheirs[slot] = theirs;
        this.ttChain[slot] = chain;
        this.ttDepth[slot] = depth;
        this.ttFlag[slot] = best <= alphaOrig ? 2 : best >= beta ? 1 : 0;
        this.ttValue[slot] = best;
        this.ttMove[slot] = bestMove;
      }
    }
    return best;
  }

  /**
   * Looks at the position of a core `state` and values every legal move.
   * options: { maxDepth (default 6), timeMs (0 = no limit), exact (true = an exact value for every move, slower) }
   * Returns { moves: [{ from, to, stop?, value, exact }], best: {from,to} | null, depth, nodes }
   *  - value = points the mover is expected to gain minus the opponent's, with best play (exact = true when the value is not just a bound)
   *  - moves are sorted best first
   */
  analyze(state, options = {}) {
    const { maxDepth = 6, timeMs = 0, exact = false } = options;
    const { mine, theirs, chain } = fromState(state);
    const R = this.R;
    const buf = new Int32Array(80);
    const n = genMoves(mine, theirs, chain, R, buf);
    const jumps = info.jumps;
    let list = [];
    for (let i = 0; i < n; i++) list.push({ m: buf[i], value: 0, exact: true });
    if (n === 0) return { moves: [], best: null, depth: 0, nodes: 0 };
    this.nodes = 0;
    this.aborted = false;
    this.deadline = 0;
    const start = performance.now();
    let doneDepth = 0;
    for (let depth = 1; depth <= maxDepth; depth++) {
      if (depth >= 2 && timeMs) this.deadline = start + timeMs;
      const result = [];
      let best = -INF;
      for (const entry of list) {
        const lo = exact ? -INF : Math.max(-INF, best - 1);
        const v = this.childValue(mine, theirs, entry.m, jumps, depth, lo, INF, 0);
        if (this.aborted) break;
        result.push({ m: entry.m, value: v, exact: exact || v >= best });
        if (v > best) best = v;
      }
      if (this.aborted) break;
      result.sort((a, b) => b.value - a.value);
      list = result;
      doneDepth = depth;
      if (best >= R.winBonus + 1000 || best <= -INF) break;
    }
    this.deadline = 0;
    const moves = list.map((e) => ({ ...toCoreMove(e.m), value: e.value, exact: e.exact }));
    return { moves, best: moves.length ? { from: moves[0].from, to: moves[0].to } : null, depth: doneDepth, nodes: this.nodes };
  }
}

export { CELLS };
