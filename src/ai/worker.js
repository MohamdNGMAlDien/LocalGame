// The computer player runs here, in a background thread, so the screen never freezes while it thinks.
// Messages in:  { id, type: 'init', rules, level } | { id, type: 'choose', state } | { id, type: 'analyze', state }
// Messages out: { id, result } or { id, error }
import { ComputerPlayer } from './player.js';

let player = null;
self.onmessage = (event) => {
  const { id, type, rules, level, state } = event.data;
  try {
    if (type === 'init') {
      player = new ComputerPlayer(rules, level);
      self.postMessage({ id, result: true });
    } else if (type === 'choose') {
      self.postMessage({ id, result: player.choose(state) });
    } else if (type === 'analyze') {
      self.postMessage({ id, result: player.analyze(state, { exact: true }) });
    }
  } catch (error) {
    self.postMessage({ id, error: String(error && error.message ? error.message : error) });
  }
};
