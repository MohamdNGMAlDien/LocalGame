# Roadmap

Done
1. Rules engine with tests (moves, jumps, winning, optional rules).
2. Game session with pluggable players (controllers) and events.
3. Two players on one device: menu, board, hints, animations, win dialog, restart.
4. Arabic (default) and English texts, installable offline app, automatic publishing.
5. Final rules: optional capture and chained jumps, match points, repeat warning and penalty, resign offer with a one-minute clock, random first player.
6. Computer player: fast engine, five levels, background thread, level choice screen, tournament tool.

Next (one small step at a time)
- Use the engine's values for the "best move" hint, smart-move points and rewards (`analyze` is ready); tune the engine strength with more tournaments.
- (done: guest and account profile with merit and statistics.) Next for accounts: friends, ranked rules, server-side results.
- Sounds and small effects (they listen to the session events).
- Saved settings and a simple player profile on the device.
- Online stage 1 done (rooms with a code). Next: stage 2 (random opponent, move timer, dropped connections, rematch), then stage 3 (server referee, ranked matches, merit), friends and chat.
