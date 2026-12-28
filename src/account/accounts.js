// THE PLAYER'S ACCOUNT: who is playing, and the player's profile (name, merit points, match statistics).
// The game only talks to `Accounts`. Where the data really lives is a "backend" with a tiny interface, so it can be changed
// (Firebase now; another server later) without touching the screens:
//   backend.watch(callback)                  callback(user | null) now and whenever the sign-in changes;  user = { id, name }
//   backend.signUp(name, email, password)    -> user
//   backend.signIn(email, password)          -> user
//   backend.signInGoogle()                   -> user
//   backend.signOut()
//   backend.load(userId, name)               -> profile (created when it does not exist yet)
//   backend.apply(userId, change)            change = { played, wins, merit } (numbers to ADD) -> profile
// Not signed in = a guest: the profile then lives only on this device (LocalBackend).

import { isValidAvatar } from './avatar.js';

export const START_MERIT = 100; // merit points of a new player (a single number to change later)
export const MIN_MERIT_ONLINE = 50; // a player with fewer merit points may not play online (decision: low merit blocks online play)

export const newProfile = (name) => ({ name, avatar: '', merit: START_MERIT, played: 0, wins: 0 });

export function addChange(profile, change) {
  return {
    ...profile,
    played: profile.played + (change.played || 0),
    wins: profile.wins + (change.wins || 0),
    merit: profile.merit + (change.merit || 0),
  };
}

/** The guest: everything stays on this device. Also used by tests. */
export class LocalBackend {
  constructor(storage = globalThis.localStorage, key = 'guestProfile') {
    this.storage = storage;
    this.key = key;
  }

  watch(cb) {
    cb(null);
    return () => {};
  }

  async load(_id, name) {
    try {
      const saved = JSON.parse(this.storage.getItem(this.key));
      if (saved && typeof saved.merit === 'number') return saved;
    } catch {
      /* nothing saved yet */
    }
    return newProfile(name);
  }

  _save(next) {
    try {
      this.storage.setItem(this.key, JSON.stringify(next));
    } catch {
      /* no storage: the change is kept only while the game is open */
    }
    return next;
  }

  async apply(_id, change, current) {
    return this._save(addChange(current, change));
  }

  async update(_id, patch, current) {
    return this._save({ ...current, ...patch });
  }
}

export class Accounts {
  /**
   * @param guestBackend  keeps the guest profile on the device
   * @param onlineBackend (optional) the real accounts; loaded on first need so the game starts fast and works offline
   * @param guestName     name shown for a guest
   */
  constructor({ guestBackend, onlineBackend, guestName = 'Guest' }) {
    this.guest = guestBackend;
    this.getOnline = onlineBackend; // async function returning the online backend
    this.guestName = guestName;
    this.user = null;
    this.profile = newProfile(guestName);
    this.listeners = new Set();
    this.online = null;
  }

  on(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  _emit() {
    for (const fn of this.listeners) fn(this);
  }

  /** Starts: shows the guest profile at once, then asks the online service whether somebody is already signed in. */
  async init() {
    this.profile = await this.guest.load(null, '');
    this._emit();
    if (!this.getOnline) return;
    try {
      this.online = await this.getOnline();
      this.online.watch(async (user) => {
        this.user = user;
        this.profile = user ? await this.online.load(user.id, user.name) : await this.guest.load(null, '');
        this._emit();
      });
    } catch {
      this.online = null; // no connection: stays a guest
    }
  }

  get signedIn() {
    return this.user !== null;
  }

  get name() {
    return this.profile.name || (this.user ? this.user.name : this.guestName);
  }

  get avatar() {
    return this.profile.avatar || '';
  }

  async _need() {
    if (!this.online && this.getOnline) this.online = await this.getOnline();
    if (!this.online) throw Object.assign(new Error('offline'), { code: 'offline' });
    return this.online;
  }

  async signUp(name, email, password) {
    return (await this._need()).signUp(name.trim(), email.trim(), password);
  }

  async signIn(email, password) {
    return (await this._need()).signIn(email.trim(), password);
  }

  async signInGoogle() {
    return (await this._need()).signInGoogle();
  }

  async resetPassword(email) {
    return (await this._need()).resetPassword(email.trim());
  }

  async signOut() {
    if (this.online) await this.online.signOut();
  }

  /** Changes the name and/or the picture of the player: patch = { name?, avatar? } */
  async updateProfile(patch) {
    const next = {};
    if (patch.name !== undefined) {
      const name = String(patch.name).trim();
      if (!name || name.length > 30) throw Object.assign(new Error('name'), { code: 'need-name' });
      next.name = name;
    }
    if (patch.avatar !== undefined) {
      if (!isValidAvatar(patch.avatar)) throw Object.assign(new Error('avatar'), { code: 'bad-avatar' });
      next.avatar = patch.avatar;
    }
    const backend = this.user ? this.online : this.guest;
    this.profile = await backend.update(this.user ? this.user.id : null, next, this.profile);
    this._emit();
  }

  /** After a match: adds to the statistics and merit of whoever is playing (account or guest). */
  async recordMatch({ won, merit = 0 }) {
    const change = { played: 1, wins: won ? 1 : 0, merit };
    const backend = this.user ? this.online : this.guest;
    this.profile = await backend.apply(this.user ? this.user.id : null, change, this.profile);
    this._emit();
  }
}
