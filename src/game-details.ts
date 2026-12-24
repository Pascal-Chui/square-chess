import { Chess, type Move, type Color, type PieceSymbol } from "chess.js";

const values: Record<PieceSymbol, number> = {p:1,n:3,b:3,r:5,q:9,k:0};
export function material(fen: string) {
  const game = new Chess(fen);
  let white = 0, black = 0;
  for (const row of game.board()) for (const p of row) if (p) {
    if (p.color === "w") white += values[p.type]; else black += values[p.type];
  }
  return white-black;
}
export function capturedBy(moves: readonly Move[], color: Color) {
  return moves.filter(m => m.color === color && m.captured).map(m => m.captured!)
    .sort((a,b) => values[a]-values[b]);
}
export function outcome(game: Chess, ended: string) {
  if (ended) return ended;
  if (game.isCheckmate()) return (game.turn() === "w" ? "Les Noirs" : "Les Blancs") + " gagnent — échec et mat";
  if (game.isStalemate()) return "Partie nulle — pat";
  if (game.isThreefoldRepetition()) return "Partie nulle — répétition";
  if (game.isInsufficientMaterial()) return "Partie nulle — matériel insuffisant";
  if (game.isDraw()) return "Partie nulle";
  return "";
}
export function undoAllowed(game: Chess, ended: string, mode: "local"|"bot"|"online", viewing = false) {
  return mode !== "online" && !ended && !game.isGameOver() && !viewing && game.history().length > 0;
}
export function exportPgn(game: Chess, ended: string) {
  // Clone to avoid mutating the live position or its headers.
  const clone = new Chess();
  clone.loadPgn(game.pgn());
  const result = outcome(game,ended);
  const pgnResult = result.startsWith("Les Blancs") ? "1-0" : result.startsWith("Les Noirs") ? "0-1" :
    result.startsWith("Partie nulle") ? "1/2-1/2" : "*";
  clone.setHeader("Event","Square Chess");
  clone.setHeader("Result",pgnResult);
  return clone.pgn();
}
// Compact reference of common opening families. Opening positions are matched
// by piece placement, turn and castling rights, so common transpositions work.
// Names/standard positions are chess facts; CC0 reference: lichess-org/chess-openings.
const lines: Array<[string,string,string]> = [
  ["B00","Début du pion roi","e4"],
  ["C20","Partie ouverte","e4 e5"],
  ["C50","Partie italienne","e4 e5 Nf3 Nc6 Bc4"],
  ["C54","Giuoco Piano","e4 e5 Nf3 Nc6 Bc4 Bc5"],
  ["C55","Défense des deux cavaliers","e4 e5 Nf3 Nc6 Bc4 Nf6"],
  ["C60","Partie espagnole (Ruy López)","e4 e5 Nf3 Nc6 Bb5"],
  ["C65","Défense berlinoise","e4 e5 Nf3 Nc6 Bb5 Nf6"],
  ["C45","Partie écossaise","e4 e5 Nf3 Nc6 d4"],
  ["C42","Défense Petrov","e4 e5 Nf3 Nf6"],
  ["C41","Défense Philidor","e4 e5 Nf3 d6"],
  ["C25","Partie viennoise","e4 e5 Nc3"],
  ["C30","Gambit du roi","e4 e5 f4"],
  ["B20","Défense sicilienne","e4 c5"],
  ["B22","Sicilienne Alapine","e4 c5 c3"],
  ["B90","Sicilienne Najdorf","e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6"],
  ["B70","Sicilienne Dragon","e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6"],
  ["C00","Défense française","e4 e6"],
  ["C02","Française — variante d’avance","e4 e6 d4 d5 e5"],
  ["B10","Défense Caro-Kann","e4 c6"],
  ["B12","Caro-Kann — variante d’avance","e4 c6 d4 d5 e5"],
  ["B01","Défense scandinave","e4 d5"],
  ["B02","Défense Alekhine","e4 Nf6"],
  ["B07","Défense Pirc","e4 d6 d4 Nf6 Nc3"],
  ["A40","Début du pion dame","d4"],
  ["D00","Partie fermée","d4 d5"],
  ["D06","Gambit dame","d4 d5 c4"],
  ["D20","Gambit dame accepté","d4 d5 c4 dxc4"],
  ["D30","Gambit dame refusé","d4 d5 c4 e6"],
  ["D10","Défense slave","d4 d5 c4 c6"],
  ["D02","Système de Londres","d4 d5 Nf3 Nf6 Bf4"],
  ["E20","Défense nimzo-indienne","d4 Nf6 c4 e6 Nc3 Bb4"],
  ["E60","Défense est-indienne","d4 Nf6 c4 g6"],
  ["D80","Défense Grünfeld","d4 Nf6 c4 g6 Nc3 d5"],
  ["A80","Défense hollandaise","d4 f5"],
  ["A10","Ouverture anglaise","c4"],
  ["A04","Début Réti","Nf3"],
  ["A05","Réti — deux cavaliers","Nf3 Nf6"],
  ["A02","Ouverture Bird","f4"],
  ["A00","Début Larsen","b3"],
];
const key = (fen:string) => fen.split(" ").slice(0,4).join(" ");
const book = new Map<string,{code:string,name:string}>();
for (const [code,name,line] of lines) {
  const g = new Chess();
  for (const san of line.split(" ")) g.move(san);
  book.set(key(g.fen()),{code,name});
}
export function opening(moves: readonly Move[]) {
  // Continue displaying the latest identified opening even after leaving its book.
  let found: {code:string,name:string}|null = null;
  for (const move of moves) {
    const next = book.get(key(move.after));
    if (next) found = next;
  }
  return found;
}
export type Evaluation = {cp:number} | {mate:number,winner?:Color};
export function readEvaluation(line: string, turn: Color): Evaluation | null {
  if (!line.startsWith("info ") || /\b(?:lowerbound|upperbound)\b/.test(line)) return null;
  const match = /\bscore (cp|mate) (-?\d+)\b/.exec(line);
  if (!match) return null;
  const signed = Number(match[2]) * (turn === "w" ? 1:-1);
  return match[1]==="mate" ? {mate:signed} : {cp:signed};
}
export function evaluationPercent(value: Evaluation) {
  return "mate" in value ? value.mate === 0 ? (value.winner === "b" ? 0 : 100) : value.mate > 0 ? 100 : 0 : Math.max(2, Math.min(98,50 + 50*Math.tanh(value.cp/400)));
}
export function evaluationLabel(value: Evaluation) {
  if ("mate" in value) return value.mate === 0 ? "Mat" : (value.mate < 0 ? "−" : "+") + "M" + Math.abs(value.mate);
  return (value.cp >= 0 ? "+" : "−") + (Math.abs(value.cp)/100).toFixed(1);
}
