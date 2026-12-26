// The computer as a player of a Session. It has the same shape as HumanController:
//   chooseMove({ state, moves, player }) -> Promise<{ from, to }>
// so the session does not know (or care) whether a person, the computer or - later - someone online is playing.
import { ComputerPlayer } from '../ai/player.js';

// Runs the computer in a background thread (Web Worker) when the browser has them, otherwise in the page itself.
function makeBackend(rules, level) {
  if (typeof Worker !== 'undefined') {
    try {
      const worker = new Worker(new URL('../ai/worker.js', import.meta.url), { type: 'module' });
      let nextId = 1;
      const waiting = new Map();
      worker.onmessage = (e) => {
        const entry = waiting.get(e.data.id);
        if (!entry) return;
        waiting.delete(e.data.id);
        if (e.data.error) entry.reject(new Error(e.data.error));
        else entry.resolve(e.data.result);
      };
      const call = (message) =>
        new Promise((resolve, reject) => {
          const id = nextId++;
          waiting.set(id, { resolve, reject });
          worker.postMessage({ id, ...message });
        });
      const ready = call({ type: 'init', rules, level });
      return {
        choose: (state) => ready.then(() => call({ type: 'choose', state })),
        analyze: (state) => ready.then(() => call({ type: 'analyze', state })),
        close: () => worker.terminate(),
      };
    } catch (e) {
      /* no worker: fall through to the plain version */
    }
  }
  const player = new ComputerPlayer(rules, level);
  const later = (fn) => new Promise((resolve) => setTimeout(() => resolve(fn()), 0)); // let the screen draw first
  return { choose: (state) => later(() => player.choose(state)), analyze: (state) => later(() => player.analyze(state, { exact: true })), close() {} };
}

export class AIController {
  /**
   * @param rules  game rules
   * @param level  level id (1..5) or a level object
   * @param options { minDelayMs: the computer never answers faster than this, so a move can be followed by the eye (default 600),
   *                  onThinking(true|false): called when it starts / stops thinking (the screen shows "thinking...") }
   */
  constructor(rules, level, { minDelayMs = 600, onThinking, backend } = {}) {
    this.minDelayMs = minDelayMs;
    this.onThinking = onThinking;
    this.backend = backend || makeBackend(rules, level);
    this.cancelled = false;
    this.release = null;
  }

  async chooseMove({ state }) {
    this.cancelled = false;
    this.onThinking?.(true);
    const started = Date.now();
    try {
      const choice = await Promise.race([
        this.backend.choose(state),
        new Promise((resolve) => (this.release = () => resolve(null))),
      ]);
      if (this.cancelled || !choice) return { from: -1, to: -1 };
      const wait = this.minDelayMs - (Date.now() - started);
      if (wait > 0) {
        await new Promise((resolve) => {
          this.release = resolve;
          setTimeout(resolve, wait);
        });
      }
      if (this.cancelled) return { from: -1, to: -1 };
      return { from: choice.from, to: choice.to };
    } finally {
      this.onThinking?.(false);
    }
  }

  /** Values of all the legal moves of a position (for the best-move hint and move judging, later). */
  analyze(state) {
    return this.backend.analyze(state);
  }

  cancel() {
    this.cancelled = true;
    this.release?.();
  }

  close() {
    this.cancel();
    this.backend.close?.();
  }
}
