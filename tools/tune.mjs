// Finds better evaluation weights by playing candidate against current weights (same depth, both colours, random openings).
//   node tools/tune.mjs duel  '{"trapped":6}' '{}'  [pairs=20] [depth=5]
//   node tools/tune.mjs climb [pairs=16] [depth=4]      tries changes of each weight one at a time and keeps the winners
import { createGame, applyMove, legalMoves, withDefaults } from '../src/core/rules.js';
import { ComputerPlayer } from '../src/ai/player.js';
import { DEFAULT_WEIGHTS } from '../src/ai/search.js';

const rng = (seed) => { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); };

function play(wA, wB, seed, depth, aSide, rules, oA = {}, oB = {}) {
  const R = withDefaults(rules);
  const random = rng(seed);
  let state = createGame({ ...R, firstPlayer: 0 }, random);
  const level = { depth, timeMs: 0, mistake: 0, tolerance: 0 };
  const mk = (w, salt) => new ComputerPlayer(R, level, { weights: w, random: rng(seed * 13 + salt), ttBits: 16, ...(salt === 1 ? oA : oB) });
  const players = aSide === 0 ? [mk(wA, 1), mk(wB, 2)] : [mk(wB, 2), mk(wA, 1)];
  for (let ply = 0; ply < 400 && !state.result; ply++) {
    if (ply < 6) { const l = legalMoves(state, R); state = applyMove(state, l[Math.floor(random() * l.length)], R, random).state; continue; }
    state = applyMove(state, players[state.turn].choose(state), R, random).state;
  }
  if (!state.result || state.result.winner === null) return 0.5;
  return state.result.winner === aSide ? 1 : 0;
}

export function duel(wA, wB, pairs = 20, depth = 5, rules = {}, oA = {}, oB = {}) {
  let score = 0;
  for (let i = 0; i < pairs; i++) { score += play(wA, wB, 500 + i, depth, 0, rules, oA, oB); score += play(wA, wB, 500 + i, depth, 1, rules, oA, oB); }
  return score / (pairs * 2);
}

const [cmd, ...args] = process.argv.slice(2);
if (cmd === 'duel') {
  // a and b: {"weights":{...}, "player":{tiebreak:false, engine:{preferFast:false}}}  (or plain weights)
  const [a, b, pairs = 20, depth = 5] = args;
  const side = (x) => { const o = JSON.parse(x); return o.weights || o.player ? o : { weights: o }; };
  const A = side(a); const B = side(b);
  const r = duel({ ...DEFAULT_WEIGHTS, ...(A.weights || {}) }, { ...DEFAULT_WEIGHTS, ...(B.weights || {}) }, +pairs, +depth, {}, A.player || {}, B.player || {});
  console.log(`A scores ${(r * 100).toFixed(1)}%`);
} else if (cmd === 'climb') {
  const pairs = +(args[0] || 16); const depth = +(args[1] || 4);
  let best = { ...DEFAULT_WEIGHTS };
  for (let round = 0; round < 2; round++) {
    for (const key of Object.keys(DEFAULT_WEIGHTS)) {
      for (const f of [0.5, 1.5, 2.5]) {
        const base = best[key];
        const cand = { ...best, [key]: base === 0 ? [2, 4, 8][[0.5, 1.5, 2.5].indexOf(f)] : Math.round(base * f * 10) / 10 };
        const r = duel(cand, best, pairs, depth);
        console.log(`round ${round} ${key}=${cand[key]} vs ${base}: ${(r * 100).toFixed(1)}%`);
        if (r >= 0.6) { best = cand; console.log('  keep ->', JSON.stringify(best)); }
      }
    }
  }
  console.log('FINAL', JSON.stringify(best));
}
