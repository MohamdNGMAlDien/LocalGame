# نط الكلب (LocalGame)

A 5 × 5 capture board game for phones. Two players share one device for now; playing against the computer and online come next.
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
| Play against the computer | a new `src/ai/` controller (it reads `legalMoves`, returns a move); a menu button already exists (disabled) |
| Online matches | a server (Node, same `core/rules.js`) is the referee: it validates each move and relays it. The client gets a `RemoteController`. Moves and states are JSON already. |
| Matchmaking, friends, chat rooms | the server side + new screens in `src/ui/`; the game session is not involved in them |
| Special effects and sounds | listeners on the session events (`session.on(...)`) |
| Changing a rule or a number (points, penalties, repeat limit, resign time) | `DEFAULT_RULES` in `src/core/rules.js`; new rules and special pieces or cells are added next to them |
| More languages | one more block in `src/i18n/index.js` (a test checks that no text is missing) |
| Accounts, profiles, merit points | the rules already report each match's merit change (`result.merit`); a profile module next to `session` stores it, first on the device, later on the server |

The rules as implemented are written in plain words in [docs/RULES.md](docs/RULES.md).
