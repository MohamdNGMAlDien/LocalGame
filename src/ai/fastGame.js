// FAST GAME REPRESENTATION for the computer player.
// The rules of the game live in src/core/rules.js (that file is the one and only referee).
// This file is the same rules written in a form that is much faster for searching millions of positions:
// a position is two 25-bit numbers (one bit per cell) seen from the point of view of the player to move:
//   mine   = cells holding the pieces of the player to move
//   theirs = cells holding the pieces of the opponent
//   chain  = cell of the piece that has just captured and may jump again (-1 = none)
// tests/ai.test.js checks that this generator gives exactly the same moves as core/rules.js.

import { SIZE, CELLS, withDefaults } from '../core/rules.js';

export const FULL = (1 << CELLS) - 1;
export const NONE = 31; // "no captured cell" inside an encoded move

// A move is one integer: from | to << 5 | captured << 10   (captured = NONE for a plain step).
// The "that is enough" move of a chain has from === to.
export const mvFrom = (m) => m & 31;
export const mvTo = (m) => (m >> 5) & 31;
export const mvCap = (m) => (m >> 10) & 31;
export const mkMove = (from, to, cap) => from | (to << 5) | (cap << 10);

// Tables: for every cell and direction (up, down, left, right) the neighbour and the cell behind it (-1 = off the board)
export const NEAR = new Int8Array(CELLS * 4).fill(-1);
export const FAR = new Int8Array(CELLS * 4).fill(-1);
{
  const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  for (let cell = 0; cell < CELLS; cell++) {
    const row = Math.floor(cell / SIZE);
    const col = cell % SIZE;
    dirs.forEach(([dr, dc], d) => {
      const r1 = row + dr;
      const c1 = col + dc;
      if (r1 < 0 || r1 >= SIZE || c1 < 0 || c1 >= SIZE) return;
      NEAR[cell * 4 + d] = r1 * SIZE + c1;
      const r2 = row + 2 * dr;
      const c2 = col + 2 * dc;
      if (r2 >= 0 && r2 < SIZE && c2 >= 0 && c2 < SIZE) FAR[cell * 4 + d] = r2 * SIZE + c2;
    });
  }
}

export function popcount(x) {
  x -= (x >>> 1) & 0x55555555;
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  x = (x + (x >>> 4)) & 0x0f0f0f0f;
  return Math.imul(x, 0x01010101) >>> 24;
}

/** Can the piece on `cell` (belonging to the mover) jump now? */
export function canJump(cell, mine, theirs) {
  const occupied = mine | theirs;
  for (let d = 0; d < 4; d++) {
    const near = NEAR[cell * 4 + d];
    if (near < 0 || !((theirs >> near) & 1)) continue;
    const far = FAR[cell * 4 + d];
    if (far >= 0 && !((occupied >> far) & 1)) return true;
  }
  return false;
}

/**
 * Writes the legal moves into `out` (jumps first, then steps) and returns how many there are.
 * `info.jumps` is set to the number of jumps found (so the caller knows whether a capture was available).
 * `rules` = { mustCapture, multiJump }.
 */
export const info = { jumps: 0 };
export function genMoves(mine, theirs, chain, rules, out) {
  const occupied = mine | theirs;
  let n = 0;
  if (chain >= 0) {
    for (let d = 0; d < 4; d++) {
      const near = NEAR[chain * 4 + d];
      if (near < 0 || !((theirs >> near) & 1)) continue;
      const far = FAR[chain * 4 + d];
      if (far >= 0 && !((occupied >> far) & 1)) out[n++] = mkMove(chain, far, near);
    }
    info.jumps = n;
    if (rules.multiJump === 'optional') out[n++] = mkMove(chain, chain, NONE);
    return n;
  }
  // jumps
  let bits = mine;
  while (bits) {
    const low = bits & -bits;
    bits ^= low;
    const cell = 31 - Math.clz32(low);
    for (let d = 0; d < 4; d++) {
      const near = NEAR[cell * 4 + d];
      if (near < 0 || !((theirs >> near) & 1)) continue;
      const far = FAR[cell * 4 + d];
      if (far >= 0 && !((occupied >> far) & 1)) out[n++] = mkMove(cell, far, near);
    }
  }
  const jumps = n;
  info.jumps = jumps;
  if (rules.mustCapture && jumps > 0) return n;
  // steps
  bits = mine;
  while (bits) {
    const low = bits & -bits;
    bits ^= low;
    const cell = 31 - Math.clz32(low);
    for (let d = 0; d < 4; d++) {
      const near = NEAR[cell * 4 + d];
      if (near >= 0 && !((occupied >> near) & 1)) out[n++] = mkMove(cell, near, NONE);
    }
  }
  return n;
}

// ---------------------------------------------------------------- conversion from / to the core format

/** Core state -> { mine, theirs, chain } seen from the player to move. */
export function fromState(state) {
  let mine = 0;
  let theirs = 0;
  for (let cell = 0; cell < CELLS; cell++) {
    const v = state.board[cell];
    if (v === null) continue;
    if (v === state.turn) mine |= 1 << cell;
    else theirs |= 1 << cell;
  }
  return { mine, theirs, chain: state.chain === null ? -1 : state.chain };
}

/** Encoded move -> core move { from, to, capture, (stop) } */
export function toCoreMove(m) {
  const from = mvFrom(m);
  const to = mvTo(m);
  if (from === to) return { from, to, capture: null, stop: true };
  const cap = mvCap(m);
  return { from, to, capture: cap === NONE ? null : cap };
}

export function rulesFor(rules) {
  const R = withDefaults(rules);
  return {
    mustCapture: R.mustCapture,
    multiJump: R.multiJump,
    blockedLoses: R.blockedLoses,
    captureScore: R.captureScore,
    declinePenalty: R.declinePenalty,
    winBonus: R.winBonus,
  };
}
