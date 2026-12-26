import test from 'node:test';
import assert from 'node:assert/strict';
import { Session, HumanController } from '../src/game/session.js';
import { createGame, legalMoves, countPieces, idx, CELLS } from '../src/core/rules.js';

// a computer player that always plays the first legal move, as a stand-in for any controller
const firstMove = { chooseMove: async ({ moves }) => moves[0] };
const position = (pieces, turn = 0, extra = {}) => {
  const board = Array(CELLS).fill(null);
  for (const [cell, p] of Object.entries(pieces)) board[Number(cell)] = p;
  return { board, turn, chain: null, quiet: 0, moves: 0, score: [0, 0], repeats: [{}, {}], stage: [0, 0], result: null, ...extra };
};
// a replaceable clock: nothing happens until the test says time has passed
const fakeTimers = () => {
  const list = [];
  return {
    set: (fn, ms) => (list.push({ fn, ms, live: true }), list.length - 1),
    clear: (id) => { if (list[id]) list[id].live = false; },
    fire: () => list.filter((t) => t.live).forEach((t) => { t.live = false; t.fn(); }),
    live: () => list.filter((t) => t.live),
  };
};
const tick = () => new Promise((r) => setTimeout(r, 0));

test('a session plays a whole game between two controllers and reports the result', async () => {
  const session = new Session({ rules: { multiJump: 'forced' }, controllers: [firstMove, firstMove] });
  const events = [];
  session.on((e) => events.push(e.type));
  const result = await session.run();
  assert.ok(result, 'the game ends (a stalling game is ended by the repetition rule)');
  assert.equal(events[0], 'start');
  assert.equal(events.at(-1), 'end');
  assert.ok(events.includes('move') && events.includes('turn'));
  assert.equal(session.history.length, session.state.moves);
});

test('the history replays to exactly the same game', async () => {
  const random = () => 0.3;
  const a = new Session({ controllers: [firstMove, firstMove], random });
  await a.run();
  const b = new Session({ controllers: [firstMove, firstMove], random });
  for (const m of a.history) b.play(m);
  assert.deepEqual(b.state, a.state);
});

test('HumanController: the session waits for the person, rejects illegal moves, accepts legal ones', async () => {
  const human = new HumanController();
  const session = new Session({ rules: { firstPlayer: 0 }, controllers: [human, human] });
  const turns = [];
  human.onTurn = (ctx) => turns.push(ctx.player);
  const running = session.run();
  await tick();
  assert.deepEqual(turns, [0], 'waiting for player 0');
  assert.equal(human.submit({ from: 0, to: 24 }), false, 'illegal move refused, still waiting');
  const first = legalMoves(createGame({ firstPlayer: 0 }))[0];
  assert.equal(human.submit(first), true);
  await tick();
  assert.deepEqual(turns, [0, 1], 'now player 1 is asked');
  assert.equal(human.submit(first), false, 'the old move is not legal for player 1');
  session.stop();
  assert.equal(await running, null, 'stopping ends run() without a result');
  assert.deepEqual(countPieces(session.state), [12, 12]);
});

test('a session can continue a saved state', () => {
  const done = new Session({ controllers: [firstMove, firstMove], rules: { firstPlayer: 0 } });
  done.play(legalMoves(done.state)[0]);
  const saved = JSON.parse(JSON.stringify(done.state));
  const again = new Session({ controllers: [firstMove, firstMove], state: saved });
  assert.equal(again.state.turn, 1);
  assert.equal(again.state.moves, 1);
});

test('after a capture the person may jump on or stop (the controller is asked again, with a stop move)', async () => {
  const human = new HumanController();
  const state = position({ [idx(2, 0)]: 0, [idx(2, 1)]: 1, [idx(2, 3)]: 1, [idx(4, 4)]: 1 });
  const session = new Session({ controllers: [human, human], state });
  const asked = [];
  human.onTurn = (ctx) => asked.push({ player: ctx.player, chain: ctx.state.chain, stop: ctx.moves.some((m) => m.stop) });
  session.run();
  await tick();
  human.submit({ from: idx(2, 0), to: idx(2, 2) });
  await tick();
  assert.deepEqual(asked.at(-1), { player: 0, chain: idx(2, 2), stop: true }, 'same player asked again, may stop');
  human.submit({ from: idx(2, 2), to: idx(2, 2) });
  await tick();
  assert.equal(asked.at(-1).player, 1);
  assert.equal(session.state.score[0], 5);
  session.stop();
});

// ---------------------------------------------------------------- the clock of a hopeless position

const hopeless = () => position({ [idx(0, 0)]: 0, [idx(4, 4)]: 1, [idx(4, 3)]: 1 }, 0);

test('hopeless position: an offer starts a one-minute clock; when it runs out the player with more pieces wins', async () => {
  const timers = fakeTimers();
  const human = new HumanController();
  const session = new Session({ controllers: [human, human], state: hopeless(), timers });
  const events = [];
  session.on((e) => events.push(e));
  const running = session.run();
  await tick();
  const offer = events.find((e) => e.type === 'resignOffer');
  assert.deepEqual([offer.player, offer.seconds], [0, 60]);
  assert.equal(timers.live().length, 1);
  assert.equal(timers.live()[0].ms, 60000);
  timers.fire(); // a minute passes
  const result = await running;
  assert.deepEqual([result.winner, result.reason], [1, 'timeout']);
  assert.equal(events.at(-1).type, 'end');
});

test('hopeless position: giving up ends the match at once and stops the clock', async () => {
  const timers = fakeTimers();
  const human = new HumanController();
  const session = new Session({ controllers: [human, human], state: hopeless(), timers });
  const running = session.run();
  await tick();
  session.resign(0);
  const result = await running;
  assert.deepEqual([result.winner, result.reason], [1, 'resigned']);
  assert.equal(timers.live().length, 0, 'the clock is cleared');
});

test('the clock is cleared when the position stops being hopeless, and keeps its time while it stays hopeless', async () => {
  const timers = fakeTimers();
  const human = new HumanController();
  // player 0 (one piece) can capture one of the two enemy pieces and make it 1 against 1
  const state = position({ [idx(2, 1)]: 0, [idx(2, 2)]: 1, [idx(4, 4)]: 1 }, 0);
  const session = new Session({ controllers: [human, human], state, timers });
  const events = [];
  session.on((e) => events.push(e.type));
  session.run();
  await tick();
  assert.equal(timers.live().length, 1);
  human.submit({ from: idx(2, 1), to: idx(2, 3) });
  await tick();
  assert.ok(events.includes('resignOfferCleared'));
  assert.equal(timers.live().length, 0);
  session.stop();
});

test('a quiet move while hopeless does not restart the clock', async () => {
  const timers = fakeTimers();
  const human = new HumanController();
  const session = new Session({ controllers: [human, human], state: hopeless(), timers });
  const offers = [];
  session.on((e) => e.type === 'resignOffer' && offers.push(e));
  session.run();
  await tick();
  human.submit({ from: idx(0, 0), to: idx(0, 1) });
  await tick();
  human.submit({ from: idx(4, 4), to: idx(3, 4) });
  await tick();
  assert.equal(offers.length, 1, 'still the first offer');
  assert.equal(timers.live().length, 1);
  session.stop();
});
