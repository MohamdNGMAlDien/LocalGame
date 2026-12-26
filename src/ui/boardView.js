// DRAWS THE BOARD and reports taps. It does not know the rules: it is told what to show.
//   reset(board)           show a position
//   handle(event)          animate an event from the session ('move' slides a piece, 'capture' removes one)
//   hints(selected, moves) mark the selected piece and the cells it may go to
// The effects/sound layer can later listen to the same events; this file is only the drawing.

import { CELLS, rowOf, colOf } from '../core/rules.js';

const div = (cls) => {
  const d = document.createElement('div');
  d.className = cls;
  return d;
};

export class BoardView {
  /** @param {(cell:number)=>void} onTap   @param {{flip?:boolean}} options  flip = turn the board round (the player of side 1 sits at the bottom) */
  constructor(onTap, { flip = false } = {}) {
    this.flip = flip;
    this.el = div('board');
    this.cells = [];
    this.pieceLayer = div('piece-layer');
    this.pieces = new Map(); // cell -> piece element
    const built = [];
    for (let i = 0; i < CELLS; i++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `cell ${(rowOf(i) + colOf(i)) % 2 === 0 ? 'light' : 'dark'}`;
      b.dataset.cell = String(i);
      b.addEventListener('click', () => onTap(i));
      this.cells.push(b);
      built.push(b);
    }
    // the cells are drawn in screen order; with a turned board the last cell comes first
    for (let d = 0; d < CELLS; d++) this.el.appendChild(built[flip ? CELLS - 1 - d : d]);
    this.el.appendChild(this.pieceLayer);
  }

  _place(piece, cell) {
    const shown = this.flip ? CELLS - 1 - cell : cell;
    piece.style.transform = `translate(${colOf(shown) * 100}%, ${rowOf(shown) * 100}%)`;
  }

  reset(board) {
    this.pieceLayer.textContent = '';
    this.pieces.clear();
    board.forEach((owner, cell) => {
      if (owner === null) return;
      const piece = div(`piece p${owner}`);
      piece.appendChild(div('disc'));
      this._place(piece, cell);
      this.pieceLayer.appendChild(piece);
      this.pieces.set(cell, piece);
    });
    this.hints(null, []);
  }

  handle(event) {
    if (event.type === 'move') {
      const piece = this.pieces.get(event.from);
      if (!piece) return;
      this.pieces.delete(event.from);
      this.pieces.set(event.to, piece);
      this._place(piece, event.to);
    } else if (event.type === 'capture') {
      const piece = this.pieces.get(event.cell);
      if (!piece) return;
      this.pieces.delete(event.cell);
      piece.classList.add('captured');
      setTimeout(() => piece.remove(), 400);
    }
  }

  /** selected = cell of the chosen piece (or null); moves = the moves of that piece. */
  hints(selected, moves) {
    for (const c of this.cells) c.classList.remove('selected', 'target', 'capture');
    if (selected === null) return;
    this.cells[selected].classList.add('selected');
    for (const m of moves) if (!m.stop) this.cells[m.to].classList.add(m.capture === null ? 'target' : 'capture');
  }
}
