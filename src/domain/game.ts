import { Chess, type Color, type Square, type PieceSymbol } from "chess.js";
export function snapshotPosition(game: Chess) {
  return {
    fen: game.fen(), pgn: game.pgn(), moves: game.history({verbose:true}),
    gameOver: game.isGameOver(), checkmate: game.isCheckmate(),
    draw: game.isDraw(), check: game.isCheck(),
  };
}
// Import the full PGN, not only the FEN: the history is needed for repetitions.
export function restorePosition(pgn: string, fen?: string, turn?: Color): Chess {
  const game = new Chess();
  if (pgn) game.loadPgn(pgn);
  if ((fen !== undefined && game.fen() !== fen) || (turn !== undefined && game.turn() !== turn))
    throw new Error("Invalid position snapshot");
  return game;
}
export function applyLegalMove(game: Chess, from: Square, to: Square, promotion?: PieceSymbol) {
  if (game.isGameOver()) return null;
  try { return game.move({from,to,promotion}); } catch { return null; }
}
