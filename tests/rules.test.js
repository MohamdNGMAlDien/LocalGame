import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createGame, legalMoves, applyMove, countPieces, initialBoard, idx, other, CELLS, DEFAULT_RULES, resignOffer, resign, adjudicate, isStop,
} from '../src/core/rules.js';

const FIRST0 = { firstPlayer: 0 };
const play = (state, from, to, rules, random) => applyMove(state, { from, to }, rules, random);
// a custom position: pieces = { cell: player }
const position = (pieces, turn = 0, extra = {}) => {
  const board = Array(CELLS).fill(null);
  for (const [cell, p] of Object.entries(pieces)) board[Number(cell)] = p;
  return { board, turn, chain: null, quiet: 0, moves: 0, score: [0, 0], repeats: [{}, {}], stage: [0, 0], result: null, ...extra };
};
const types = (events) => events.map((e) => e.type);

test('start position: 12 pieces each, centre empty, rows as described, score 0', () => {
  const s = createGame(FIRST0);
  assert.deepEqual(countPieces(s), [12, 12]);
  assert.equal(s.board[idx(2, 2)], null, 'centre is empty');
  for (let c = 0; c < 5; c++) {
    assert.equal(s.board[idx(0, c)], 1);
    assert.equal(s.board[idx(1, c)], 1);
    assert.equal(s.board[idx(3, c)], 0);
    assert.equal(s.board[idx(4, c)], 0);
  }
  assert.deepEqual([0, 1, 3, 4].map((c) => s.board[idx(2, c)]), [1, 1, 0, 0]);
  assert.deepEqual(s.score, [0, 0]);
  const b = initialBoard(); // the position is the same turned upside down (fair for both players)
  for (let i = 0; i < CELLS; i++) assert.equal(b[i], b[CELLS - 1 - i] === null ? null : other(b[CELLS - 1 - i]));
});

test('who starts is random by default and can be fixed', () => {
  assert.equal(createGame({ firstPlayer: 1 }).turn, 1);
  assert.equal(createGame({ firstPlayer: 0 }).turn, 0);
  assert.equal(createGame({}, () => 0.1).turn, 0);
  assert.equal(createGame({}, () => 0.9).turn, 1);
  let seen = new Set();
  for (let i = 0; i < 200; i++) seen.add(createGame().turn);
  assert.equal(seen.size, 2, 'both players start sometimes');
});

test('first move: only into the centre, from the two neighbours of the first player', () => {
  const moves = legalMoves(createGame(FIRST0));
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
  assert.deepEqual(types(events), ['move', 'capture', 'turn']);
  const vertical = position({ [idx(1, 2)]: 0, [idx(2, 2)]: 1, [idx(4, 4)]: 1 });
  assert.ok(legalMoves(vertical).some((m) => m.capture === idx(2, 2) && m.to === idx(3, 2)));
});

test('no jump when the cell behind is occupied, off the board, or the piece is your own; no diagonal jump', () => {
  assert.ok(!legalMoves(position({ [idx(2, 1)]: 0, [idx(2, 2)]: 1, [idx(2, 3)]: 1 })).some((m) => m.capture !== null));
  assert.ok(!legalMoves(position({ [idx(2, 3)]: 0, [idx(2, 4)]: 1 })).some((m) => m.capture !== null));
  assert.ok(!legalMoves(position({ [idx(2, 1)]: 0, [idx(2, 2)]: 0 })).some((m) => m.capture !== null));
  assert.ok(!legalMoves(position({ [idx(2, 1)]: 0, [idx(1, 2)]: 1 })).some((m) => m.capture !== null));
});

test('a capture is optional by default and compulsory with mustCapture', () => {
  const s = position({ [idx(2, 1)]: 0, [idx(2, 2)]: 1, [idx(4, 0)]: 0, [idx(0, 4)]: 1 });
  assert.ok(legalMoves(s).some((m) => m.capture === null), 'a quiet move is allowed');
  assert.ok(legalMoves(s, { mustCapture: true }).every((m) => m.capture !== null), 'only captures are allowed');
  assert.throws(() => play(s, idx(4, 0), idx(3, 0), { mustCapture: true }), /illegal/);
});

// ---------------------------------------------------------------- points

test('match points: +10 for a capture; -5 when you could capture but did something else', () => {
  const s = position({ [idx(2, 1)]: 0, [idx(2, 2)]: 1, [idx(4, 0)]: 0, [idx(0, 4)]: 1 });
  const ate = play(s, idx(2, 1), idx(2, 3));
  assert.deepEqual(ate.state.score, [10, 0]);
  assert.ok(!types(ate.events).includes('decline'));
  const declined = play(s, idx(4, 0), idx(3, 0));
  assert.deepEqual(declined.state.score, [-5, 0]);
  assert.deepEqual(types(declined.events), ['move', 'decline', 'turn']);
  // no capture on offer: a quiet move costs nothing
  const quiet = play(position({ [idx(4, 0)]: 0, [idx(0, 4)]: 1 }), idx(4, 0), idx(3, 0));
  assert.deepEqual(quiet.state.score, [0, 0]);
  // the numbers come from the rules
  assert.deepEqual(play(s, idx(2, 1), idx(2, 3), { captureScore: 7 }).state.score, [7, 0]);
  assert.deepEqual(play(s, idx(4, 0), idx(3, 0), { declinePenalty: 2 }).state.score, [-2, 0]);
});

test('the winner gets the win bonus on top of the capture points', () => {
  const s = position({ [idx(2, 1)]: 0, [idx(2, 2)]: 1, [idx(4, 4)]: 0 });
  const { state, events } = play(s, idx(2, 1), idx(2, 3));
  assert.deepEqual(state.result, { winner: 0, reason: 'eliminated', score: [40, 0], merit: [0, 0] });
  assert.deepEqual(state.score, [40, 0]);
  assert.equal(events.at(-1).type, 'end');
  assert.deepEqual(legalMoves(state), [], 'no moves after the end');
  assert.throws(() => play(state, idx(2, 3), idx(2, 4)), /illegal/);
});

// ---------------------------------------------------------------- chained jumps

const chainPosition = () => position({ [idx(2, 0)]: 0, [idx(2, 1)]: 1, [idx(2, 3)]: 1, [idx(4, 4)]: 1 });

test('multiJump optional (default): after a capture the same piece may jump again OR stop', () => {
  const first = play(chainPosition(), idx(2, 0), idx(2, 2));
  assert.equal(first.state.turn, 0, 'still the same player');
  assert.equal(first.state.chain, idx(2, 2));
  assert.deepEqual(types(first.events), ['move', 'capture', 'chain']);
  const moves = legalMoves(first.state);
  assert.deepEqual(moves.filter((m) => !isStop(m)).map((m) => [m.from, m.to]), [[idx(2, 2), idx(2, 4)]], 'only that piece, only jumps');
  assert.equal(moves.filter(isStop).length, 1, 'and the option to stop');

  const jumped = play(first.state, idx(2, 2), idx(2, 4));
  assert.equal(jumped.state.turn, 1);
  assert.deepEqual(jumped.state.score, [20, 0]);

  const stopped = play(first.state, idx(2, 2), idx(2, 2));
  assert.equal(stopped.state.turn, 1, 'stopping passes the turn');
  assert.equal(stopped.state.chain, null);
  assert.deepEqual(stopped.state.score, [5, 0], '10 for the capture, -5 for not taking the next one');
  assert.deepEqual(types(stopped.events), ['decline', 'turn']);
  assert.equal(countPieces(stopped.state)[1], 2);
});

test('multiJump forced: no stop move; off: the turn always passes after one capture', () => {
  const forced = play(chainPosition(), idx(2, 0), idx(2, 2), { multiJump: 'forced' });
  assert.ok(!legalMoves(forced.state, { multiJump: 'forced' }).some(isStop));
  const off = play(chainPosition(), idx(2, 0), idx(2, 2), { multiJump: 'off' });
  assert.equal(off.state.turn, 1);
  assert.equal(off.state.chain, null);
});

// ---------------------------------------------------------------- ends of a match

test('a player who cannot move loses (or it is a draw, if the rule says so)', () => {
  // player 1 is a single piece in the corner, shut in by player 0 pieces that cannot be jumped
  const s = position({ [idx(0, 0)]: 1, [idx(0, 1)]: 0, [idx(0, 2)]: 0, [idx(1, 0)]: 0, [idx(2, 0)]: 0, [idx(4, 4)]: 0 });
  const blocked = play(s, idx(4, 4), idx(4, 3));
  assert.equal(blocked.state.result.winner, 0);
  assert.equal(blocked.state.result.reason, 'blocked');
  assert.equal(play(s, idx(4, 4), idx(4, 3), { blockedLoses: false }).state.result.winner, null);
});

// ---------------------------------------------------------------- repeating moves

// Player 0 shuffles one piece to and fro. To test only that player, the turn is handed back to player 0 after every move
// (player 1 stands still, far away).
const shuffleGame = (extra = {}) => position({ [idx(0, 0)]: 0, [idx(4, 0)]: 0, [idx(4, 4)]: 1, ...extra }, 0);
const solo = (state, from, to, rules, random = () => 0) => {
  const r = play(state, from, to, rules, random);
  return { state: r.state.result ? r.state : { ...r.state, turn: 0 }, events: r.events };
};

test('repeating: 5th time = warning, the same move again = another piece moves instead, again later = loss + merit penalty', () => {
  const rules = { repeatLimit: 5 };
  let s = shuffleGame();
  const events = [];
  const go = (from, to) => { const r = solo(s, from, to, rules); s = r.state; events.push(...r.events); return r; };
  for (let k = 0; k < 4; k++) { go(idx(0, 0), idx(0, 1)); go(idx(0, 1), idx(0, 0)); }
  assert.ok(!events.some((e) => e.type === 'warn'), 'four repetitions: still nothing');

  go(idx(0, 0), idx(0, 1)); // the 5th time
  assert.deepEqual(events.filter((e) => e.type === 'warn').map((e) => [e.player, e.from, e.to]), [[0, idx(0, 0), idx(0, 1)]]);
  assert.equal(s.stage[0], 1);
  assert.equal(s.board[idx(0, 1)], 0, 'the warned move is still played');

  go(idx(0, 1), idx(0, 0)); // the way back reaches its 5th time too: no second warning, no punishment
  assert.ok(!events.some((e) => e.type === 'forced'));

  const before = events.length;
  go(idx(0, 0), idx(0, 1)); // the SAME move once more
  const forced = events.slice(before).find((e) => e.type === 'forced');
  assert.ok(forced, 'the game moved another piece instead');
  assert.deepEqual(forced.replaced, { from: idx(0, 0), to: idx(0, 1) });
  assert.notEqual(forced.move.from, idx(0, 0), 'a different piece');
  assert.equal(s.board[idx(0, 0)], 0, 'the repeated move was NOT played');
  assert.equal(s.board[idx(0, 1)], null);
  assert.equal(s.stage[0], 2);

  const last = go(idx(0, 0), idx(0, 1)); // repeating again later in the match
  assert.ok(last.events.some((e) => e.type === 'forfeit' && e.player === 0));
  assert.deepEqual([s.result.winner, s.result.reason], [1, 'repetition']);
  assert.deepEqual(s.result.merit, [-5, 0], 'merit points are taken from the player who stalled');
  assert.equal(s.result.score[1], 30, 'the other player gets the win bonus');
});

test('a forced replacement prefers a quiet move and is chosen with the given random source', () => {
  const rules = { repeatLimit: 2 };
  let s = shuffleGame();
  s = solo(s, idx(0, 0), idx(0, 1), rules).state;
  s = solo(s, idx(0, 1), idx(0, 0), rules).state;
  s = solo(s, idx(0, 0), idx(0, 1), rules).state; // 2nd time: warning
  s = solo(s, idx(0, 1), idx(0, 0), rules).state;
  const quietOthers = legalMoves(s, rules).filter((m) => m.from !== idx(0, 0));
  const pick = (r) => solo(s, idx(0, 0), idx(0, 1), rules, () => r).events.find((e) => e.type === 'forced').move;
  assert.deepEqual(pick(0), { from: quietOthers[0].from, to: quietOthers[0].to });
  assert.deepEqual(pick(0.999), { from: quietOthers.at(-1).from, to: quietOthers.at(-1).to });
});

test('a capture resets the repeat counting (the position really changed)', () => {
  const s = position({ [idx(2, 1)]: 0, [idx(2, 2)]: 1, [idx(4, 4)]: 1 }, 0, { repeats: [{ '0-1': 4 }, { '24-23': 3 }] });
  const next = play(s, idx(2, 1), idx(2, 3)).state;
  assert.deepEqual(next.repeats, [{}, {}]);
  assert.equal(next.quiet, 0);
});

test('a lone piece cannot be replaced by another one: the move is played, and the next repeat loses', () => {
  const rules = { repeatLimit: 2 };
  let s = position({ [idx(0, 0)]: 0, [idx(4, 4)]: 1 }, 0);
  const seen = [];
  for (let i = 0; i < 8 && !s.result; i++) {
    const at = s.board[idx(0, 0)] === 0 ? idx(0, 0) : idx(0, 1);
    const r = solo(s, at, at === idx(0, 0) ? idx(0, 1) : idx(0, 0), rules);
    seen.push(...r.events.map((e) => e.type).filter((t) => ['warn', 'forced', 'forfeit'].includes(t)));
    s = r.state;
  }
  assert.deepEqual(seen, ['warn', 'forfeit']);
  assert.equal(s.result.reason, 'repetition');
});

// ---------------------------------------------------------------- hopeless positions

test('a player with one piece against two or more is offered to resign', () => {
  assert.equal(resignOffer(position({ [idx(0, 0)]: 0, [idx(4, 4)]: 1, [idx(4, 3)]: 1 })), 0);
  assert.equal(resignOffer(position({ [idx(0, 0)]: 0, [idx(4, 4)]: 1, [idx(4, 3)]: 1, [idx(1, 1)]: 0 })), null, 'two against two: no offer');
  assert.equal(resignOffer(position({ [idx(0, 0)]: 0, [idx(4, 4)]: 1 })), null, 'one against one: no offer');
  assert.equal(resignOffer(position({ [idx(0, 0)]: 1, [idx(4, 4)]: 0, [idx(4, 3)]: 0 })), 1);
  assert.equal(resignOffer(position({ [idx(0, 0)]: 0, [idx(4, 4)]: 1, [idx(4, 3)]: 1 }, 0, { result: { winner: 1 } })), null, 'not after the end');
});

test('resigning gives the win to the other player; no merit is lost', () => {
  const s = position({ [idx(0, 0)]: 0, [idx(4, 4)]: 1, [idx(4, 3)]: 1 }, 1, { score: [10, 20] });
  const { state, events } = resign(s, 0);
  assert.deepEqual(types(events), ['resign', 'end']);
  assert.deepEqual(state.result, { winner: 1, reason: 'resigned', score: [10, 50], merit: [0, 0] });
});

test('when the time is over: more pieces wins, then more points, then a draw', () => {
  const more = position({ [idx(0, 0)]: 0, [idx(4, 4)]: 1, [idx(4, 3)]: 1 }, 0, { score: [100, 0] });
  assert.equal(adjudicate(more).state.result.winner, 1, 'pieces count before points');
  const equalPieces = position({ [idx(0, 0)]: 0, [idx(4, 4)]: 1 }, 0, { score: [10, 25] });
  assert.equal(adjudicate(equalPieces).state.result.winner, 1);
  assert.equal(adjudicate(equalPieces).state.result.reason, 'timeout');
  const tie = position({ [idx(0, 0)]: 0, [idx(4, 4)]: 1 });
  assert.equal(adjudicate(tie).state.result.winner, null);
});

// ---------------------------------------------------------------- general

test('applyMove is pure (the old state is untouched) and states survive JSON', () => {
  const s = createGame(FIRST0);
  const frozen = JSON.stringify(s);
  const { state } = play(s, idx(3, 2), idx(2, 2));
  assert.equal(JSON.stringify(s), frozen);
  assert.notEqual(state.board, s.board);
  assert.deepEqual(JSON.parse(JSON.stringify(state)), state);
  assert.equal(DEFAULT_RULES.captureScore, 10);
  assert.equal(DEFAULT_RULES.multiJump, 'optional');
});

test('random games: pieces never increase, the score is consistent, turns alternate, every game ends', () => {
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
  const ruleSets = [{}, { mustCapture: true }, { multiJump: 'forced' }, { multiJump: 'off' }, { mustCapture: true, multiJump: 'optional' }];
  for (const rules of ruleSets) {
    let ended = 0;
    for (let g = 0; g < 40; g++) {
      let s = createGame(rules, rnd);
      let prev = countPieces(s);
      for (let i = 0; i < 4000 && !s.result; i++) {
        const moves = legalMoves(s, rules);
        assert.ok(moves.length > 0, 'a running game always has a move');
        const turnBefore = s.turn;
        s = applyMove(s, moves[Math.floor(rnd() * moves.length)], rules, rnd).state;
        const n = countPieces(s);
        assert.ok(n[0] <= prev[0] && n[1] <= prev[1]);
        if (s.chain === null && !s.result) assert.equal(s.turn, other(turnBefore));
        prev = n;
      }
      if (s.result) {
        ended += 1;
        const captured = [12 - prev[1], 12 - prev[0]]; // pieces taken by player 0 and player 1
        assert.ok(s.score[0] <= captured[0] * 10 + 30 && s.score[1] <= captured[1] * 10 + 30, 'no points out of nothing');
      }
    }
    assert.ok(ended >= 30, `random games end by themselves (repetition ends the stalling ones): ${JSON.stringify(rules)} ended ${ended}/40`);
  }
});
