// THE RULES OF THE GAME - pure logic, no screen, no sound, no network.
// The same file will run in the browser, in tests, in the computer player and (later) on the online server,
// so everybody always agrees on what is allowed and how the points are counted.
//
// Board: 5 x 5 = 25 cells, numbered 0..24 row by row (cell = row * 5 + column, row 0 is the top).
// Players: 0 (starts at the bottom) and 1 (starts at the top). board[cell] is null, 0 or 1.
// Everything here is plain data (numbers, arrays, objects), so a state or a move can be saved, replayed or sent over the network as JSON.

export const SIZE = 5;
export const CELLS = SIZE * SIZE;

// ALL THE NUMBERS AND SWITCHES OF THE GAME LIVE HERE. Change a value here and the whole game follows.
export const DEFAULT_RULES = Object.freeze({
  firstPlayer: 'random', // 'random', 0 or 1
  mustCapture: false, // true = if you can capture you MUST capture (off: capturing is optional)
  multiJump: 'optional', // after a capture the same piece may jump again: 'off' | 'optional' (you may stop) | 'forced'
  blockedLoses: true, // true = a player who cannot move loses; false = it is a draw

  // MATCH POINTS (counted in the match; the winner also gets the bonus at the end)
  captureScore: 10, // for every piece you capture
  declinePenalty: 5, // taken off when you could capture but did something else (or stopped jumping)
  winBonus: 30, // for winning the match

  // REPEATING THE SAME MOVE (stalling)
  repeatLimit: 5, // the 5th time a player plays the same move (since the last capture) = a warning;
  //                 playing that same move once more = the game plays another random piece instead;
  //                 repeating it yet again later in the match = that player loses the match
  meritRepeatLoss: 5, // merit points (the long-term rating of the player's account) lost by the player who loses this way

  // A HOPELESS POSITION: a player with at most `resignMaxPieces` pieces against `resignOpponentMin` or more is offered to resign
  resignMaxPieces: 1,
  resignOpponentMin: 2,
  resignSeconds: 60, // if the match is not over after this time, it is decided in favour of the player with more pieces (then more points)
});

export const withDefaults = (rules) => ({ ...DEFAULT_RULES, ...(rules || {}) });
export const other = (player) => 1 - player;
export const idx = (row, col) => row * SIZE + col;
export const rowOf = (cell) => Math.floor(cell / SIZE);
export const colOf = (cell) => cell % SIZE;
export const isStop = (move) => move.stop === true;
const inside = (row, col) => row >= 0 && row < SIZE && col >= 0 && col < SIZE;
const DIRECTIONS = [[-1, 0], [1, 0], [0, -1], [0, 1]]; // up, down, left, right: no diagonals

/** Start position: 12 pieces each - two full rows, two pieces in the middle row, the centre cell empty. */
export function initialBoard() {
  const board = Array(CELLS).fill(null);
  for (let col = 0; col < SIZE; col++) {
    board[idx(0, col)] = 1;
    board[idx(1, col)] = 1;
    board[idx(3, col)] = 0;
    board[idx(4, col)] = 0;
  }
  board[idx(2, 0)] = 1;
  board[idx(2, 1)] = 1;
  board[idx(2, 3)] = 0;
  board[idx(2, 4)] = 0;
  return board;
}

/**
 * A new game. `random` is a function giving a number from 0 to 1 (Math.random by default; the online server will give its own).
 * state = {
 *   board, turn (whose move),
 *   chain (cell of the piece that has just captured and may jump again, or null),
 *   quiet (moves since the last capture), moves (moves played),
 *   score: [points of player 0, points of player 1],
 *   repeats / stage: bookkeeping of repeated moves (see applyMove),
 *   result (null while playing, then { winner: 0 | 1 | null (draw), reason, score, merit }) }
 */
export function createGame(rules, random = Math.random) {
  const R = withDefaults(rules);
  const turn = R.firstPlayer === 'random' ? (random() < 0.5 ? 0 : 1) : R.firstPlayer;
  return { board: initialBoard(), turn, chain: null, quiet: 0, moves: 0, score: [0, 0], repeats: [{}, {}], stage: [0, 0], result: null };
}

export function countPieces(state) {
  const n = [0, 0];
  for (const v of state.board) if (v !== null) n[v] += 1;
  return n;
}

// The moves of ONE piece: a step to an empty neighbour, or a jump over an enemy neighbour into the empty cell behind it.
function pieceMoves(board, from, player, jumpsOnly) {
  const out = [];
  const row = rowOf(from);
  const col = colOf(from);
  for (const [dr, dc] of DIRECTIONS) {
    const r1 = row + dr;
    const c1 = col + dc;
    if (!inside(r1, c1)) continue;
    const near = idx(r1, c1);
    if (board[near] === null) {
      if (!jumpsOnly) out.push({ from, to: near, capture: null });
    } else if (board[near] === other(player)) {
      const r2 = row + 2 * dr;
      const c2 = col + 2 * dc;
      if (inside(r2, c2) && board[idx(r2, c2)] === null) out.push({ from, to: idx(r2, c2), capture: near });
    }
  }
  return out;
}

/**
 * Every move the player to move may play now: [{ from, to, capture (cell of the eaten piece or null) }].
 * While a piece may keep jumping, its jumps are listed, plus (when multiJump is 'optional') the "stop" move
 * { from: cell, to: cell, capture: null, stop: true } which means "that is enough for this turn".
 */
export function legalMoves(state, rules) {
  if (state.result) return [];
  const R = withDefaults(rules);
  if (state.chain !== null) {
    const jumps = pieceMoves(state.board, state.chain, state.turn, true);
    return R.multiJump === 'optional' ? [...jumps, { from: state.chain, to: state.chain, capture: null, stop: true }] : jumps;
  }
  let moves = [];
  for (let cell = 0; cell < CELLS; cell++) {
    if (state.board[cell] === state.turn) moves = moves.concat(pieceMoves(state.board, cell, state.turn, false));
  }
  if (R.mustCapture && moves.some((m) => m.capture !== null)) moves = moves.filter((m) => m.capture !== null);
  return moves;
}

const copyState = (s) => ({
  ...s,
  board: s.board.slice(),
  score: s.score.slice(),
  repeats: s.repeats.map((r) => ({ ...r })),
  stage: s.stage.slice(),
});

// Ends the match: adds the win bonus and works out the merit changes.
function finish(next, winner, reason, R, events, meritLoser = null) {
  const score = next.score.slice();
  if (winner !== null) score[winner] += R.winBonus;
  const merit = [0, 0];
  if (reason === 'repetition' && meritLoser !== null) merit[meritLoser] = -R.meritRepeatLoss;
  next.score = score;
  next.result = { winner, reason, score, merit };
  events.push({ type: 'end', result: next.result });
  return next;
}

// Passes the turn and checks whether the match is over.
function endTurn(next, player, R, events) {
  next.turn = other(player);
  next.chain = null;
  events.push({ type: 'turn', player: next.turn });
  if (!next.board.includes(next.turn)) finish(next, player, 'eliminated', R, events);
  else if (legalMoves(next, R).length === 0) finish(next, R.blockedLoses ? player : null, 'blocked', R, events);
  return next;
}

/**
 * Plays one move. Returns { state: the NEW state (the old one is never changed), events }.
 * `random` is used only when a repeated move is replaced by a random one (see repeatLimit).
 * events say what happened, in order, so the screen / sound / online layer can react without knowing the rules:
 *   { type: 'move', player, from, to }      { type: 'capture', player, cell }     { type: 'chain', player, cell }
 *   { type: 'decline', player, penalty }    { type: 'turn', player }
 *   { type: 'warn', player, from, to }      { type: 'forced', player, replaced: {from,to}, move: {from,to} }   { type: 'forfeit', player }
 *   { type: 'end', result }
 * Throws if the move is not legal.
 */
export function applyMove(state, move, rules, random = Math.random) {
  const R = withDefaults(rules);
  const legal = legalMoves(state, R);
  let chosen = legal.find((m) => m.from === move.from && m.to === move.to);
  if (!chosen) throw new Error(`illegal move ${move.from} -> ${move.to}`);
  const player = state.turn;
  const next = copyState(state);
  const events = [];
  const couldCapture = legal.some((m) => m.capture !== null);
  next.moves += 1;

  // "that is enough": the piece stops jumping although it could jump again
  if (isStop(chosen)) {
    next.score[player] -= R.declinePenalty;
    events.push({ type: 'decline', player, penalty: R.declinePenalty });
    return { state: endTurn(next, player, R, events), events };
  }

  // repeating the same quiet move again and again
  let systemChosen = false;
  if (chosen.capture === null) {
    const key = `${chosen.from}-${chosen.to}`;
    const count = (next.repeats[player][key] || 0) + 1;
    if (count >= R.repeatLimit) {
      const stage = next.stage[player];
      if (count === R.repeatLimit && stage === 0) {
        events.push({ type: 'warn', player, from: chosen.from, to: chosen.to });
        next.stage[player] = 1;
      } else if (count > R.repeatLimit) {
        if (stage >= 2) {
          // it already happened once in this match: the player loses
          events.push({ type: 'forfeit', player });
          return { state: finish(next, other(player), 'repetition', R, events, player), events };
        }
        // the same move again after the warning: another piece moves instead (a random quiet move if there is one)
        const others = legal.filter((m) => m.from !== chosen.from);
        const quiet = others.filter((m) => m.capture === null);
        const pool = quiet.length ? quiet : others;
        next.stage[player] = 2;
        if (pool.length) {
          const alt = pool[Math.floor(random() * pool.length)];
          events.push({ type: 'forced', player, replaced: { from: chosen.from, to: chosen.to }, move: { from: alt.from, to: alt.to } });
          chosen = alt;
          systemChosen = true;
        }
      }
      // (the 5th time of a move that is only the way back of an already warned shuffle is simply allowed)
    }
    if (!systemChosen) next.repeats[player][key] = count;
  }

  // the move itself
  const captured = chosen.capture !== null;
  next.board[chosen.to] = player;
  next.board[chosen.from] = null;
  events.push({ type: 'move', player, from: chosen.from, to: chosen.to });
  if (captured) {
    next.board[chosen.capture] = null;
    next.score[player] += R.captureScore;
    next.quiet = 0;
    next.repeats = [{}, {}]; // the position has really changed: repeating starts from zero
    events.push({ type: 'capture', player, cell: chosen.capture });
  } else {
    next.quiet += 1;
    if (couldCapture && !systemChosen) {
      next.score[player] -= R.declinePenalty;
      events.push({ type: 'decline', player, penalty: R.declinePenalty });
    }
  }

  // the same piece may jump again
  if (captured && R.multiJump !== 'off' && pieceMoves(next.board, chosen.to, player, true).length > 0) {
    next.chain = chosen.to;
    events.push({ type: 'chain', player, cell: chosen.to });
    return { state: next, events };
  }
  return { state: endTurn(next, player, R, events), events };
}

// ------------------------------------------------------------------ hopeless positions

/** The player who is offered to resign (e.g. one piece against two or more), or null. */
export function resignOffer(state, rules) {
  if (state.result) return null;
  const R = withDefaults(rules);
  const n = countPieces(state);
  for (const p of [0, 1]) {
    if (n[p] > 0 && n[p] <= R.resignMaxPieces && n[other(p)] >= R.resignOpponentMin) return p;
  }
  return null;
}

/** A player gives up: the other one wins. */
export function resign(state, player, rules) {
  const R = withDefaults(rules);
  const next = copyState(state);
  const events = [{ type: 'resign', player }];
  return { state: finish(next, other(player), 'resigned', R, events), events };
}

/** The time of an offer is over and nobody gave up: the player with more pieces wins, then the one with more points. */
export function adjudicate(state, rules) {
  const R = withDefaults(rules);
  const n = countPieces(state);
  let winner = null;
  if (n[0] !== n[1]) winner = n[0] > n[1] ? 0 : 1;
  else if (state.score[0] !== state.score[1]) winner = state.score[0] > state.score[1] ? 0 : 1;
  const events = [];
  return { state: finish(copyState(state), winner, 'timeout', R, events), events };
}
