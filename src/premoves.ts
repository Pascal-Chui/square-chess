// Premoves are local wishes, not chess moves. The projected board deliberately
// ignores opponent replies and checks geometry only; chess.js remains the
// authority for every eventual execution.
import type { Chess, Color, PieceSymbol, Square } from "chess.js";

export type Promotion = "q" | "r" | "b" | "n";
export type PremovablePiece = { type: PieceSymbol; color: Color };
export type Premove = { from: Square; to: Square; piece: PieceSymbol; promotion?: Promotion };
export type Projection = Map<Square, PremovablePiece>;
export const MAX_PREMOVES = 10;
export function premoveLimit(value: unknown): number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= MAX_PREMOVES
    ? value : MAX_PREMOVES;
}
const files = "abcdefgh";
const isPromotion = (p: unknown): p is Promotion => p === "q" || p === "r" || p === "b" || p === "n";
export function positionPieces(chess: Chess): Projection {
  const pieces: Projection = new Map();
  for (const row of chess.board()) for (const p of row)
    if (p) pieces.set(p.square, { type: p.type, color: p.color });
  return pieces;
}
export function needsPromotion(piece: PremovablePiece, to: Square) {
  return piece.type === "p" && to[1] === (piece.color === "w" ? "8" : "1");
}
// An opponent can vacate a square or provide a capture before execution. Own
// blockers cannot, except via earlier queued moves. Do not test check here.
export function canPlan(pieces: Projection, color: Color, from: Square, to: Square) {
  const p = pieces.get(from);
  if (!p || p.color !== color || from === to || pieces.get(to)?.color === color) return false;
  const x = files.indexOf(from[0]), y = Number(from[1]);
  const dx = files.indexOf(to[0]) - x, dy = Number(to[1]) - y;
  const ax = Math.abs(dx), ay = Math.abs(dy);
  const forward = color === "w" ? 1 : -1;
  const square = (f: number, r: number) => (files[f] + r) as Square;
  const own = (s: Square) => pieces.get(s)?.color === color;
  const clear = () => {
    const n = Math.max(ax, ay);
    for (let i = 1; i < n; i++)
      if (own(square(x + Math.sign(dx) * i, y + Math.sign(dy) * i))) return false;
    return true;
  };
  switch (p.type) {
    case "p":
      return dy === forward && ax <= 1 ||
        dx === 0 && dy === 2 * forward && y === (color === "w" ? 2 : 7) && clear();
    case "n": return ax * ay === 2;
    case "b": return ax === ay && clear();
    case "r": return (dx === 0 || dy === 0) && clear();
    case "q": return (dx === 0 || dy === 0 || ax === ay) && clear();
    case "k": {
      if (ax <= 1 && ay <= 1) return true;
      if (from !== (color === "w" ? "e1" : "e8") || dy !== 0 || ax !== 2 || !clear()) return false;
      const rook = pieces.get(square(dx > 0 ? 7 : 0, y));
      return rook?.type === "r" && rook.color === color &&
        (dx > 0 || !own(square(1, y)));
    }
  }
}
export function plannedMove(pieces: Projection, color: Color, from: Square, to: Square, promotion?: Promotion): Premove | null {
  if (!canPlan(pieces, color, from, to)) return null;
  const p = pieces.get(from)!;
  if (needsPromotion(p, to) !== isPromotion(promotion)) return null;
  return { from, to, piece: p.type, ...(promotion ? { promotion } : {}) };
}
function projectMove(pieces: Projection, color: Color, m: Premove) {
  const p = pieces.get(m.from)!;
  // Speculative capture, including possible en passant if the pawn is already
  // present. If the opponent subsequently changes this, execution revalidates.
  if (p.type === "p" && m.from[0] !== m.to[0] && !pieces.has(m.to)) {
    const adjacent = (m.to[0] + m.from[1]) as Square;
    const target = pieces.get(adjacent);
    if (target?.type === "p" && target.color !== color &&
        m.from[1] === (color === "w" ? "5" : "4")) pieces.delete(adjacent);
  }
  pieces.delete(m.from);
  pieces.set(m.to, { color, type: m.promotion ?? p.type });
  if (p.type === "k" && Math.abs(files.indexOf(m.from[0]) - files.indexOf(m.to[0])) === 2) {
    const kingSide = m.to[0] === "g";
    const rookFrom = ((kingSide ? "h" : "a") + m.from[1]) as Square;
    const rookTo = ((kingSide ? "f" : "d") + m.from[1]) as Square;
    pieces.delete(rookFrom);
    pieces.set(rookTo, { color, type: "r" });
  }
}
export function projectPremoves(chess: Chess, color: Color, queue: readonly Premove[]): Projection | null {
  const pieces = positionPieces(chess);
  for (const m of queue) {
    const next = plannedMove(pieces, color, m.from, m.to, m.promotion);
    if (!next || next.piece !== m.piece) return null;
    projectMove(pieces, color, m);
  }
  return pieces;
}
export function appendPremove(queue: readonly Premove[], move: Premove, limit: number): Premove[] | null {
  return queue.length < premoveLimit(limit) ? [...queue, move] : null;
}
// Never change the live game during validation. The exact piece, destination,
// and promotion must be legal on the actual turn (including checks and rights).
export function legalPremove(chess: Chess, color: Color, m: Premove): boolean {
  if (chess.turn() !== color || chess.isGameOver() ||
      chess.get(m.from)?.color !== color || chess.get(m.from)?.type !== m.piece) return false;
  return chess.moves({ square: m.from, verbose: true }).some(
    candidate => candidate.to === m.to && candidate.promotion === m.promotion,
  );
}
