// THE SCREENS: the start menu, the game screen, the rules and the end-of-game box.
// All text comes from i18n; all rules come from core/rules.js through a Session. This file only connects them to the screen.

import { t, setLang, getLang, dirOf, LANGS } from '../i18n/index.js';
import { Session, HumanController } from '../game/session.js';
import { countPieces } from '../core/rules.js';
import { BoardView } from './boardView.js';

const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};
const button = (cls, text, onClick, disabled = false) => {
  const b = el('button', cls, text);
  b.type = 'button';
  b.disabled = disabled;
  if (onClick) b.addEventListener('click', onClick);
  return b;
};
const buildId = () => (typeof __BUILD_ID__ !== 'undefined' ? __BUILD_ID__ : 'dev');

export class App {
  constructor(root) {
    this.root = root;
    this.session = null;
  }

  applyLang(code) {
    const lang = setLang(code);
    document.documentElement.lang = lang;
    document.documentElement.dir = dirOf();
    try {
      localStorage.setItem('lang', lang);
    } catch {
      /* private mode: the choice just is not remembered */
    }
  }

  _screen(node) {
    this.root.textContent = '';
    this.root.appendChild(node);
  }

  // ---------------------------------------------------------------- start menu
  showHome() {
    this._leaveGame();
    const home = el('div', 'screen home');
    home.appendChild(el('h1', 'title', t('appName')));
    home.appendChild(el('p', 'tagline', t('tagline')));
    const menu = el('div', 'menu');
    menu.appendChild(button('btn primary', t('playLocal'), () => this.startLocal()));
    for (const key of ['playAI', 'playOnline']) {
      const b = button('btn', '', null, true);
      b.appendChild(el('span', '', t(key)));
      b.appendChild(el('span', 'badge', t('soon')));
      menu.appendChild(b);
    }
    menu.appendChild(button('btn ghost', t('howTo'), () => this.showRules()));
    home.appendChild(menu);

    const other = getLang() === 'ar' ? 'en' : 'ar';
    const foot = el('div', 'foot');
    foot.appendChild(button('link', LANGS[other].name, () => (this.applyLang(other), this.showHome())));
    foot.appendChild(el('span', 'ver', t('version', { id: buildId() })));
    home.appendChild(foot);
    this._screen(home);
  }

  showRules() {
    const box = this._modal(t('rulesTitle'));
    const list = el('ol', 'rules');
    for (const k of ['rules1', 'rules2', 'rules3', 'rules4']) list.appendChild(el('li', '', t(k)));
    box.body.appendChild(list);
    box.actions.appendChild(button('btn primary', t('close'), () => box.close()));
  }

  _modal(title) {
    const back = el('div', 'modal-back');
    const card = el('div', 'modal');
    card.appendChild(el('h2', '', title));
    const body = el('div', 'modal-body');
    const actions = el('div', 'modal-actions');
    card.append(body, actions);
    back.appendChild(card);
    document.body.appendChild(back);
    return { body, actions, close: () => back.remove() };
  }

  // ---------------------------------------------------------------- the game
  startLocal() {
    this._leaveGame();
    this.human = new HumanController(); // one person-controller serves both players: they share the device
    this.session = new Session({ controllers: [this.human, this.human] });
    this.selected = null;
    this.context = null;

    const game = el('div', 'screen game');
    this.topBar = this._playerBar(1, true);
    this.bottomBar = this._playerBar(0, false);
    this.status = el('div', 'status');
    this.board = new BoardView((cell) => this._tap(cell));
    const wrap = el('div', 'board-wrap');
    wrap.appendChild(this.board.el);
    const tools = el('div', 'tools');
    tools.appendChild(button('btn small', t('restart'), () => this._confirmRestart()));
    tools.appendChild(button('btn small ghost', t('menu'), () => this.showHome()));
    game.append(this.topBar.el, wrap, this.status, this.bottomBar.el, tools);
    this._screen(game);

    this.board.reset(this.session.state.board);
    this.human.onTurn = (context) => {
      this.context = context;
      this.selected = context.state.chain; // after a capture with multi-jump, the same piece must continue
      this._refresh();
    };
    this.session.on((event) => {
      this.board.handle(event);
      if (event.type === 'end') this._showEnd(event.result);
    });
    this.session.run();
  }

  _playerBar(player, flipped) {
    const el_ = el('div', `bar${flipped ? ' flipped' : ''}`);
    const chip = el('span', `chip p${player}`);
    const name = el('span', 'name', t(player === 0 ? 'player1' : 'player2'));
    const count = el('span', 'count');
    el_.append(chip, name, count);
    return { el: el_, count, player };
  }

  _leaveGame() {
    if (this.session) this.session.stop();
    this.session = null;
    this.human = null;
    document.querySelectorAll('.modal-back').forEach((n) => n.remove());
  }

  _refresh() {
    const s = this.session.state;
    const n = countPieces(s);
    this.topBar.count.textContent = t('pieces', { n: n[1] });
    this.bottomBar.count.textContent = t('pieces', { n: n[0] });
    this.topBar.el.classList.toggle('active', !s.result && s.turn === 1);
    this.bottomBar.el.classList.toggle('active', !s.result && s.turn === 0);
    const name = t(s.turn === 0 ? 'player1' : 'player2');
    this.status.textContent = s.result ? '' : s.chain !== null ? t('mustContinue') : t('turnOf', { name });
    this.status.className = `status p${s.turn}`;
    const mine = this.context && this.selected !== null ? this.context.moves.filter((m) => m.from === this.selected) : [];
    this.board.hints(this.selected, mine);
  }

  _tap(cell) {
    const ctx = this.context;
    if (!ctx || this.session.state.result) return;
    const { state, moves, player } = ctx;
    if (state.chain === null && state.board[cell] === player) {
      const movable = moves.some((m) => m.from === cell);
      this.selected = movable && this.selected !== cell ? cell : null; // tap again to un-select
      this._refresh();
      return;
    }
    if (this.selected === null) return;
    const move = moves.find((m) => m.from === this.selected && m.to === cell);
    if (!move) return;
    this.selected = null;
    this.context = null;
    this.board.hints(null, []);
    this.human.submit(move);
    this._refresh();
  }

  _confirmRestart() {
    const box = this._modal(t('confirmRestart'));
    box.actions.appendChild(button('btn primary', t('yes'), () => (box.close(), this.startLocal())));
    box.actions.appendChild(button('btn ghost', t('no'), () => box.close()));
  }

  _showEnd(result) {
    this._refresh();
    const title = result.winner === null ? t('draw') : t('winner', { name: t(result.winner === 0 ? 'player1' : 'player2') });
    const reason = { eliminated: 'reasonEliminated', blocked: 'reasonBlocked', quiet: 'reasonQuiet' }[result.reason];
    // a short pause so the last capture can be seen before the box appears
    setTimeout(() => {
      if (!this.session || !this.session.state.result) return;
      const box = this._modal(title);
      box.body.appendChild(el('p', '', t(reason)));
      box.actions.appendChild(button('btn primary', t('playAgain'), () => (box.close(), this.startLocal())));
      box.actions.appendChild(button('btn ghost', t('menu'), () => (box.close(), this.showHome())));
    }, 600);
  }
}
