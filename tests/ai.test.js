import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, legalMoves, applyMove, withDefaults, DEFAULT_RULES, isStop } from '../src/core/rules.js';
import { genMoves, fromState, toCoreMove, rulesFor, NONE } from '../src/ai/fastGame.js';
import { Engine } from '../src/ai/search.js';

// small deterministic random generator
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const VARIANTS = [
  {},
  { mustCapture: true },
  { multiJump: 'off' },
  { multiJump: 'forced' },
  { mustCapture: true, multiJump: 'forced', blockedLoses: false },
];

const key = (m) => `${m.from}-${m.to}-${m.capture}-${isStop(m) ? 's' : ''}`;

test('the fast move generator gives exactly the moves of core/rules.js', () => {
  let positions = 0;
  for (const [vi, variant] of VARIANTS.entries()) {
    const rules = { ...variant, firstPlayer: 0 };
    for (let g = 0; g < 40; g++) {
      const random = rng(vi * 1000 + g + 1);
      let state = createGame(rules, random);
      for (let step = 0; step < 300 && !state.result; step++) {
        const legal = legalMoves(state, rules);
        const { mine, theirs, chain } = fromState(state);
        const buf = new Int32Array(80);
        const n = genMoves(mine, theirs, chain, rulesFor(rules), buf);
        const fast = Array.from(buf.subarray(0, n), toCoreMove).map(key).sort();
        assert.deepEqual(fast, legal.map(key).sort());
        positions += 1;
        const pick = legal[Math.floor(random() * legal.length)];
        state = applyMove(state, pick, rules, random).state;
      }
    }
  }
  assert.ok(positions > 3000);
});

// Plain minimax on the core rules with the same value definition as the engine (no cuts, no memory)
function reference(state, depth, rules, engine) {
  const R = withDefaults(rules);
  if (state.result) {
    const w = state.result.winner;
    return w === null ? 0 : w === state.turn ? R.winBonus : -R.winBonus;
  }
  const legal = legalMoves(state, R);
  if (depth <= 0 && state.chain === null) {
    const { mine, theirs } = fromState(state);
    return engine.evaluate(mine, theirs);
  }
  let best = -Infinity;
  for (const m of legal) {
    const { state: next, events } = applyMove(state, m, R);
    let gain = 0;
    for (const e of events) {
      if (e.type === 'capture') gain += R.captureScore;
      if (e.type === 'decline') gain -= R.declinePenalty;
    }
    const sameSide = next.turn === state.turn && !next.result;
    const child = reference(next, sameSide ? depth : depth - 1, rules, engine);
    const v = sameSide ? gain + child : next.result ? gain + (child === 0 && next.result.winner === null ? 0 : -child) : gain - child;
    best = Math.max(best, v);
  }
  return best;
}

test('alpha-beta search gives the same value as plain minimax on the core rules', () => {
  for (const [vi, variant] of VARIANTS.entries()) {
    const rules = { ...variant, firstPlayer: 0, repeatLimit: 9999 };
    const engine = new Engine(rules, { quiescence: false, ttBits: 14, preferFast: false });
    for (let g = 0; g < 4; g++) {
      const random = rng(77 + vi * 10 + g);
      let state = createGame(rules, random);
      for (let step = 0; step < 40 && !state.result; step++) {
        if (step % 5 === 0) {
          for (const depth of [1, 2, 3]) {
            engine.reset();
            const a = engine.analyze(state, { maxDepth: depth, exact: true });
            const wanted = Math.max(...a.moves.map((m) => m.value));
            assert.equal(reference(state, depth, rules, engine), wanted, `variant ${vi} game ${g} step ${step} depth ${depth}`);
          }
        }
        const legal = legalMoves(state, rules);
        state = applyMove(state, legal[Math.floor(random() * legal.length)], rules, random).state;
      }
    }
  }
});

test('the engine takes a free capture and avoids giving a piece away', () => {
  const rules = { firstPlayer: 0 };
  const board = Array(25).fill(null);
  // player 0 at 12 can jump the enemy at 13 into 14
  board[12] = 0; board[13] = 1; board[0] = 1; board[20] = 0;
  const state = { ...createGame(rules), board, turn: 0 };
  const engine = new Engine(rules);
  const a = engine.analyze(state, { maxDepth: 4 });
  assert.equal(a.best.from, 12);
  assert.equal(a.best.to, 14);
});

import { Session } from '../src/game/session.js';
import { AIController } from '../src/game/aiController.js';
import { ComputerPlayer } from '../src/ai/player.js';
import { LEVELS } from '../src/ai/levels.js';

test('two computers can play a whole game through a Session', async () => {
  const rules = { firstPlayer: 0 };
  const make = (level, seed) => {
    const player = new ComputerPlayer(rules, level, { random: rng(seed), timeScale: 0.1, ttBits: 14 });
    const backend = { choose: async (s) => player.choose(s), analyze: async (s) => player.analyze(s) };
    return new AIController(rules, level, { minDelayMs: 0, backend });
  };
  const session = new Session({ rules, controllers: [make(2, 1), make(1, 2)], random: rng(5) });
  const result = await session.run();
  assert.ok(result, 'the game ended');
  assert.ok(session.history.length > 10);
});

test('a stronger computer level beats a weaker one', () => {
  const rules = { firstPlayer: 0 };
  let wins = 0;
  for (let g = 0; g < 6; g++) {
    const random = rng(300 + g);
    const strong = new ComputerPlayer(rules, 3, { random: rng(g + 1), ttBits: 14 });
    const weak = new ComputerPlayer(rules, 1, { random: rng(g + 50), ttBits: 14 });
    const side = g % 2; // the strong one plays player `side`
    let state = createGame({ ...rules, firstPlayer: g % 2 }, random);
    for (let i = 0; i < 1500 && !state.result; i++) {
      const p = state.turn === side ? strong : weak;
      state = applyMove(state, p.choose(state), rules, random).state;
    }
    if (state.result && state.result.winner === side) wins += 1;
  }
  assert.ok(wins >= 5, `strong level won ${wins} of 6`);
});

test('levels are ordered by strength settings', () => {
  for (let i = 1; i < LEVELS.length; i++) {
    assert.ok(LEVELS[i].depth >= LEVELS[i - 1].depth);
    assert.ok(LEVELS[i].mistake <= LEVELS[i - 1].mistake);
    assert.ok(LEVELS[i].tolerance <= LEVELS[i - 1].tolerance);
  }
});

import { encodeRecord, decodeRecord } from '../src/game/record.js';
test('a match record can be written and read back', () => {
  const rec = { first: 1, level: 5, moves: [{ from: 17, to: 12 }, { from: 6, to: 11 }] };
  assert.equal(encodeRecord(rec), 'LG1 first=1 level=5 moves=17-12,6-11');
  assert.deepEqual(decodeRecord(encodeRecord(rec)), rec);
  assert.throws(() => decodeRecord('hello'));
});
