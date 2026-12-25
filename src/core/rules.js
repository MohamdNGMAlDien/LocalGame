// THE RULES OF THE GAME - pure logic, no screen, no sound, no network.
// The same file will run in the browser, in tests, in the computer player and (later) on the online server,
// so everybody always agrees on what is allowed.
//
// Board: 5 x 5 = 25 cells, numbered 0..24 row by row (cell = row * 5 + column, row 0 is the top).
// Players: 0 (starts at the bottom) and 1 (starts at the top). board[cell] is null, 0 or 1.
// Everything here is plain data (numbers, arrays, objects), so a state or a move can be saved, replayed or sent over the network as JSON.

export const SIZE = 5;
export const CELLS = SIZE * SIZE;

// The rules that can be switched on/off. The defaults are the rules the owner described; the other options are for later.
export const DEFAULT_RULES = Object.freeze({
  firstPlayer: 0, // who moves first
  mustCapture: false, // true = if you can capture you MUST capture
  multiJump: false, // true = after a capture the same piece must keep jumping while it can
  blockedLoses: true, // true = a player who cannot move loses; false = it is a draw
  quietMoveLimit: 0, // 0 = off; N = a draw after N moves in a row without any capture
});

export const withDefaults = (rules) => ({ ...DEFAULT_RULES, ...(rules || {}) });
export const other = (player) => 1 - player;
export const idx = (row, col) => row * SIZE + col;
export const rowOf = (cell) => Math.floor(cell / SIZE);
export const colOf = (cell) => cell % SIZE;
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
 * A new game. state = {
 *   board, turn (whose move),
 *   chain (cell of the piece that must keep jumping, or null), quiet (moves since the last capture), moves (moves played),
 *   result (null while playing, then { winner: 0 | 1 | null (draw), reason: 'eliminated' | 'blocked' | 'quiet' }) }
 */
export function createGame(rules) {
  const R = withDefaults(rules);
  return { board: initialBoard(), turn: R.firstPlayer, chain: null, quiet: 0, moves: 0, result: null };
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

/** Every move the player to move may play now: [{ from, to, capture (cell of the eaten piece or null) }]. */
export function legalMoves(state, rules) {
  if (state.result) return [];
  const R = withDefaults(rules);
  if (state.chain !== null) return pieceMoves(state.board, state.chain, state.turn, true);
  let moves = [];
  for (let cell = 0; cell < CELLS; cell++) {
    if (state.board[cell] === state.turn) moves = moves.concat(pieceMoves(state.board, cell, state.turn, false));
  }
  if (R.mustCapture && moves.some((m) => m.capture !== null)) moves = moves.filter((m) => m.capture !== null);
  return moves;
}

/**
 * Plays one move. Returns { state: the NEW state (the old one is never changed), events }.
 * events say what happened, in order, so the screen / sound / online layer can react without knowing the rules:
 *   { type: 'move', player, from, to }   { type: 'capture', player, cell }   { type: 'chain', player, cell }
 *   { type: 'turn', player }             { type: 'end', result }
 * Throws if the move is not legal.
 */
export function applyMove(state, move, rules) {
  const R = withDefaults(rules);
  const chosen = legalMoves(state, R).find((m) => m.from === move.from && m.to === move.to);
  if (!chosen) throw new Error(`illegal move ${move.from} -> ${move.to}`);
  const player = state.turn;
  const board = state.board.slice();
  const events = [];
  board[chosen.to] = player;
  board[chosen.from] = null;
  events.push({ type: 'move', player, from: chosen.from, to: chosen.to });
  const captured = chosen.capture !== null;
  if (captured) {
    board[chosen.capture] = null;
    events.push({ type: 'capture', player, cell: chosen.capture });
  }
  const next = { board, turn: player, chain: null, quiet: captured ? 0 : state.quiet + 1, moves: state.moves + 1, result: null };

  // the same piece keeps jumping (only when the multiJump rule is on)
  if (captured && R.multiJump && pieceMoves(board, chosen.to, player, true).length > 0) {
    next.chain = chosen.to;
    events.push({ type: 'chain', player, cell: chosen.to });
    return { state: next, events };
  }

  next.turn = other(player);
  events.push({ type: 'turn', player: next.turn });
  let result = null;
  if (!board.includes(next.turn)) result = { winner: player, reason: 'eliminated' };
  else if (legalMoves(next, R).length === 0) result = { winner: R.blockedLoses ? player : null, reason: 'blocked' };
  else if (R.quietMoveLimit > 0 && next.quiet >= R.quietMoveLimit) result = { winner: null, reason: 'quiet' };
  if (result) {
    next.result = result;
    events.push({ type: 'end', result });
  }
  return { state: next, events };
}
