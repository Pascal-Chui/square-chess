import type { Move, PieceSymbol, Square } from "chess.js";

type Level = {
  label: string;
  detail: string;
  elo?: number;
  skill?: number;
  maxDepth?: number;
  thinkMs: number;
};
export const levels: readonly Level[] = [
  { label: "Découverte", detail: "Initiation", skill: 0, maxDepth: 3, thinkMs: 220 },
  { label: "Facile", detail: "≈ 1320 Elo", elo: 1320, thinkMs: 450 },
  { label: "Intermédiaire", detail: "≈ 1600 Elo", elo: 1600, thinkMs: 750 },
  { label: "Avancé", detail: "≈ 1900 Elo", elo: 1900, thinkMs: 1100 },
  { label: "Expert", detail: "≈ 2300 Elo", elo: 2300, thinkMs: 1600 },
  { label: "Puissance max", detail: "Sans bridage", thinkMs: 2500 },
];
export const defaultLevel = 3;
export function levelAt(index: number) {
  return levels[index] ?? levels[defaultLevel];
}

export type EngineMove = { from: Square; to: Square; promotion?: PieceSymbol };
export function parseBestMove(line: string): EngineMove | null {
  const m = /^bestmove ([a-h][1-8])([a-h][1-8])([qrbn])?(?:\s|$)/.exec(line);
  if (!m) return null;
  return {
    from: m[1] as Square,
    to: m[2] as Square,
    promotion: m[3] as PieceSymbol | undefined,
  };
}
export function positionCommand(fen: string, history: readonly Move[]) {
  // Preserve the full position history so Stockfish can see repetitions.
  const initial = history[0]?.before ?? fen;
  return "position fen " + initial + (history.length
    ? " moves " + history.map(m => m.from + m.to + (m.promotion ?? "")).join(" ")
    : "");
}
export function engineOptions(index: number, remainingMs?: number) {
  const level = levelAt(index);
  const time = remainingMs === undefined
    ? level.thinkMs
    : Math.min(level.thinkMs, Math.max(25, Math.floor(remainingMs / 12)));
  return {
    options: [
      "setoption name Hash value 16",
      "setoption name UCI_LimitStrength value " + (level.elo !== undefined),
      ...(level.elo !== undefined
        ? ["setoption name UCI_Elo value " + level.elo]
        : ["setoption name Skill Level value " + (level.skill ?? 20)]),
    ],
    go: "go movetime " + time + (level.maxDepth ? " depth " + level.maxDepth : ""),
  };
}
