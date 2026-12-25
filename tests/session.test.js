import test from 'node:test';
import assert from 'node:assert/strict';
import { Session, HumanController } from '../src/game/session.js';
import { createGame, legalMoves, countPieces } from '../src/core/rules.js';

// a computer player that always plays the first legal move, as a stand-in for any controller
const firstMove = { chooseMove: async ({ moves }) => moves[0] };

test('a session plays a whole game between two controllers and reports the result', async () => {
  const session = new Session({ rules: { quietMoveLimit: 60, mustCapture: true }, controllers: [firstMove, firstMove] });
  const events = [];
  session.on((e) => events.push(e.type));
  const result = await session.run();
  assert.ok(result, 'the game ends');
  assert.equal(events[0], 'start');
  assert.equal(events.at(-1), 'end');
  assert.ok(events.includes('move') && events.includes('turn'));
  assert.equal(session.history.length, session.state.moves);
});

test('the history replays to exactly the same game', async () => {
  const rules = { quietMoveLimit: 40 };
  const a = new Session({ rules, controllers: [firstMove, firstMove] });
  await a.run();
  const b = new Session({ rules, controllers: [firstMove, firstMove] });
  for (const m of a.history) b.play(m);
  assert.deepEqual(b.state, a.state);
});

test('HumanController: the session waits for the person, rejects illegal moves, accepts legal ones', async () => {
  const human = new HumanController();
  const session = new Session({ controllers: [human, human] });
  const turns = [];
  human.onTurn = (ctx) => turns.push(ctx.player);
  const running = session.run();
  await Promise.resolve();
  assert.deepEqual(turns, [0], 'waiting for player 0');
  assert.equal(human.submit({ from: 0, to: 24 }), false, 'illegal move refused, still waiting');
  const first = legalMoves(createGame())[0];
  assert.equal(human.submit(first), true);
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(turns, [0, 1], 'now player 1 is asked');
  assert.equal(human.submit(first), false, 'the old move is not legal for player 1');
  session.stop();
  assert.equal(await running, null, 'stopping ends run() without a result');
  assert.deepEqual(countPieces(session.state), [12, 12]);
});

test('a session can continue a saved state', async () => {
  const done = new Session({ controllers: [firstMove, firstMove], rules: { quietMoveLimit: 20 } });
  done.play(legalMoves(done.state)[0]);
  const saved = JSON.parse(JSON.stringify(done.state));
  const again = new Session({ controllers: [firstMove, firstMove], state: saved });
  assert.equal(again.state.turn, 1);
  assert.equal(again.state.moves, 1);
});
