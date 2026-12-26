// A MATCH RECORD: a short text that says who started and every move, so a match can be replayed and studied later
// (for example to see why the computer played a move). Example:  LG1 first=1 level=5 moves=17-12,6-11,12-10
export function encodeRecord({ first, level, moves }) {
  return `LG1 first=${first}${level ? ` level=${level}` : ''} moves=${moves.map((m) => `${m.from}-${m.to}`).join(',')}`;
}

export function decodeRecord(text) {
  const parts = Object.fromEntries(String(text).trim().split(/\s+/).slice(1).map((p) => p.split('=')));
  if (!String(text).trim().startsWith('LG1') || parts.first === undefined) throw new Error('not a match record');
  const moves = (parts.moves || '').split(',').filter(Boolean).map((p) => {
    const [from, to] = p.split('-').map(Number);
    return { from, to };
  });
  return { first: Number(parts.first), level: parts.level ? Number(parts.level) : null, moves };
}
