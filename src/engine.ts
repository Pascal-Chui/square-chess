import { Chess, type Move, type PieceSymbol } from "chess.js";
const value: Record<PieceSymbol, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20000,
};
export function evaluate(g: Chess) {
  if (g.isCheckmate()) return g.turn() === "w" ? -100000 : 100000;
  if (g.isDraw()) return 0;
  let score = 0;
  g.board().forEach((row, r) =>
    row.forEach((p, c) => {
      if (!p) return;
      const central = 7 - Math.abs(3.5 - r) - Math.abs(3.5 - c);
      const advancement =
        p.type === "p" ? (p.color === "w" ? 6 - r : r - 1) * 9 : 0;
      score +=
        (p.color === "w" ? 1 : -1) *
        (value[p.type] +
          advancement +
          (p.type === "k"
            ? 0
            : central * (p.type === "n" || p.type === "b" ? 8 : 2)));
    }),
  );
  return score;
}
function ordered(g: Chess) {
  return g
    .moves({ verbose: true })
    .sort(
      (a, b) =>
        (b.captured ? value[b.captured] : 0) +
        (b.promotion ? 800 : 0) -
        (a.captured ? value[a.captured] : 0) -
        (a.promotion ? 800 : 0),
    );
}
function search(g: Chess, depth: number, alpha: number, beta: number): number {
  if (depth === 0 || g.isGameOver()) return evaluate(g);
  const max = g.turn() === "w";
  let best = max ? -Infinity : Infinity;
  for (const m of ordered(g)) {
    g.move(m);
    const s = search(g, depth - 1, alpha, beta);
    g.undo();
    best = max ? Math.max(best, s) : Math.min(best, s);
    if (max) alpha = Math.max(alpha, best);
    else beta = Math.min(beta, best);
    if (beta <= alpha) break;
  }
  return best;
}
export function bestMove(fen: string, depth: number): Move | undefined {
  const g = new Chess(fen),
    max = g.turn() === "w";
  let result: Move | undefined,
    best = max ? -Infinity : Infinity;
  const moves = ordered(g);
  if (depth === 0) return moves[Math.floor(Math.random() * moves.length)];
  for (const m of moves) {
    g.move(m);
    const s = search(g, depth - 1, -Infinity, Infinity);
    g.undo();
    if (!result || (max ? s > best : s < best)) {
      result = m;
      best = s;
    }
  }
  return result;
}
