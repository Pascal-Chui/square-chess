import { Chess } from "chess.js";
export type LocalMode = "bot" | "local";
export type LocalSession = {
  version: 1;
  mode: LocalMode;
  pgn: string;
  minutes: number;
  depth: number;
  flip: boolean;
  clock: [number, number];
  started: boolean;
  ended: string;
};
const cadences = [0, 3, 5, 10, 15, 30];
export function decodeSession(raw: string | null): LocalSession | null {
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as LocalSession;
    if (s.version !== 1 || !["bot", "local"].includes(s.mode) ||
      !cadences.includes(s.minutes) || !Number.isInteger(s.depth) || s.depth < 0 || s.depth > 5 ||
      !Array.isArray(s.clock) || s.clock.length !== 2 ||
      !s.clock.every(t => Number.isFinite(t) && t >= 0 && t <= s.minutes * 60) ||
      typeof s.pgn !== "string" || typeof s.flip !== "boolean" ||
      typeof s.started !== "boolean" || typeof s.ended !== "string") return null;
    const g = new Chess();
    if (s.pgn) g.loadPgn(s.pgn);
    return s;
  } catch { return null; }
}
export function clockRuns(opts: {
  mode: "bot" | "local" | "online"; screen: string; role: "host" | "guest" | null;
  started: boolean; over: boolean; minutes: number; botError: boolean;
}) {
  if (!opts.started || opts.over || !opts.minutes) return false;
  // Only the host decides online time, independent of its visible screen or
  // a temporary disconnection. Local games pause while browsing the menus.
  if (opts.mode === "online") return opts.role === "host";
  return opts.screen === "game" && !(opts.mode === "bot" && opts.botError);
}
export function storedSession(): LocalSession | null {
  try {
    const saved = decodeSession(localStorage.getItem("square-session-v1"));
    if (saved) return saved;
    // Import the legacy PGN from V0.1–V0.3 without inventing missing settings.
    const pgn = localStorage.getItem("square-chess-pgn");
    if (pgn) {
      const game = new Chess(); game.loadPgn(pgn);
      if (game.history().length) return {
        version: 1, mode: "local", pgn, minutes: 10, depth: 3,
        flip: false, clock: [600, 600], started: false, ended: "",
      };
    }
  } catch {}
  return null;
}
