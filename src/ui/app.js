// THE SCREENS: the start menu, the game screen, the rules and the end-of-game box.
// All text comes from i18n; all rules come from core/rules.js through a Session. This file only connects them to the screen.

import { t, setLang, getLang, dirOf, LANGS } from '../i18n/index.js';
import { Session, HumanController } from '../game/session.js';
import { AIController } from '../game/aiController.js';
import { LEVELS } from '../ai/levels.js';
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
    menu.appendChild(button('btn primary', t('playAI'), () => this.showLevels()));
    menu.appendChild(button('btn', t('playLocal'), () => this.startGame({ mode: 'local' })));
    const online = button('btn', '', null, true);
    online.appendChild(el('span', '', t('playOnline')));
    online.appendChild(el('span', 'badge', t('soon')));
    menu.appendChild(online);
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
    for (const k of ['rules1', 'rules2', 'rules3', 'rules4', 'rules5']) list.appendChild(el('li', '', t(k)));
    box.body.appendChild(list);
    box.actions.appendChild(button('btn primary', t('close'), () => box.close()));
  }

  // the choice of the computer's level
  showLevels() {
    const box = this._modal(t('levelTitle'));
    const list = el('div', 'levels');
    for (const level of LEVELS) {
      const b = button('btn level', '', () => (box.close(), this.startGame({ mode: 'ai', level: level.id })));
      b.appendChild(el('strong', '', t(`level${level.id}`)));
      b.appendChild(el('small', '', t(`levelDesc${level.id}`)));
      list.appendChild(b);
    }
    box.body.appendChild(list);
    box.actions.appendChild(button('btn ghost', t('back'), () => box.close()));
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
  // setup = { mode: 'local' } (two people, one device) or { mode: 'ai', level } (a person at the bottom against the computer)
  startGame(setup) {
    this._leaveGame();
    this.setup = setup;
    this.human = new HumanController(); // in a local game one person-controller serves both players: they share the device
    if (setup.mode === 'ai') {
      this.ai = new AIController(undefined, setup.level, { onThinking: (on) => this._thinking(on) });
      this.session = new Session({ controllers: [this.human, this.ai] });
    } else {
      this.session = new Session({ controllers: [this.human, this.human] });
    }
    this.selected = null;
    this.context = null;

    const game = el('div', 'screen game');
    this.topBar = this._playerBar(1, setup.mode !== 'ai'); // against the computer nobody sits across the table: no upside-down bar
    this.bottomBar = this._playerBar(0, false);
    this.status = el('div', 'status');
    this.counter = el('div', 'counter');
    this.offerBox = el('div', 'offer hidden');
    this.toastBox = el('div', 'toast hidden');
    this.board = new BoardView((cell) => this._tap(cell));
    const wrap = el('div', 'board-wrap');
    wrap.appendChild(this.board.el);
    const tools = el('div', 'tools');
    this.stopBtn = button('btn small stop hidden', t('stop'), () => this._stopJumping());
    tools.appendChild(this.stopBtn);
    tools.appendChild(button('btn small', t('restart'), () => this._confirmRestart()));
    tools.appendChild(button('btn small ghost', t('menu'), () => this.showHome()));
    game.append(this.topBar.el, wrap, this.status, this.counter, this.offerBox, this.bottomBar.el, tools, this.toastBox);
    this._screen(game);

    this.board.reset(this.session.state.board);
    this.human.onTurn = (context) => {
      this.context = context;
      this.selected = context.state.chain; // after a capture the same piece may jump again
      this._refresh();
    };
    this.session.on((event) => this._onEvent(event));
    this.session.run();
  }

  _onEvent(event) {
    this.board.handle(event);
    switch (event.type) {
      case 'warn': this._toast(t('warnRepeat'), 'warn'); break;
      case 'forced': this._toast(t('forcedRepeat'), 'warn'); break;
      case 'decline': if (this.setup.mode !== 'ai' || event.player === 0) this._toast(t('declineNote', { n: event.penalty }), 'note'); break;
      case 'resignOffer': this._startOffer(event); break;
      case 'resignOfferCleared': this._stopOffer(); break;
      case 'end': this._stopOffer(); this._showEnd(event.result); break;
      default:
    }
  }

  _name(player) {
    if (this.setup && this.setup.mode === 'ai') return player === 0 ? t('you') : t('computer', { level: t(`level${this.setup.level}`) });
    return t(player === 0 ? 'player1' : 'player2');
  }

  _thinking(on) {
    this.thinkingNow = on;
    if (this.session) this._refresh();
  }

  _playerBar(player, flipped) {
    const el_ = el('div', `bar${flipped ? ' flipped' : ''}`);
    const chip = el('span', `chip p${player}`);
    const name = el('span', 'name', this._name(player));
    const count = el('span', 'count');
    el_.append(chip, name, count);
    return { el: el_, count, player };
  }

  _leaveGame() {
    if (this.session) this.session.stop();
    this._stopOffer();
    clearTimeout(this.toastTimer);
    this.session = null;
    this.human = null;
    if (this.ai) this.ai.close();
    this.ai = null;
    this.thinkingNow = false;
    document.querySelectorAll('.modal-back').forEach((n) => n.remove());
  }

  _refresh() {
    const s = this.session.state;
    const n = countPieces(s);
    const line = (player) => `${t('pieces', { n: n[player] })} · ${t('points', { n: s.score[player] })}`;
    this.topBar.count.textContent = line(1);
    this.bottomBar.count.textContent = line(0);
    this.topBar.el.classList.toggle('active', !s.result && s.turn === 1);
    this.bottomBar.el.classList.toggle('active', !s.result && s.turn === 0);
    const name = this._name(s.turn);
    const aiTurn = this.setup.mode === 'ai' && s.turn === 1;
    this.status.textContent = s.result ? '' : aiTurn ? t('thinking') : s.chain !== null ? t('mustContinue') : t('turnOf', { name });
    this.status.className = `status p${s.turn}`;
    this.counter.textContent = s.result ? '' : t('quietCounter', { n: s.quiet });
    this.stopBtn.classList.toggle('hidden', !(this.context && !s.result && s.chain !== null));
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
    const move = moves.find((m) => !m.stop && m.from === this.selected && m.to === cell);
    if (move) this._submit(move);
  }

  // "that is enough": stop jumping after a capture
  _stopJumping() {
    const stop = this.context && this.context.moves.find((m) => m.stop);
    if (stop) this._submit(stop);
  }

  _submit(move) {
    this.selected = null;
    this.context = null;
    this.board.hints(null, []);
    this.human.submit(move);
    this._refresh();
  }

  _toast(text, kind = 'note') {
    this.toastBox.textContent = text;
    this.toastBox.className = `toast ${kind}`;
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toastBox.classList.add('hidden'), 4200);
  }

  // a hopeless position: the player may resign; the clock shows when the match will be decided
  _startOffer({ player, seconds }) {
    this._stopOffer();
    let left = seconds;
    const name = this._name(player);
    const text = el('span', 'offer-text');
    const draw = () => (text.textContent = t('resignOfferText', { name, s: left }));
    draw();
    this.offerBox.textContent = '';
    this.offerBox.className = 'offer';
    this.offerBox.append(text);
    if (this.setup.mode !== 'ai' || player === 0) this.offerBox.append(button('btn small danger', t('resign'), () => this.session && this.session.resign(player))); // the computer never gives up
    this.offerTimer = setInterval(() => {
      left = Math.max(0, left - 1);
      draw();
    }, 1000);
  }

  _stopOffer() {
    clearInterval(this.offerTimer);
    this.offerTimer = null;
    if (this.offerBox) this.offerBox.className = 'offer hidden';
  }

  _confirmRestart() {
    const box = this._modal(t('confirmRestart'));
    box.actions.appendChild(button('btn primary', t('yes'), () => (box.close(), this.startGame(this.setup))));
    box.actions.appendChild(button('btn ghost', t('no'), () => box.close()));
  }

  _showEnd(result) {
    this._refresh();
    const names = [this._name(0), this._name(1)];
    const title = result.winner === null ? t('draw') : t('winner', { name: names[result.winner] });
    const reason = { eliminated: 'reasonEliminated', blocked: 'reasonBlocked', resigned: 'reasonResigned', timeout: 'reasonTimeout', repetition: 'reasonRepetition' }[result.reason];
    // a short pause so the last capture can be seen before the box appears
    setTimeout(() => {
      if (!this.session || !this.session.state.result) return;
      const box = this._modal(title);
      box.body.appendChild(el('p', '', t(reason)));
      box.body.appendChild(el('p', 'score-line', t('scoreLine', { a: names[0], sa: result.score[0], b: names[1], sb: result.score[1] })));
      result.merit.forEach((m, i) => m < 0 && box.body.appendChild(el('p', 'merit', t('meritLost', { n: -m, name: names[i] }))));
      box.actions.appendChild(button('btn primary', t('playAgain'), () => (box.close(), this.startGame(this.setup))));
      box.actions.appendChild(button('btn ghost', t('menu'), () => (box.close(), this.showHome())));
    }, 600);
  }
}
