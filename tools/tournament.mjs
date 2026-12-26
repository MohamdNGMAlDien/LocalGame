// Computer against computer: measures which setting is stronger.  Usage:
//   node tools/tournament.mjs <levelA> <levelB> [games=20] [timeScale=0.2]
// Each game is played twice per pair of seeds with the colours swapped, so luck of the draw cancels out.
import { createGame, applyMove, withDefaults } from '../src/core/rules.js';
import { ComputerPlayer } from '../src/ai/player.js';
import { levelById } from '../src/ai/levels.js';

function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

export function playGame(A, B, seed, rules = {}) {
  // A plays player 0, B plays player 1; first move is decided by the seed
  const random = rng(seed);
  const R = withDefaults(rules);
  let state = createGame(R, random);
  const players = [A, B];
  let plies = 0;
  while (!state.result && plies < 1500) {
    const p = players[state.turn];
    const m = p.choose(state);
    state = applyMove(state, m, R, random).state;
    plies += 1;
  }
  return { result: state.result, plies, state };
}

export function match(levelA, levelB, games = 20, timeScale = 0.2, rules = {}, optsA = {}, optsB = {}) {
  const tally = { A: 0, B: 0, draw: 0, pointsA: 0, pointsB: 0, plies: 0, byReason: {} };
  for (let g = 0; g < games; g++) {
    const seed = 1000 + g;
    const swap = g % 2 === 1;
    const mk = (lv, o) => new ComputerPlayer(rules, levelById(lv), { random: rng(seed * 7 + (o.salt || 0)), timeScale, ...o });
    const a = mk(levelA, optsA);
    const b = mk(levelB, { salt: 3, ...optsB });
    const { result, plies } = playGame(swap ? b : a, swap ? a : b, seed, rules);
    tally.plies += plies;
    tally.byReason[result?.reason] = (tally.byReason[result?.reason] || 0) + 1;
    const aSide = swap ? 1 : 0;
    tally.pointsA += result.score[aSide];
    tally.pointsB += result.score[1 - aSide];
    if (result.winner === null) tally.draw += 1;
    else if (result.winner === aSide) tally.A += 1;
    else tally.B += 1;
  }
  return tally;
}

if (process.argv[1] && process.argv[1].endsWith('tournament.mjs')) {
  const [a, b, games = 20, scale = 0.2] = process.argv.slice(2).map(Number);
  const t = Date.now();
  const r = match(a, b, games, scale);
  console.log(`level ${a} vs level ${b}: wins ${r.A} - ${r.B}, draws ${r.draw}; points ${r.pointsA} - ${r.pointsB}; avg plies ${(r.plies / games).toFixed(0)}; ${JSON.stringify(r.byReason)}; ${((Date.now() - t) / 1000).toFixed(1)}s`);
}
