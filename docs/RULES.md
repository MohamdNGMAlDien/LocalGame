# Rules (as implemented)

**Board:** 5 × 5 = 25 cells.

**Start:** each player has 12 pieces. Each player fills two full rows on their own side and two cells of the middle row
(the top player the two cells on the left, the bottom player the two cells on the right, as seen from the bottom).
The centre cell is empty. The bottom player (player 1, amber) moves first.

**A move:** one piece moves one cell up, down, left or right into an empty cell. Never diagonally. Backwards and sideways are allowed.

**Capture:** if an opponent's piece is right next to your piece (left, right, up or down) and the cell right behind it is empty,
your piece may jump over it into that cell, and the opponent's piece is removed.

**Winning:** you win when the opponent has no pieces left.
A player who has no legal move loses.

## Decisions waiting for the owner (the code already supports both ways)

| Question | Now | Option |
| --- | --- | --- |
| Is capturing compulsory when it is possible? | no | `mustCapture: true` |
| After a capture, may/must the same piece keep jumping? | no, the turn passes | `multiJump: true` (the piece must keep jumping while it can) |
| What if a player cannot move? | that player loses | `blockedLoses: false` makes it a draw |
| Draw when nobody can make progress? | never | `quietMoveLimit: N` = draw after N moves without a capture |
| Who moves first? | bottom player | `firstPlayer: 1` |
