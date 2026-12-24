import { Chess } from "chess.js";
export type LocalMode = "bot" | "local";
export type LocalSession = {
  version: 1;
  mode: LocalMode;
  pgn: string;
  minutes: number;
  increment?: number;
  clockHistory?: [number,number][];
  depth: number;
  flip: boolean;
  clock: [number, number];
  started: boolean;
  ended: string;
};
export const cadences = [0, 1, 3, 5, 10, 15, 30];
export const increments = [0, 1, 2, 3, 5, 10];
export function validCadence(minutes: number, inc: number) {
  return cadences.includes(minutes) && increments.includes(inc) && (minutes > 0 || inc === 0);
}
type SetupPreference = {minutes:number, increment:number, depth:number};
export function setupPreference(mode: "bot"|"local"|"online"): SetupPreference {
  try {
    const s = JSON.parse(localStorage.getItem("square-setup-"+mode) || "null");
    if (s && validCadence(s.minutes,s.increment) && Number.isInteger(s.depth) && s.depth >= 0 && s.depth <= 5) return s;
  } catch {}
  return {minutes:10,increment:0,depth:3};
}
export function saveSetupPreference(mode: "bot"|"local"|"online", p:SetupPreference) {
  try { if (validCadence(p.minutes,p.increment)) localStorage.setItem("square-setup-"+mode,JSON.stringify(p)); } catch {}
}
export function decodeSession(raw: string | null): LocalSession | null {
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as LocalSession;
    if (s.version !== 1 || !["bot", "local"].includes(s.mode) ||
      !validCadence(s.minutes,s.increment ?? 0) || !Number.isInteger(s.depth) || s.depth < 0 || s.depth > 5 ||
      !Array.isArray(s.clock) || s.clock.length !== 2 ||
      !s.clock.every(t => Number.isFinite(t) && t >= 0) ||
      typeof s.pgn !== "string" || typeof s.flip !== "boolean" ||
      typeof s.started !== "boolean" || typeof s.ended !== "string") return null;
    const g = new Chess();
    if (s.pgn) g.loadPgn(s.pgn);
    const count = g.history().length;
    const limit = s.minutes*60+(s.increment ?? 0)*count;
    if (s.clock.some(t => t > limit)) return null;
    if (s.clockHistory !== undefined && (!Array.isArray(s.clockHistory) || s.clockHistory.length > count ||
      !s.clockHistory.every(c=>Array.isArray(c)&&c.length===2&&c.every(t=>Number.isFinite(t)&&t>=0&&t<=limit)))) return null;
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
