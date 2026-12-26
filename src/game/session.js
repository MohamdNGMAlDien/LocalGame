// ONE GAME FROM START TO END. The session owns the state and asks the player whose turn it is for a move.
// It knows nothing about screens or the network: every player is a "controller" with one method,
//     chooseMove({ state, moves, player }) -> Promise<{ from, to }>
// - a person tapping the board      -> HumanController (below)
// - the computer                    -> an AI controller (later; it just thinks and returns a move)
// - a player on another phone       -> a RemoteController (later; it returns the move when it arrives over the network)
// All of them plug in the same way, so adding a way to play never changes the rules or the session.
//
// Things that happen are announced as events (see applyMove in core/rules.js, plus the ones below):
// the screen animates them, sound and effects can react to them, and later the same events can be sent to spectators.
//   'start', 'stop'
//   'resignOffer'  { player, seconds }   a hopeless position: that player may give up; the clock is running
//   'resignOfferCleared'                 the position is no longer hopeless
//   'resign'                             a player gave up (from core/rules.js)

import { createGame, legalMoves, applyMove, withDefaults, resignOffer, resign, adjudicate } from '../core/rules.js';

const realTimers = { set: (fn, ms) => setTimeout(fn, ms), clear: (id) => clearTimeout(id) };

export class Session {
  /**
   * @param {{rules?:object, controllers:[object,object], state?:object, random?:()=>number, timers?:{set:Function,clear:Function}}} options
   *   state = continue a saved game; random = source of chance (the online server will give its own); timers = replaceable clock (tests)
   */
  constructor({ rules, controllers, state, random, timers }) {
    this.rules = withDefaults(rules);
    this.controllers = controllers;
    this.random = random || Math.random;
    this.timers = timers || realTimers;
    this.state = state || createGame(this.rules, this.random);
    this.first = this.state.turn; // who started (needed to replay the match)
    this.history = []; // every move played: [{ from, to }], enough to replay the whole game
    this.listeners = new Set();
    this.stopped = false;
    this.offer = null; // { player, timer } while a hopeless position is being timed
  }

  /** Listen to events. Returns a function that stops listening. */
  on(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  _emit(event) {
    for (const l of this.listeners) l(event, this.state);
  }

  /** Plays the whole game. Resolves with the result when the game ends (or null if it was stopped). */
  async run() {
    this._emit({ type: 'start' });
    this._updateOffer();
    while (!this.state.result && !this.stopped) {
      const player = this.state.turn;
      const moves = legalMoves(this.state, this.rules);
      const move = await this.controllers[player].chooseMove({ state: this.state, moves, player });
      if (this.stopped || this.state.result) break; // stopped, or ended meanwhile (resigned, time over)
      this.play(move);
    }
    return this.state.result;
  }

  /** Applies one move (throws when it is illegal). Used by run(); also usable to replay a saved game. */
  play(move) {
    const { state, events } = applyMove(this.state, move, this.rules, this.random);
    this.history.push({ from: move.from, to: move.to });
    this._apply(state, events);
  }

  /** The player gives up. (The screen offers this when the position is hopeless; the rules allow it at any time.) */
  resign(player) {
    if (this.state.result || this.stopped) return;
    const { state, events } = resign(this.state, player, this.rules);
    this._apply(state, events);
    this._releaseControllers();
  }

  _apply(state, events) {
    this.state = state;
    for (const e of events) this._emit(e);
    this._updateOffer();
  }

  _releaseControllers() {
    for (const c of this.controllers) c.cancel?.();
  }

  // starts / stops the clock of a hopeless position
  _updateOffer() {
    const player = this.state.result ? null : resignOffer(this.state, this.rules);
    if (player === null) {
      if (this.offer) {
        this.timers.clear(this.offer.timer);
        this.offer = null;
        if (!this.state.result) this._emit({ type: 'resignOfferCleared' });
      }
      return;
    }
    if (this.offer && this.offer.player === player) return; // already running: it keeps its time
    if (this.offer) this.timers.clear(this.offer.timer);
    this.offer = { player, timer: this.timers.set(() => this._timeUp(), this.rules.resignSeconds * 1000) };
    this._emit({ type: 'resignOffer', player, seconds: this.rules.resignSeconds });
  }

  // nobody gave up in time: the match is decided
  _timeUp() {
    this.offer = null;
    if (this.state.result || this.stopped) return;
    const { state, events } = adjudicate(this.state, this.rules);
    this._apply(state, events);
    this._releaseControllers();
  }

  /** Ends the session early (new game, back to the menu). Waiting controllers are cancelled. */
  stop() {
    this.stopped = true;
    if (this.offer) this.timers.clear(this.offer.timer);
    this.offer = null;
    this._releaseControllers();
    this._emit({ type: 'stop' });
  }
}

/**
 * A person who plays by tapping. The screen calls submit(move) when the person chooses; the session is waiting for it.
 * One HumanController can serve both players when two people share a device.
 */
export class HumanController {
  constructor() {
    this.pending = null;
    this.onTurn = null; // the screen sets this: called with { state, moves, player } when it becomes a person's turn
  }

  chooseMove(context) {
    return new Promise((resolve) => {
      this.pending = { resolve, context };
      this.onTurn?.(context);
    });
  }

  /** Returns true when the move was accepted. */
  submit(move) {
    if (!this.pending) return false;
    const ok = this.pending.context.moves.find((m) => m.from === move.from && m.to === move.to);
    if (!ok) return false;
    const { resolve } = this.pending;
    this.pending = null;
    resolve({ from: ok.from, to: ok.to });
    return true;
  }

  cancel() {
    this.pending?.resolve({ from: -1, to: -1 }); // lets run() finish; the session is already over and ignores it
    this.pending = null;
  }
}
