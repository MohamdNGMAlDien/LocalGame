import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, legalMoves, applyMove, countPieces, initialBoard, idx, other, CELLS, DEFAULT_RULES } from '../src/core/rules.js';

const play = (state, from, to, rules) => applyMove(state, { from, to }, rules);
// a custom position: pieces = { cell: player }
const position = (pieces, turn = 0, extra = {}) => {
  const board = Array(CELLS).fill(null);
  for (const [cell, p] of Object.entries(pieces)) board[Number(cell)] = p;
  return { board, turn, chain: null, quiet: 0, moves: 0, result: null, ...extra };
};

test('start position: 12 pieces each, centre empty, rows as described', () => {
  const s = createGame();
  assert.deepEqual(countPieces(s), [12, 12]);
  assert.equal(s.board[idx(2, 2)], null, 'centre is empty');
  for (let c = 0; c < 5; c++) {
    assert.equal(s.board[idx(0, c)], 1);
    assert.equal(s.board[idx(1, c)], 1);
    assert.equal(s.board[idx(3, c)], 0);
    assert.equal(s.board[idx(4, c)], 0);
  }
  assert.deepEqual([0, 1, 3, 4].map((c) => s.board[idx(2, c)]), [1, 1, 0, 0]);
  // the position is the same turned upside down (fair for both players)
  const b = initialBoard();
  for (let i = 0; i < CELLS; i++) assert.equal(b[i], b[CELLS - 1 - i] === null ? null : other(b[CELLS - 1 - i]));
});

test('first move: only into the centre, from the two neighbours of the first player', () => {
  const moves = legalMoves(createGame());
  assert.deepEqual(moves.map((m) => [m.from, m.to]).sort(), [[idx(2, 3), idx(2, 2)], [idx(3, 2), idx(2, 2)]].sort());
  assert.ok(moves.every((m) => m.capture === null));
});

test('moves are one step up/down/left/right, never diagonal, never onto a piece', () => {
  const s = position({ [idx(2, 2)]: 0 });
  assert.deepEqual(legalMoves(s).map((m) => m.to).sort((a, b) => a - b), [idx(1, 2), idx(2, 1), idx(2, 3), idx(3, 2)]);
  const corner = position({ [idx(0, 0)]: 0, [idx(0, 1)]: 0 });
  assert.deepEqual(legalMoves(corner).filter((m) => m.from === idx(0, 0)).map((m) => m.to), [idx(1, 0)], 'edges and own pieces block');
});

test('capture: jump over an enemy into the empty cell behind it, horizontally or vertically', () => {
  const s = position({ [idx(2, 1)]: 0, [idx(2, 2)]: 1, [idx(0, 4)]: 1 });
  const jump = legalMoves(s).find((m) => m.capture !== null);
  assert.deepEqual(jump, { from: idx(2, 1), to: idx(2, 3), capture: idx(2, 2) });
  const { state, events } = play(s, idx(2, 1), idx(2, 3));
  assert.equal(state.board[idx(2, 2)], null);
  assert.equal(state.board[idx(2, 3)], 0);
  assert.equal(state.board[idx(2, 1)], null);
  assert.equal(state.turn, 1);
  assert.deepEqual(events.map((e) => e.type), ['move', 'capture', 'turn']);
  const vertical = position({ [idx(1, 2)]: 0, [idx(2, 2)]: 1, [idx(4, 4)]: 1 });
  assert.ok(legalMoves(vertical).some((m) => m.capture === idx(2, 2) && m.to === idx(3, 2)));
});

test('no jump when the cell behind is occupied, off the board, or the piece is your own; no diagonal jump', () => {
  const blocked = position({ [idx(2, 1)]: 0, [idx(2, 2)]: 1, [idx(2, 3)]: 1 });
  assert.ok(!legalMoves(blocked).some((m) => m.capture !== null));
  const edge = position({ [idx(2, 3)]: 0, [idx(2, 4)]: 1 });
  assert.ok(!legalMoves(edge).some((m) => m.capture !== null));
  const own = position({ [idx(2, 1)]: 0, [idx(2, 2)]: 0 });
  assert.ok(!legalMoves(own).some((m) => m.capture !== null));
  const diagonal = position({ [idx(2, 1)]: 0, [idx(1, 2)]: 1 });
  assert.ok(!legalMoves(diagonal).some((m) => m.capture !== null));
});

test('a capture is optional by default and compulsory with mustCapture', () => {
  const s = position({ [idx(2, 1)]: 0, [idx(2, 2)]: 1, [idx(4, 0)]: 0, [idx(0, 4)]: 1 });
  assert.ok(legalMoves(s).some((m) => m.capture === null), 'a quiet move is allowed');
  assert.ok(legalMoves(s, { mustCapture: true }).every((m) => m.capture !== null), 'only captures are allowed');
  assert.throws(() => play(s, idx(4, 0), idx(3, 0), { mustCapture: true }), /illegal/);
});

test('multiJump: the same piece must keep jumping; off by default', () => {
  const s = position({ [idx(2, 0)]: 0, [idx(2, 1)]: 1, [idx(2, 3)]: 1, [idx(4, 4)]: 1 });
  const first = play(s, idx(2, 0), idx(2, 2));
  assert.equal(first.state.turn, 1, 'default: one capture, then the turn passes');
  const chained = play(s, idx(2, 0), idx(2, 2), { multiJump: true });
  assert.equal(chained.state.turn, 0, 'still the same player');
  assert.equal(chained.state.chain, idx(2, 2));
  assert.deepEqual(chained.events.map((e) => e.type), ['move', 'capture', 'chain']);
  assert.deepEqual(legalMoves(chained.state, { multiJump: true }).map((m) => [m.from, m.to]), [[idx(2, 2), idx(2, 4)]], 'only that piece, only jumps');
  const done = play(chained.state, idx(2, 2), idx(2, 4), { multiJump: true });
  assert.equal(done.state.turn, 1);
  assert.equal(done.state.chain, null);
  assert.equal(countPieces(done.state)[1], 1);
});

test('winning: capturing the last enemy piece ends the game', () => {
  const s = position({ [idx(2, 1)]: 0, [idx(2, 2)]: 1 });
  const { state, events } = play(s, idx(2, 1), idx(2, 3));
  assert.deepEqual(state.result, { winner: 0, reason: 'eliminated' });
  assert.equal(events.at(-1).type, 'end');
  assert.deepEqual(legalMoves(state), [], 'no moves after the end');
  assert.throws(() => play(state, idx(2, 3), idx(2, 4)), /illegal/);
});

test('a player who cannot move loses (or it is a draw, if the rule says so)', () => {
  // player 1 is a single piece in the corner, shut in by player 0 pieces that cannot be jumped
  const s = position({ [idx(0, 0)]: 1, [idx(0, 1)]: 0, [idx(0, 2)]: 0, [idx(1, 0)]: 0, [idx(2, 0)]: 0, [idx(4, 4)]: 0 });
  const next = play(s, idx(4, 4), idx(4, 3));
  assert.deepEqual(next.state.result, { winner: 0, reason: 'blocked' });
  assert.deepEqual(play(s, idx(4, 4), idx(4, 3), { blockedLoses: false }).state.result, { winner: null, reason: 'blocked' });
});

test('quietMoveLimit: draw after N moves without a capture; 0 means never', () => {
  let s = position({ [idx(0, 0)]: 0, [idx(4, 4)]: 1 }, 0);
  const rules = { quietMoveLimit: 4 };
  const path = [[idx(0, 0), idx(0, 1)], [idx(4, 4), idx(4, 3)], [idx(0, 1), idx(0, 0)], [idx(4, 3), idx(4, 4)]];
  path.forEach(([f, t], i) => {
    s = play(s, f, t, rules).state;
    assert.equal(s.result === null, i < 3);
  });
  assert.deepEqual(s.result, { winner: null, reason: 'quiet' });
  let free = position({ [idx(0, 0)]: 0, [idx(4, 4)]: 1 }, 0);
  for (let i = 0; i < 40; i++) {
    const [f, t] = i % 4 === 0 ? [idx(0, 0), idx(0, 1)] : i % 4 === 1 ? [idx(4, 4), idx(4, 3)] : i % 4 === 2 ? [idx(0, 1), idx(0, 0)] : [idx(4, 3), idx(4, 4)];
    free = play(free, f, t).state;
  }
  assert.equal(free.result, null, 'limit 0 = never a draw by quiet moves');
});

test('applyMove is pure (the old state is untouched) and states survive JSON', () => {
  const s = createGame();
  const frozen = JSON.stringify(s);
  const { state } = play(s, idx(3, 2), idx(2, 2));
  assert.equal(JSON.stringify(s), frozen);
  assert.notEqual(state.board, s.board);
  assert.deepEqual(JSON.parse(JSON.stringify(state)), state);
  assert.deepEqual(DEFAULT_RULES, { firstPlayer: 0, mustCapture: false, multiJump: false, blockedLoses: true, quietMoveLimit: 0 });
});

test('random games: pieces never increase, turns alternate, every game ends or reaches the move cap', () => {
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
  for (const rules of [{}, { mustCapture: true }, { multiJump: true }, { mustCapture: true, multiJump: true, quietMoveLimit: 30 }]) {
    for (let g = 0; g < 40; g++) {
      let s = createGame(rules);
      let prev = countPieces(s);
      for (let i = 0; i < 600 && !s.result; i++) {
        const moves = legalMoves(s, rules);
        assert.ok(moves.length > 0, 'a running game always has a move');
        const turnBefore = s.turn;
        s = applyMove(s, moves[Math.floor(rnd() * moves.length)], rules).state;
        const n = countPieces(s);
        assert.ok(n[0] <= prev[0] && n[1] <= prev[1]);
        if (s.chain === null && !s.result) assert.equal(s.turn, other(turnBefore));
        prev = n;
      }
    }
  }
});
