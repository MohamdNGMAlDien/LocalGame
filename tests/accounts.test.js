import test from 'node:test';
import assert from 'node:assert/strict';
import { Accounts, LocalBackend, START_MERIT, addChange } from '../src/account/accounts.js';

const memory = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v) };
};

// a pretend online service
function fakeOnline() {
  const profiles = {};
  let listener = null;
  return {
    watch(cb) { listener = cb; cb(null); return () => {}; },
    async signUp(name, email) { const u = { id: 'u1', name }; profiles.u1 = { name, merit: START_MERIT, played: 0, wins: 0 }; listener(u); return u; },
    async signIn(email, password) {
      if (password !== 'good') throw Object.assign(new Error('x'), { code: 'auth/invalid-credential' });
      const u = { id: 'u1', name: 'Sara' }; profiles.u1 ||= { name: 'Sara', merit: 90, played: 3, wins: 1 }; listener(u); return u;
    },
    async signInGoogle() { throw Object.assign(new Error('x'), { code: 'auth/popup-closed-by-user' }); },
    async signOut() { listener(null); },
    async resetPassword(email) { if (!email.includes('@')) throw Object.assign(new Error('x'), { code: 'auth/invalid-email' }); this.reset = email; },
    async load(id) { return profiles[id]; },
    async apply(id, change, current) { profiles[id] = addChange(current, change); return profiles[id]; },
    async update(id, patch, current) { profiles[id] = { ...current, ...patch }; return profiles[id]; },
    profiles,
  };
}
const flush = () => new Promise((r) => setTimeout(r, 0));

test('a guest keeps statistics and merit on the device', async () => {
  const storage = memory();
  const a = new Accounts({ guestBackend: new LocalBackend(storage), guestName: 'ضيف' });
  await a.init();
  assert.equal(a.signedIn, false);
  assert.equal(a.name, 'ضيف');
  assert.equal(a.profile.merit, START_MERIT);
  await a.recordMatch({ won: true, merit: 0 });
  await a.recordMatch({ won: false, merit: -5 });
  assert.deepEqual([a.profile.played, a.profile.wins, a.profile.merit], [2, 1, START_MERIT - 5]);
  const again = new Accounts({ guestBackend: new LocalBackend(storage) });
  await again.init();
  assert.equal(again.profile.played, 2, 'remembered after restart');
});

test('sign up, play, sign out and sign in again', async () => {
  const online = fakeOnline();
  const a = new Accounts({ guestBackend: new LocalBackend(memory()), onlineBackend: async () => online });
  await a.init();
  await a.signUp('  Sara ', 'a@b.c', 'secret1');
  await flush();
  assert.equal(a.signedIn, true);
  assert.equal(a.name, 'Sara');
  await a.recordMatch({ won: true, merit: 2 });
  assert.equal(online.profiles.u1.played, 1);
  assert.equal(online.profiles.u1.merit, START_MERIT + 2);
  await a.signOut();
  await flush();
  assert.equal(a.signedIn, false);
  assert.equal(a.profile.played, 0, 'the guest profile is separate from the account');
  await assert.rejects(() => a.signIn('a@b.c', 'bad'), { code: 'auth/invalid-credential' });
  await a.signIn('a@b.c', 'good');
  await flush();
  assert.equal(a.profile.played, 1);
});

test('when the online service cannot load, the player stays a guest', async () => {
  const a = new Accounts({ guestBackend: new LocalBackend(memory()), onlineBackend: async () => { throw new Error('offline'); } });
  await a.init();
  assert.equal(a.signedIn, false);
  await assert.rejects(() => a.signIn('a@b.c', 'x'));
});

test('the player can change the name and the picture; wrong values are refused', async () => {
  const online = fakeOnline();
  const a = new Accounts({ guestBackend: new LocalBackend(memory()), onlineBackend: async () => online, guestName: 'ضيف' });
  await a.init();
  await a.updateProfile({ name: 'Nour', avatar: 'p:3' });
  assert.equal(a.name, 'Nour', 'a guest can have a name too');
  assert.equal(a.avatar, 'p:3');
  await a.signUp('Sara', 'a@b.c', 'secret1');
  await flush();
  await a.updateProfile({ avatar: 'data:image/jpeg;base64,AAAA' });
  assert.equal(online.profiles.u1.avatar, 'data:image/jpeg;base64,AAAA');
  await assert.rejects(() => a.updateProfile({ name: '   ' }), { code: 'need-name' });
  await assert.rejects(() => a.updateProfile({ avatar: 'p:99' }), { code: 'bad-avatar' });
  await assert.rejects(() => a.updateProfile({ avatar: 'http://evil/x.png' }), { code: 'bad-avatar' });
});

test('password reset goes through the online service', async () => {
  const online = fakeOnline();
  const a = new Accounts({ guestBackend: new LocalBackend(memory()), onlineBackend: async () => online });
  await a.init();
  await a.resetPassword(' a@b.c ');
  assert.equal(online.reset, 'a@b.c');
  await assert.rejects(() => a.resetPassword('nope'), { code: 'auth/invalid-email' });
});
