// THE LEVELS of the computer player. Every number is here, so strength can be tuned without touching the search.
//   depth     how many moves ahead it looks at most
//   timeMs    time limit for one move (0 = none); it stops deepening when time is over
//   mistake   chance (0..1) that it simply plays a random move (a "slip")
//   tolerance it may choose any move whose value is within this many points of the best one (looser = more careless)
export const LEVELS = Object.freeze([
  { id: 1, key: 'beginner', depth: 1, timeMs: 0, mistake: 0.3, tolerance: 12 },
  { id: 2, key: 'easy', depth: 2, timeMs: 0, mistake: 0.12, tolerance: 8 },
  { id: 3, key: 'medium', depth: 4, timeMs: 0, mistake: 0.04, tolerance: 4 },
  { id: 4, key: 'hard', depth: 7, timeMs: 400, mistake: 0, tolerance: 1 },
  { id: 5, key: 'master', depth: 30, timeMs: 1500, mistake: 0, tolerance: 0 },
]);

export const MASTER = LEVELS[LEVELS.length - 1];
export const levelById = (id) => LEVELS.find((l) => l.id === id) || LEVELS[2];
