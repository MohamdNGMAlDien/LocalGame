# Local Table

A 5 × 5 capture board game for phones. Two players can share one device, or one player can play against the computer (five levels); online play comes next.
Open it in a browser, or install it on the phone from the browser menu ("Add to home screen"): it then opens full screen and works offline.

## Run and test

```
npm install
npm run dev      # open the address it prints (the phone must be on the same Wi-Fi)
npm test         # all the automatic tests (no extra packages needed)
npm run build    # the files that get published
```

Pushing to `main` builds and publishes the game through GitHub Actions (`.github/workflows/deploy.yml`).
In the repository settings, *Pages* must use **GitHub Actions** as its source (one-time setting).

## How the code is organised

The game is split in layers. Each layer only talks to the one below it, so a big new feature is added in ONE place and the rest stays untouched.

| Folder | What it does | Knows about |
| --- | --- | --- |
| `src/core/rules.js` | The rules: board, legal moves, captures, who wins. Pure logic on plain data (works in the browser, in tests and on a server). | nothing |
| `src/game/session.js` | One game from start to end: asks the player whose turn it is for a move, applies it, announces events. | rules |
| `src/ui/` | What you see: menu, board, animations, dialogs. | session, i18n |
| `src/i18n/` | Every text, in every language (Arabic and English now). | nothing |
| `tests/` | Automatic tests of the rules, the session and the texts. | |

Two ideas make later growth cheap:

* **Controllers.** Every player is a *controller* with one method, `chooseMove(...)`. A person tapping the board is a `HumanController`.
  The computer and a player on another phone will be two more controllers. The session and the rules never change when a new kind of player appears.
* **Events.** Everything that happens (`move`, `capture`, `turn`, `end`...) is announced as a small plain event.
  The screen animates them; sound, particles, vibration, chat bubbles, spectators or a replay can listen to the same events without touching the rules.

## Where each future feature goes

| Feature | Where it plugs in |
| --- | --- |
| Computer player (done) | `src/ai/` (fast engine, search, levels, `ComputerPlayer`, background worker) and `src/game/aiController.js` |
| Online matches | a server (Node, same `core/rules.js`) is the referee: it validates each move and relays it. The client gets a `RemoteController`. Moves and states are JSON already. |
| Matchmaking, friends, chat rooms | the server side + new screens in `src/ui/`; the game session is not involved in them |
| Special effects and sounds | listeners on the session events (`session.on(...)`) |
| Changing a rule or a number (points, penalties, repeat limit, resign time) | `DEFAULT_RULES` in `src/core/rules.js`; new rules and special pieces or cells are added next to them |
| More languages | one more block in `src/i18n/index.js` (a test checks that no text is missing) |
| Accounts, profiles, merit points | the rules already report each match's merit change (`result.merit`); a profile module next to `session` stores it, first on the device, later on the server |

The rules as implemented are written in plain words in [docs/RULES.md](docs/RULES.md).

## The computer player

| File | What it does |
|---|---|
| `src/ai/fastGame.js` | The same rules as `core/rules.js` in a fast form (two 25-bit numbers). A test checks that it gives exactly the same moves as the real rules. |
| `src/ai/search.js` | The search: alpha-beta, iterative deepening, position memory, move ordering, capture extension. `analyze(state)` gives a value for **every** legal move (the base for the "best move" hint, move judging and rewards). |
| `src/ai/levels.js` | The five levels (beginner, easy, medium, hard, master): depth, time per move, slips. All numbers are in one place. |
| `src/ai/player.js` | `ComputerPlayer.choose(state)`: picks the move of a level, avoids repeating moves. |
| `src/ai/worker.js` | Runs the computer in a background thread so the screen never freezes. |
| `src/game/aiController.js` | Plugs the computer into a `Session` like any other player. |
| `tools/tournament.mjs` | Computer against computer, to measure strength: `node tools/tournament.mjs 5 4 8 0.1` (level 5 vs level 4, 8 games, 10% of the time limit). |

Strength is measured by tournaments, not promised: in the first measurements every level beat the one below it (20-0 in each pair up to "hard"; "master" beat "hard" 8-0 with a tenth of its time).


## Accounts

| File | What it does |
|---|---|
| `src/account/accounts.js` | `Accounts`: who is playing and the profile (name, merit, matches, wins). Works with any backend; a signed-out player is a guest whose profile stays on the device. |
| `src/account/firebaseBackend.js` | The online accounts with Firebase (email + password, Google; profile in Firestore `users/{id}`). Loaded only when needed. |
| `src/account/config.js` | Firebase connection settings (public by design). |
| `firestore.rules` | The database rules: a player reads and changes only his own profile. Paste them in Firebase → Firestore → Rules. |

Note: for now the game itself writes merit and statistics. Before online or ranked matches the results must be decided by a server and the rules will forbid client writes to merit.

## Online friendly matches (rooms)

| File | What it does |
|---|---|
| `src/online/rooms.js` | Room codes, the room format, the seeded random generator, and `MemoryRooms` (the same service in memory, for tests). |
| `src/online/firebaseRooms.js` | The rooms in Firestore (`rooms/{code}`). |
| `src/online/match.js` | `OnlineMatch`: a normal `Session` whose opponent is "the other phone". Moves travel through the room; every chance event comes from the room's seed, so both phones compute the same game. |

How it works: one player creates a room (a 5-letter code), the friend types it. The host plays side 0, the guest side 1 (the board is turned so everybody sits at the bottom).
Each phone checks every move with `core/rules.js`. Leaving a running match counts as giving up. Needs an account and enough merit points (`MIN_MERIT_ONLINE`).
Not yet: move timer, reconnecting after a drop, random opponents (next stage), a server referee and merit changes (ranked stage).

## Look

`src/ui/theme.js` + the `data-theme` blocks at the top of `src/ui/styles.css`: three colour themes (Night, Sand, Emerald), chosen with the three dots on the start screen and remembered on the device. All colours are variables, so a new look is only a new block of variables.

## Profile picture

`src/account/avatar.js` (what an avatar is: none, one of 12 built-in pictures, the computer, or the player's own photo cut square and shrunk to 96x96, about 4 KB, stored in the profile) and `src/ui/avatarView.js` (draws it). The name and picture are edited from the account box, shown on the start screen, in the player bars against the computer and online, and sent to the friend through the room.

## Sound

`src/audio/sound.js`: all sounds are synthesized in the browser (no sound files): select, move, capture, chain, repeat warning, your turn (online), win, lose, draw. `app.js` (`_soundFor`) says which event makes which sound. A speaker button on the start screen and in the game switches sound off; the choice is remembered. To change a sound, edit its notes at the top of the file.

