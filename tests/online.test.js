import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryRooms, makeCode, normalizeCode, seededRandom } from '../src/online/rooms.js';
import { OnlineMatch } from '../src/online/match.js';
import { ComputerPlayer } from '../src/ai/player.js';

const host = { id: 'h', name: 'Sara' };
const guest = { id: 'g', name: 'Omar' };

// a "person" that plays with the computer's brain, so whole games can run in a test
const bot = (rules, level, seed) => {
  const p = new ComputerPlayer(rules, level, { random: seededRandom(seed), ttBits: 14, timeScale: 0.1 });
  return { chooseMove: async ({ state }) => { const m = p.choose(state); return { from: m.from, to: m.to }; } };
};
const idle = () => {
  let release = null;
  return { chooseMove: () => new Promise((r) => { release = r; }), cancel: () => release?.({ from: -1, to: -1 }) };
};

test('room codes are short and easy to type', () => {
  assert.match(makeCode(), /^[A-HJKMNP-Z2-9]{5}$/);
  assert.equal(normalizeCode(' k7-qd '), 'K7QD');
});

test('joining a room: not found, own room, full room', async () => {
  const rooms = new MemoryRooms();
  const { code } = await rooms.create(host);
  await assert.rejects(() => rooms.join('ZZZZZ', guest), { code: 'room/not-found' });
  await assert.rejects(() => rooms.join(code, host), { code: 'room/own' });
  const room = await rooms.join(code, guest);
  assert.equal(room.status, 'playing');
  await assert.rejects(() => rooms.join(code, { id: 'x', name: 'X' }), { code: 'room/full' });
  assert.equal((await rooms.join(code, guest)).guest.id, 'g', 'the same guest can come back');
});

test('two phones play the same whole game through a room', async () => {
  const rules = {};
  const rooms = new MemoryRooms();
  const { code } = await rooms.create(host);
  const room = await rooms.join(code, guest);
  const a = new OnlineMatch({ service: rooms, code, side: 0, room, rules, mine: bot(rules, 2, 1) });
  const b = new OnlineMatch({ service: rooms, code, side: 1, room, rules, mine: bot(rules, 1, 2) });
  const [ra, rb] = await Promise.all([a.run(), b.run()]);
  assert.ok(ra && rb, 'both phones finished');
  assert.deepEqual(a.session.history, b.session.history, 'same moves');
  assert.deepEqual(ra, rb, 'same result');
  assert.equal(a.session.state.turn >= 0, true);
  a.close(); b.close();
});

test('giving up on one phone ends the match on the other', async () => {
  const rules = { firstPlayer: 0 };
  const rooms = new MemoryRooms();
  const { code } = await rooms.create(host);
  const room = await rooms.join(code, guest);
  const a = new OnlineMatch({ service: rooms, code, side: 0, room, rules, mine: idle() });
  const b = new OnlineMatch({ service: rooms, code, side: 1, room, rules, mine: idle() });
  const runA = a.run();
  const runB = b.run();
  await new Promise((r) => setTimeout(r, 10));
  b.resign();
  const [ra, rb] = await Promise.all([runA, runB]);
  assert.equal(ra.winner, 0);
  assert.equal(rb.winner, 0);
  assert.equal(ra.reason, 'resigned');
});

test('an out-of-sync move is refused and stops the match with an error', async () => {
  const rules = { firstPlayer: 0 };
  const rooms = new MemoryRooms();
  const { code } = await rooms.create(host);
  const room = await rooms.join(code, guest);
  await assert.rejects(() => rooms.pushMove(code, 5, '1-2'), { code: 'room/out-of-sync' });
  let error = null;
  const a = new OnlineMatch({ service: { ...rooms, watch: rooms.watch.bind(rooms), pushMove: async () => { throw Object.assign(new Error('x'), { code: 'room/out-of-sync' }); } }, code, side: 0, room, rules, mine: bot(rules, 1, 3), onError: (e) => (error = e) });
  await a.run();
  assert.equal(error.code, 'room/out-of-sync');
});

test('an older copy of the room arriving late is ignored', async () => {
  const rooms = new MemoryRooms();
  const { code } = await rooms.create(host);
  const room = await rooms.join(code, guest);
  let seen = null;
  const fake = { watch: (c, cb) => { seen = cb; return () => {}; }, pushMove: async () => {}, resign: async () => {} };
  const m = new OnlineMatch({ service: fake, code, side: 0, room, rules: { firstPlayer: 1 }, mine: idle() });
  seen({ ...room, moves: ['17-12'] });
  seen({ ...room, moves: [] }); // stale
  assert.equal(m.room.moves.length, 1);
  m.close();
});
