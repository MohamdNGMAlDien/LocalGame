// THE SCREENS: the start menu, the game screen, the rules and the end-of-game box.
// All text comes from i18n; all rules come from core/rules.js through a Session. This file only connects them to the screen.

import { t, setLang, getLang, dirOf, LANGS } from '../i18n/index.js';
import { Session, HumanController } from '../game/session.js';
import { AIController } from '../game/aiController.js';
import { LEVELS } from '../ai/levels.js';
import { Accounts, LocalBackend, MIN_MERIT_ONLINE } from '../account/accounts.js';
import { Sound } from '../audio/sound.js';
import { avatarView } from './avatarView.js';
import { PRESETS, PRESET_COLORS, ROBOT, fileToAvatar } from '../account/avatar.js';
import { THEMES, applyTheme, savedTheme } from './theme.js';
import { OnlineMatch } from '../online/match.js';
import { normalizeCode } from '../online/rooms.js';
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
  constructor(root, accounts) {
    this.root = root;
    this.session = null;
    this.where = 'home';
    // accounts: the player's profile. The online part (Firebase) is loaded only when it is needed.
    this.accounts =
      accounts ||
      new Accounts({
        guestBackend: new LocalBackend(),
        onlineBackend: () => import('../account/firebaseBackend.js').then((m) => m.createFirebaseBackend()),
        guestName: t('guestName'),
      });
    this.accounts.on(() => this._accountChanged());
    this.sound = new Sound();
    document.addEventListener('pointerdown', () => this.sound.unlock(), { capture: true }); // browsers allow sound only after a touch
  }

  _accountChanged() {
    if (this.where === 'home') this.showHome();
    if (this.accountBox) this._renderAccount();
  }

  applyLang(code) {
    const lang = setLang(code);
    this.accounts.guestName = t('guestName');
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
    this.where = 'home';
    const home = el('div', 'screen home');
    // the little board of the brand mark: the start position of the game
    const mark = el('div', 'mark');
    for (const c of 'bbbbbbbbbbbb.aaaaaaaaaaaa') mark.appendChild(el('i', c === '.' ? '' : c));
    home.appendChild(mark);
    home.appendChild(el('h1', 'title', t('appName')));
    // the profile card at the top of the start screen: picture, name and merit; tap to open the account
    const me = button('profile-card', '', () => this.showAccount());
    const info = el('span', 'info');
    info.append(el('strong', '', this.accounts.name), el('small', '', t('meritLine', { n: this.accounts.profile.merit })));
    me.append(avatarView(this.accounts.avatar, this.accounts.name, 46), info, el('span', 'go', '‹'));
    home.appendChild(me);
    const menu = el('div', 'menu');
    menu.appendChild(button('btn primary', t('playAI'), () => this.showLevels()));
    menu.appendChild(button('btn', t('playLocal'), () => this.startGame({ mode: 'local' })));
    menu.appendChild(button('btn', t('playOnline'), () => this.showOnline()));
    home.appendChild(menu);

    // settings icon: three sliders, drawn as a picture so it takes the colours of the theme
    const gear = button('gear', '', () => this.showSettings());
    gear.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="17" r="2"/></svg>';
    gear.setAttribute('aria-label', t('settings'));
    home.appendChild(gear);
    this._screen(home);
  }

  // the settings box: look, sound, language, how to play, version
  showSettings() {
    const box = this._modal(t('settings'));
    const row = (label, ...controls) => {
      const r = el('div', 'setting');
      r.append(el('span', 'label', label), ...controls);
      box.body.appendChild(r);
      return r;
    };
    const themes = el('div', 'themes');
    const drawThemes = () => {
      themes.textContent = '';
      const current = document.documentElement.dataset.theme || savedTheme();
      for (const th of THEMES) {
        const sw = button(`swatch${th.id === current ? ' on' : ''}`, '', () => (applyTheme(th.id), drawThemes()));
        sw.title = t(th.nameKey);
        sw.setAttribute('aria-label', t(th.nameKey));
        sw.style.background = `linear-gradient(135deg, ${th.swatch[0]} 50%, ${th.swatch[1]} 50%)`;
        sw.style.boxShadow = `inset -8px -8px 0 -2px ${th.swatch[2]}, 0 0 0 1px var(--line)`;
        themes.appendChild(sw);
      }
    };
    drawThemes();
    row(t('themeLabel'), themes);
    const speaker = button('btn small', '', () => {
      this.sound.setEnabled(!this.sound.enabled);
      paint();
    });
    const paint = () => (speaker.textContent = this.sound.enabled ? `🔊 ${t('soundOn')}` : `🔇 ${t('soundOff')}`);
    paint();
    row(t('soundToggle'), speaker);
    const other = getLang() === 'ar' ? 'en' : 'ar';
    row(t('languageLabel'), button('btn small', LANGS[other].name, () => (box.close(), this.applyLang(other), this.showHome(), this.showSettings())));
    box.body.appendChild(button('btn', t('howTo'), () => (box.close(), this.showRules())));
    box.body.appendChild(el('p', 'note ver-line', t('version', { id: buildId() })));
    box.actions.appendChild(button('btn ghost', t('close'), () => box.close()));
  }

  showRules() {
    const box = this._modal(t('rulesTitle'));
    const list = el('ol', 'rules');
    for (const k of ['rules1', 'rules2', 'rules3', 'rules4', 'rules5']) list.appendChild(el('li', '', t(k)));
    box.body.appendChild(list);
    box.actions.appendChild(button('btn primary', t('close'), () => box.close()));
  }

  // the account box: sign in / create account (guest) or the profile (signed in)
  showAccount() {
    this.accountBox = this._modal(t('account'));
    this._renderAccount();
  }

  _renderAccount() {
    const box = this.accountBox;
    if (!box || !box.body.isConnected) {
      this.accountBox = null;
      return;
    }
    const a = this.accounts;
    box.body.textContent = '';
    box.actions.textContent = '';
    const close = () => {
      box.close();
      this.accountBox = null;
    };

    // the profile card (guest or signed in): picture, name, merit, statistics
    const head = el('div', 'profile-head');
    const lines = el('div', 'profile-lines');
    lines.append(el('p', 'who', a.name), el('p', '', t('meritLine', { n: a.profile.merit })), el('p', '', t('statsLine', { p: a.profile.played, w: a.profile.wins })));
    head.append(avatarView(a.avatar, a.name, 64), lines);
    box.body.appendChild(head);
    box.body.appendChild(button('btn', t('editProfile'), () => (close(), this.showProfileEdit())));

    if (a.signedIn) {
      box.actions.appendChild(button('btn ghost', t('signOut'), () => a.signOut()));
      box.actions.appendChild(button('btn ghost', t('close'), close));
      return;
    }

    // guest: sign in (email + password only) or create an account (name + email + password)
    box.body.appendChild(el('p', 'note', t('guestNote')));
    const tabs = el('div', 'tabs');
    const formIn = el('div', 'form');
    const formUp = el('div', 'form hidden');
    const tabIn = button('tab on', t('signIn'), () => show(true));
    const tabUp = button('tab', t('signUp'), () => show(false));
    tabs.append(tabIn, tabUp);
    const show = (signIn) => {
      formIn.classList.toggle('hidden', !signIn);
      formUp.classList.toggle('hidden', signIn);
      tabIn.classList.toggle('on', signIn);
      tabUp.classList.toggle('on', !signIn);
      msg.textContent = '';
    };
    const field = (type, key, auto) => {
      const input = el('input', 'field');
      input.type = type;
      input.placeholder = t(key);
      input.autocomplete = auto;
      return input;
    };
    // a password box with an eye to see what is typed
    const passwordField = (auto) => {
      const wrap = el('div', 'pass');
      const input = field('password', 'fieldPassword', auto);
      const eye = button('eye', '👁', () => {
        const hidden = input.type === 'password';
        input.type = hidden ? 'text' : 'password';
        eye.classList.toggle('on', hidden);
        eye.setAttribute('aria-label', t(hidden ? 'hidePassword' : 'showPassword'));
      });
      eye.type = 'button';
      eye.setAttribute('aria-label', t('showPassword'));
      wrap.append(input, eye);
      return { wrap, input };
    };
    const msg = el('p', 'auth-msg');
    const run = async (fn, done = '') => {
      msg.textContent = t('wait');
      try {
        await fn();
        msg.textContent = done;
      } catch (e) {
        msg.textContent = this._authError(e);
      }
    };

    const emailIn = field('email', 'fieldEmail', 'email');
    const passIn = passwordField('current-password');
    const forgot = button('link', t('forgotPassword'), () => run(async () => {
      if (!emailIn.value.trim()) throw Object.assign(new Error('email'), { code: 'auth/missing-email' });
      await a.resetPassword(emailIn.value);
    }, t('resetSent')));
    formIn.append(emailIn, passIn.wrap, forgot, button('btn primary', t('signIn'), () => run(() => a.signIn(emailIn.value, passIn.input.value))));

    const nameUp = field('text', 'fieldName', 'nickname');
    const emailUp = field('email', 'fieldEmail', 'email');
    const passUp = passwordField('new-password');
    formUp.append(nameUp, emailUp, passUp.wrap, button('btn primary', t('signUp'), () => run(async () => {
      if (!nameUp.value.trim()) throw Object.assign(new Error('name'), { code: 'need-name' });
      await a.signUp(nameUp.value, emailUp.value, passUp.input.value);
    })));

    box.body.append(tabs, formIn, formUp, msg);
    box.actions.append(button('btn', t('googleSignIn'), () => run(() => a.signInGoogle())), button('btn ghost', t('close'), close));
  }

  // change the name and the picture
  showProfileEdit() {
    const a = this.accounts;
    const box = this._modal(t('editProfile'));
    let avatar = a.avatar;
    const preview = el('div', 'avatar-preview');
    const redraw = () => {
      preview.textContent = '';
      preview.appendChild(avatarView(avatar, name.value || a.name, 72));
    };
    const name = el('input', 'field');
    name.value = a.name;
    name.maxLength = 30;
    name.placeholder = t('fieldName');
    name.oninput = redraw;
    const grid = el('div', 'avatar-grid');
    PRESETS.forEach((emoji, i) => {
      const b = button('avatar-pick', emoji, () => ((avatar = `p:${i}`), redraw()));
      b.style.background = PRESET_COLORS[i];
      grid.appendChild(b);
    });
    const msg = el('p', 'auth-msg');
    const file = el('input');
    file.type = 'file';
    file.accept = 'image/*';
    file.className = 'hidden';
    file.onchange = async () => {
      if (!file.files[0]) return;
      try {
        avatar = await fileToAvatar(file.files[0]);
        msg.textContent = '';
        redraw();
      } catch {
        msg.textContent = t('photoFailed');
      }
    };
    redraw();
    box.body.append(preview, name, el('p', 'note', t('chooseAvatar')), grid, file, msg);
    box.actions.append(
      button('btn primary', t('save'), async () => {
        msg.textContent = t('wait');
        try {
          await a.updateProfile({ name: name.value, avatar });
          box.close();
        } catch (e) {
          msg.textContent = this._authError(e);
        }
      }),
      button('btn', t('uploadPhoto'), () => file.click()),
      button('btn ghost', t('removePhoto'), () => ((avatar = ''), redraw())),
      button('btn ghost', t('cancel'), () => box.close()),
    );
  }

  _authError(e) {
    const code = String((e && e.code) || '');
    if (code === 'need-name') return t('authNeedName');
    if (/invalid-email|missing-email/.test(code)) return t('authEmail');
    if (/invalid-credential|wrong-password|user-not-found|missing-password/.test(code)) return t('authBad');
    if (code.includes('email-already-in-use')) return t('authExists');
    if (code.includes('weak-password')) return t('authWeak');
    if (/network|offline/.test(code)) return t('authNetwork');
    if (code.includes('popup-closed') || code.includes('cancelled-popup')) return '';
    return t('authFailed');
  }

  // ---------------------------------------------------------------- online friendly matches (rooms)
  async _roomService() {
    if (!this.rooms) this.rooms = await import('../online/firebaseRooms.js').then((m) => m.createFirebaseRooms());
    return this.rooms;
  }

  _roomError(e) {
    const code = String((e && e.code) || '');
    if (code === 'room/not-found') return t('roomNotFound');
    if (code === 'room/full') return t('roomFull');
    if (code === 'room/own') return t('roomOwn');
    if (code.includes('permission-denied')) return t('onlineSetup');
    if (/network|offline|unavailable/.test(code) || !code) return t('authNetwork');
    return t('authFailed');
  }

  showOnline() {
    const box = this._modal(t('onlineTitle'));
    const a = this.accounts;
    if (!a.signedIn) {
      box.body.appendChild(el('p', '', t('onlineNeedAccount')));
      box.actions.appendChild(button('btn primary', t('account'), () => (box.close(), this.showAccount())));
      box.actions.appendChild(button('btn ghost', t('back'), () => box.close()));
      return;
    }
    if (a.profile.merit < MIN_MERIT_ONLINE) {
      box.body.appendChild(el('p', '', t('onlineLowMerit', { n: a.profile.merit, min: MIN_MERIT_ONLINE })));
      box.actions.appendChild(button('btn ghost', t('back'), () => box.close()));
      return;
    }
    const msg = el('p', 'auth-msg');
    const input = el('input', 'field code');
    input.placeholder = t('roomCode');
    input.maxLength = 8;
    input.autocapitalize = 'characters';
    box.body.append(input, msg);
    const run = async (fn) => {
      msg.textContent = t('wait');
      try {
        await fn();
      } catch (e) {
        msg.textContent = this._roomError(e);
      }
    };
    box.actions.append(
      button('btn primary', t('createRoom'), () => run(() => this._createRoom(box))),
      button('btn', t('joinRoom'), () => run(async () => {
        const code = normalizeCode(input.value);
        const service = await this._roomService();
        const room = await service.join(code, this._me());
        box.close();
        this._startOnline(service, code, room, 1);
      })),
      button('btn ghost', t('back'), () => box.close()),
    );
  }

  // how this player shows to the friend in a room
  _me() {
    const a = this.accounts;
    return { id: a.user.id, name: a.name, avatar: a.avatar };
  }

  async _createRoom(lobby) {
    const service = await this._roomService();
    const { code } = await service.create(this._me());
    lobby.close();
    const box = this._modal(t('waitingFriend'));
    box.body.appendChild(el('p', 'room-code', code));
    let stop = null;
    const leave = () => {
      stop?.();
      box.close();
    };
    box.actions.appendChild(button('btn ghost', t('cancel'), () => (service.cancel(code).catch(() => {}), leave())));
    stop = service.watch(code, (room) => {
      if (room && room.guest && box.body.isConnected) {
        leave();
        this._startOnline(service, code, room, 0);
      }
    });
  }

  _startOnline(service, code, room, side) {
    this.startGame({ mode: 'online', service, code, room, side, names: [room.host.name, room.guest.name], avatars: [room.host.avatar || '', room.guest.avatar || ''] });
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
    this.where = 'game';
    this.setup = setup;
    this.human = new HumanController(); // in a local game one person-controller serves both players: they share the device
    this.bottom = setup.mode === 'online' ? setup.side : 0; // the player who sits at the bottom of this screen
    if (setup.mode === 'online') {
      this.match = new OnlineMatch({
        service: setup.service, code: setup.code, side: setup.side, room: setup.room, mine: this.human,
        onError: () => this._connectionLost(),
      });
      this.session = this.match.session;
    } else if (setup.mode === 'ai') {
      this.ai = new AIController(undefined, setup.level, { onThinking: (on) => this._thinking(on) });
      this.session = new Session({ controllers: [this.human, this.ai] });
    } else {
      this.session = new Session({ controllers: [this.human, this.human] });
    }
    this.selected = null;
    this.context = null;

    const game = el('div', 'screen game');
    this.topBar = this._playerBar(1 - this.bottom, setup.mode === 'local'); // only on a shared device does the other player sit across the table
    this.bottomBar = this._playerBar(this.bottom, false);
    this.status = el('div', 'status');
    this.counter = el('div', 'counter');
    this.offerBox = el('div', 'offer hidden');
    this.toastBox = el('div', 'toast hidden');
    this.board = new BoardView((cell) => this._tap(cell), { flip: this.bottom === 1 });
    const wrap = el('div', 'board-wrap');
    wrap.appendChild(this.board.el);
    const tools = el('div', 'tools');
    this.stopBtn = button('btn small stop hidden', t('stop'), () => this._stopJumping());
    tools.appendChild(this.stopBtn);
    if (setup.mode !== 'online') tools.appendChild(button('btn small', t('restart'), () => this._confirmRestart()));
    const speaker = button('btn small ghost', this.sound.enabled ? '🔊' : '🔇', () => {
      this.sound.setEnabled(!this.sound.enabled);
      speaker.textContent = this.sound.enabled ? '🔊' : '🔇';
    });
    speaker.setAttribute('aria-label', t('soundToggle'));
    tools.appendChild(speaker);
    tools.appendChild(button('btn small ghost', t('menu'), () => this._leaveToMenu()));
    game.append(this.topBar.el, wrap, this.status, this.counter, this.offerBox, this.bottomBar.el, tools, this.toastBox);
    this._screen(game);

    this.board.reset(this.session.state.board);
    this.human.onTurn = (context) => {
      this.context = context;
      this.selected = context.state.chain; // after a capture the same piece may jump again
      this._refresh();
    };
    this.session.on((event) => this._onEvent(event));
    if (this.match) this.match.run();
    else this.session.run();
  }

  // the menu button: an online match still running would be given up, so ask first
  _leaveToMenu() {
    if (this.setup.mode !== 'online' || !this.session || this.session.state.result) return this.showHome();
    const box = this._modal(t('confirmLeave'));
    box.actions.appendChild(button('btn primary', t('yes'), () => (box.close(), this.showHome())));
    box.actions.appendChild(button('btn ghost', t('no'), () => box.close()));
  }

  _connectionLost() {
    this.showHome();
    const box = this._modal(t('connLost'));
    box.actions.appendChild(button('btn primary', t('close'), () => box.close()));
  }

  // which sound goes with which event
  _soundFor(event) {
    const S = this.sound;
    switch (event.type) {
      case 'move': S.play('move'); break;
      case 'capture': S.play('capture'); break;
      case 'chain': setTimeout(() => S.play('chain'), 180); break;
      case 'warn': case 'forced': S.play('warn'); break;
      case 'turn':
        // a soft chime when the friend has played and it is my turn again (I may be looking elsewhere)
        if (this.setup.mode === 'online' && event.player === this.bottom) setTimeout(() => S.play('yourTurn'), 250);
        break;
      case 'end': {
        const w = event.result.winner;
        const mine = this.setup.mode === 'local' ? 'win' : w === this.bottom ? 'win' : 'lose';
        setTimeout(() => S.play(w === null ? 'draw' : mine), 300);
        break;
      }
      default:
    }
  }

  _onEvent(event) {
    this.board.handle(event);
    this._soundFor(event);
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
    if (this.setup && this.setup.mode === 'online') return player === this.setup.side ? t('you') : this.setup.names[player];
    if (this.setup && this.setup.mode === 'ai') return player === 0 ? t('you') : t('computer', { level: t(`level${this.setup.level}`) });
    return t(player === 0 ? 'player1' : 'player2');
  }

  // the picture beside a player's name (none when two people share the device)
  _avatarFor(player) {
    const s = this.setup;
    if (!s || s.mode === 'local') return null;
    if (s.mode === 'ai') return avatarView(player === 0 ? this.accounts.avatar : ROBOT, this._name(player), 30);
    return avatarView(player === s.side ? this.accounts.avatar : s.avatars[player], this._name(player), 30);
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
    const pic = this._avatarFor(player);
    el_.append(chip, ...(pic ? [pic] : []), name, count);
    return { el: el_, count, player };
  }

  _leaveGame() {
    if (this.match) this.match.close(); // an online match still running counts as given up
    else if (this.session) this.session.stop();
    this.match = null;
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
    this.topBar.count.textContent = line(this.topBar.player);
    this.bottomBar.count.textContent = line(this.bottomBar.player);
    this.topBar.el.classList.toggle('active', !s.result && s.turn === this.topBar.player);
    this.bottomBar.el.classList.toggle('active', !s.result && s.turn === this.bottomBar.player);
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
      if (this.selected !== null) this.sound.play('select');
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
    const mine = this.setup.mode === 'local' || player === this.bottom; // nobody resigns for the computer or for the friend
    if (mine) this.offerBox.append(button('btn small danger', t('resign'), () => (this.match ? this.match.resign() : this.session && this.session.resign(player))));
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
    // an account or guest profile keeps the statistics and merit of matches against the computer
    if (this.setup.mode === 'ai') this.accounts.recordMatch({ won: result.winner === 0, merit: result.merit[0] }).catch(() => {});
    setTimeout(() => {
      if (!this.session || !this.session.state.result) return;
      const box = this._modal(title);
      box.body.appendChild(el('p', '', t(reason)));
      box.body.appendChild(el('p', 'score-line', t('scoreLine', { a: names[0], sa: result.score[0], b: names[1], sb: result.score[1] })));
      result.merit.forEach((m, i) => m < 0 && box.body.appendChild(el('p', 'merit', t('meritLost', { n: -m, name: names[i] }))));
      if (this.setup.mode !== 'online') box.actions.appendChild(button('btn primary', t('playAgain'), () => (box.close(), this.startGame(this.setup))));
      box.actions.appendChild(button(this.setup.mode === 'online' ? 'btn primary' : 'btn ghost', t('menu'), () => (box.close(), this.showHome())));
    }, 600);
  }
}
