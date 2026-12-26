// Replays a match record and shows where the computer (at a given depth) would have played differently.
//   node tools/replay.mjs "LG1 first=1 level=5 moves=..." [depth=10] [limitMs=1500] [threshold=4]
import { createGame, applyMove, withDefaults } from '../src/core/rules.js';
import { decodeRecord } from '../src/game/record.js';
import { Engine } from '../src/ai/search.js';

const [text, depth = 10, limit = 1500, threshold = 4] = process.argv.slice(2);
const rec = decodeRecord(text);
const R = withDefaults({});
const engine = new Engine(R, { ttBits: 20 });
let state = createGame({ ...R, firstPlayer: rec.first });
const show = (s) => {
  const rows = [];
  for (let r = 0; r < 5; r++) rows.push(s.board.slice(r * 5, r * 5 + 5).map((v) => (v === null ? '.' : v === 0 ? 'o' : 'x')).join(' '));
  return rows.join('\n');
};
rec.moves.forEach((mv, i) => {
  const a = engine.analyze(state, { maxDepth: +depth, timeMs: +limit, exact: true });
  const played = a.moves.find((m) => m.from === mv.from && m.to === mv.to);
  const best = a.moves[0];
  const loss = best.value - (played ? played.value : best.value);
  const who = state.turn === 0 ? 'bottom(o)' : 'top(x)';
  if (loss >= +threshold) {
    console.log(`\nmove ${i + 1} by ${who}: played ${mv.from}->${mv.to} (value ${played.value}); better ${best.from}->${best.to} (value ${best.value}); depth ${a.depth}`);
    console.log(show(state));
  }
  state = applyMove(state, mv, R).state;
});
console.log(`\nreplayed ${rec.moves.length} moves; ${state.result ? 'result: ' + JSON.stringify(state.result) : 'not finished'}`);
