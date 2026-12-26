// ONE ONLINE MATCH on this phone: a normal Session whose opponent is "the other phone", reached through the room.
//  - my controller is the person (or any controller) of this phone; after it chooses, the move is written to the room
//  - the remote controller waits until the next move appears in the room, and plays it
//  - every chance event (who starts, ...) comes from the room's seed, so both phones compute exactly the same game
import { Session } from '../game/session.js';
import { decodeMove, encodeMove, seededRandom } from './rooms.js';

const CANCELLED = { from: -1, to: -1 };

export class OnlineMatch {
  /**
   * @param service     room service (see rooms.js)
   * @param code        room code
   * @param side        0 (host) or 1 (guest): the side played on this phone
   * @param room        the room as it is when the match starts (needs seed)
   * @param mine        controller of this phone: chooseMove({state,moves,player}) / cancel()
   * @param rules       game rules (must be the same on both phones)
   * @param onError     called when the connection to the room fails (the match is stopped)
   */
  constructor({ service, code, side, room, mine, rules, onError }) {
    this.service = service;
    this.code = code;
    this.side = side;
    this.room = room;
    this.onError = onError;
    this.waiting = null;
    this.closed = false;

    const me = {
      chooseMove: async (context) => {
        const move = await mine.chooseMove(context);
        if (move.from < 0) return move;
        try {
          await this.service.pushMove(this.code, context.state.moves, encodeMove(move));
        } catch (e) {
          this._fail(e);
          return CANCELLED;
        }
        return move;
      },
      cancel: () => mine.cancel?.(),
    };
    const remote = {
      chooseMove: ({ state }) => new Promise((resolve) => {
        this.waiting = { ply: state.moves, resolve };
        this._deliver();
      }),
      cancel: () => {
        this.waiting?.resolve(CANCELLED);
        this.waiting = null;
      },
    };
    this.session = new Session({ rules, controllers: side === 0 ? [me, remote] : [remote, me], random: seededRandom(room.seed) });
    this.unwatch = service.watch(code, (r) => this._onRoom(r));
  }

  _fail(error) {
    if (this.closed) return;
    this.session.stop();
    this.onError?.(error);
  }

  _deliver() {
    if (!this.waiting || !this.room) return;
    const text = this.room.moves[this.waiting.ply];
    if (text === undefined) return;
    const { resolve } = this.waiting;
    this.waiting = null;
    resolve(decodeMove(text));
  }

  _onRoom(room) {
    if (this.closed) return;
    if (!room) {
      if (!this.session.state.result) this._fail(Object.assign(new Error('room gone'), { code: 'room/not-found' }));
      return;
    }
    if (this.room && room.moves.length < this.room.moves.length) return; // an older copy of the room arrived late: ignore it
    this.room = room;
    if (room.resigned !== null && room.resigned !== this.side && !this.session.state.result) this.session.resign(room.resigned);
    else this._deliver();
  }

  /** Starts the match (resolves with the result). */
  run() {
    return this.session.run();
  }

  /** This phone's player gives up. */
  resign() {
    if (this.session.state.result) return;
    this.session.resign(this.side);
    this.service.resign(this.code, this.side).catch(() => {});
  }

  /** Leaving the screen: a match still running counts as giving up; everything is released. */
  close() {
    if (this.closed) return;
    if (!this.session.state.result) this.resign();
    this.closed = true;
    this.unwatch?.();
    this.session.stop();
  }
}
