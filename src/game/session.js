// ONE GAME FROM START TO END. The session owns the state and asks the player whose turn it is for a move.
// It knows nothing about screens or the network: every player is a "controller" with one method,
//     chooseMove({ state, moves, player }) -> Promise<{ from, to }>
// - a person tapping the board      -> HumanController (below)
// - the computer                    -> an AI controller (later; it just thinks and returns a move)
// - a player on another phone       -> a RemoteController (later; it returns the move when it arrives over the network)
// All of them plug in the same way, so adding a way to play never changes the rules or the session.
//
// Things that happen are announced as events (see applyMove in core/rules.js, plus 'start' and 'stop'):
// the screen animates them, sound and effects can react to them, and later the same events can be sent to spectators.

import { createGame, legalMoves, applyMove, withDefaults } from '../core/rules.js';

export class Session {
  /** @param {{rules?:object, controllers:[object,object], state?:object}} options  state = continue a saved game */
  constructor({ rules, controllers, state }) {
    this.rules = withDefaults(rules);
    this.controllers = controllers;
    this.state = state || createGame(this.rules);
    this.history = []; // every move played: [{ from, to }], enough to replay the whole game
    this.listeners = new Set();
    this.stopped = false;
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
    while (!this.state.result && !this.stopped) {
      const player = this.state.turn;
      const moves = legalMoves(this.state, this.rules);
      const move = await this.controllers[player].chooseMove({ state: this.state, moves, player });
      if (this.stopped) break;
      this.play(move);
    }
    return this.state.result;
  }

  /** Applies one move (throws when it is illegal). Used by run(); also usable to replay a saved game. */
  play(move) {
    const { state, events } = applyMove(this.state, move, this.rules);
    this.state = state;
    this.history.push({ from: move.from, to: move.to });
    for (const e of events) this._emit(e);
  }

  /** Ends the session early (new game, back to the menu). Waiting controllers are cancelled. */
  stop() {
    this.stopped = true;
    for (const c of this.controllers) c.cancel?.();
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
    this.pending?.resolve({ from: -1, to: -1 }); // lets run() finish; the session is already stopped and ignores it
    this.pending = null;
  }
}
