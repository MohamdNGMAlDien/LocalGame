# Rules (as implemented)

All the numbers below live in `DEFAULT_RULES` in `src/core/rules.js`. Change a value there and the whole game follows.

**Board:** 5 × 5 = 25 cells.

**Start:** each player has 12 pieces. Each player fills two full rows on their own side and two cells of the middle row
(the top player the two cells on the left, the bottom player the two cells on the right, as seen from the bottom).
The centre cell is empty. **Who moves first is random.**

**A move:** one piece moves one cell up, down, left or right into an empty cell. Never diagonally. Backwards and sideways are allowed.

**Capture:** if an opponent's piece is right next to your piece (left, right, up or down) and the cell right behind it is empty,
your piece may jump over it into that cell, and the opponent's piece is removed.
* Capturing is **optional** (`mustCapture: false`): you may leave a capture, for example as a sacrifice.
* After a capture the same piece **may** jump again if it can, or **stop** ("that is enough"). (`multiJump: 'optional'`; also possible: `'off'` and `'forced'`.)

## Match points (counted during the match)

| Event | Points |
| --- | --- |
| Each piece you capture | +10 (`captureScore`) |
| You could capture but did something else, or you stopped jumping although you could continue | −5 (`declinePenalty`) |
| Winning the match | +30 (`winBonus`) |

Points for *smart moves* (judged by the computer's analysis) and for clean play are planned together with the computer player.

## Winning

* You win when the opponent has no pieces left.
* A player who has no legal move loses (`blockedLoses`).
* **Hopeless position:** a player with one piece against two or more is offered a **Resign** button, and a one-minute clock starts (`resignSeconds`).
  If nobody resigns and the match is still not over when the minute ends, the player with **more pieces** wins; with equal pieces, the player with **more points**.
* There is no limit of moves without a capture; a small counter shows how many moves have passed since the last capture.

## Repeating the same move (stalling)

A "repetition" is a player playing the same move (the same piece from the same cell to the same cell) again and again since the last capture.
* 5th time (`repeatLimit`): **warning** (the move is still played).
* Playing that same move once more: the game **moves another piece instead** (a random quiet move of another piece).
* Repeating it again later in the same match: that player **loses the match** and loses **5 merit points** (`meritRepeatLoss`).
* Any capture resets the counting, because the position has really changed.

## Merit points (the player's rating over time)

Merit points belong to the player's *account*, not to one match, and are meant to decide what a player may do (for example, a low rating can block
ranked or online matches). **Decision:** at first, low merit points block playing online; more restrictions will be added later. The rules already report the change of each match (`result.merit`); storing them on the device, and later on the server, is a following step.

## Still to decide

* How the *smart moves* and *clean play* bonuses are valued (together with the computer player).
* What a low merit rating blocks, and what extra things lower it (for example leaving a match before it ends).
