import { Chess } from "chess.js";
import { isGameOutcome, type GameOutcome } from "../supabase/functions/_shared/game-result.mjs";
import { storage, storageKeys, setupKey } from "./storage.ts";
export { clockRuns } from "./domain/clock.ts";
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
  // Additive migration: legacy clients retain version:1 and the French ended field.
  schemaVersion?: 2;
  gameId?: string;
  outcome?: GameOutcome | null;
};
export const cadences = [0, 1, 3, 5, 10, 15, 30];
export const increments = [0, 1, 2, 3, 5, 10];
export function validCadence(minutes: number, inc: number) {
  return cadences.includes(minutes) && increments.includes(inc) && (minutes > 0 || inc === 0);
}
type SetupPreference = {minutes:number, increment:number, depth:number};
export function setupPreference(mode: "bot"|"local"|"online"): SetupPreference {
  try {
    const s = JSON.parse(storage.read(setupKey(mode)) || "null");
    if (s && validCadence(s.minutes,s.increment) && Number.isInteger(s.depth) && s.depth >= 0 && s.depth <= 5) return s;
  } catch {}
  return {minutes:10,increment:0,depth:3};
}
export function saveSetupPreference(mode: "bot"|"local"|"online", p:SetupPreference) {
  try { if (validCadence(p.minutes,p.increment)) storage.write(setupKey(mode),JSON.stringify(p)); } catch {}
}
export function decodeSession(raw: string | null): LocalSession | null {
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as LocalSession;
    if (s.version !== 1 || (s.schemaVersion !== undefined && s.schemaVersion !== 2) ||
      (s.gameId !== undefined && (typeof s.gameId !== "string" || !/^local:[0-9a-f-]{36}$/i.test(s.gameId))) ||
      (s.outcome !== undefined && s.outcome !== null && !isGameOutcome(s.outcome)) || !["bot", "local"].includes(s.mode) ||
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
export function storedSession(): LocalSession | null {
  try {
    const raw = storage.read(storageKeys.session);
    if (raw !== null) return decodeSession(raw);
    // Import the legacy PGN from V0.1–V0.3 without inventing missing settings.
    const pgn = storage.read(storageKeys.legacyPgn);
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

// Refuse to overwrite a save from a newer schema. Keep V1 data untouched on
// read; enrich only when a legitimate save is written by the current app.
export function saveSession(session: LocalSession) {
  const previous = storage.read(storageKeys.session);
  if (previous) {
    try {
      const envelope = JSON.parse(previous);
      if (envelope?.version !== 1 || (envelope.schemaVersion !== undefined && envelope.schemaVersion !== 2)) return false;
    } catch { /* an unreadable old save does not prevent a new game */ }
  }
  return storage.write(storageKeys.session, JSON.stringify(session));
}
