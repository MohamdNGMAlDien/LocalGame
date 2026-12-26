// ONLINE FRIENDLY MATCHES through "rooms". One player creates a room and gets a short code, the friend types the code.
// The room holds only: who is in it, a number (seed) that decides every chance event, and the list of moves played.
// Both phones run the same rules (core/rules.js) on the same moves, so both always see the same game.
//
// A room service (Firebase, or the in-memory one used by tests) has this interface:
//   create(user)            -> { code }                       user = { id, name }
//   join(code, user)        -> room                            throws { code: 'room/not-found' | 'room/full' | 'room/own' }
//   watch(code, callback)   -> stop function                   callback(room | null) now and at every change
//   pushMove(code, ply, text)                                  adds a move; throws { code: 'room/out-of-sync' } if ply is not the next one
//   resign(code, side)                                         that side gave up (or left)
//   cancel(code)                                               the creator closes a room nobody joined
// room = { host: {id,name}, guest: {id,name} | null, seed, status: 'waiting'|'playing'|'ended'|'cancelled', moves: ['17-12', ...], resigned: 0|1|null }
// The host plays side 0 (the bottom side at the start), the guest side 1.

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I/L: easy to read out loud
export const makeCode = (random = Math.random) => Array.from({ length: 5 }, () => ALPHABET[Math.floor(random() * ALPHABET.length)]).join('');
export const normalizeCode = (text) => String(text || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
export const newRoom = (host, seed) => ({ host, guest: null, seed, status: 'waiting', moves: [], resigned: null });
export const encodeMove = (m) => `${m.from}-${m.to}`;
export const decodeMove = (text) => {
  const [from, to] = text.split('-').map(Number);
  return { from, to };
};

/** A small seeded random generator: both phones get the same chances from the same seed. */
export function seededRandom(seed) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

const fail = (code) => Object.assign(new Error(code), { code });

/** The rooms kept in memory (tests, and a model of what the real service must do). Shared by all "phones" of one test. */
export class MemoryRooms {
  constructor() {
    this.rooms = new Map();
    this.watchers = new Map();
  }

  _notify(code) {
    const room = this.rooms.get(code);
    for (const cb of this.watchers.get(code) || []) queueMicrotask(() => cb(room ? structuredClone(room) : null));
  }

  async create(user, random = Math.random) {
    let code;
    do code = makeCode(random); while (this.rooms.has(code));
    this.rooms.set(code, newRoom(user, Math.floor(random() * 2 ** 31)));
    return { code };
  }

  async join(code, user) {
    const room = this.rooms.get(code);
    if (!room) throw fail('room/not-found');
    if (room.host.id === user.id) throw fail('room/own');
    if (room.guest && room.guest.id !== user.id) throw fail('room/full');
    if (!room.guest) {
      room.guest = user;
      room.status = 'playing';
      this._notify(code);
    }
    return structuredClone(room);
  }

  watch(code, cb) {
    if (!this.watchers.has(code)) this.watchers.set(code, new Set());
    this.watchers.get(code).add(cb);
    const room = this.rooms.get(code);
    queueMicrotask(() => cb(room ? structuredClone(room) : null));
    return () => this.watchers.get(code).delete(cb);
  }

  async pushMove(code, ply, text) {
    const room = this.rooms.get(code);
    if (!room || room.moves.length !== ply) throw fail('room/out-of-sync');
    room.moves.push(text);
    this._notify(code);
  }

  async resign(code, side) {
    const room = this.rooms.get(code);
    if (!room || room.resigned !== null) return;
    room.resigned = side;
    room.status = 'ended';
    this._notify(code);
  }

  async cancel(code) {
    const room = this.rooms.get(code);
    if (room && !room.guest) {
      room.status = 'cancelled';
      this._notify(code);
    }
  }
}
