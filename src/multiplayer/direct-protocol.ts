import type { Color, PieceSymbol, Square } from "chess.js";
import type { ClockPair } from "../domain/clock.ts";
import { isGameOutcome, type GameOutcome } from "../../supabase/functions/_shared/game-result.mjs";
import { validCadence } from "../session.ts";
// Legacy PeerJS wire contract. Optional fields are additive so older peers
// still recognize the same messages. The host must still validate moves in Chess.js.
export type Wire =
  | { type: "hello" }
  | { type: "state"; pgn:string; fen:string; clock:ClockPair; minutes:number; increment?:number; ended:string; outcome?:GameOutcome|null; drawOffer?:Color|null }
  | { type: "move"; from:Square; to:Square; promotion?:PieceSymbol; base:string }
  | { type: "move-rejected"; base:string }
  | { type: "resign" }
  | { type: "offer-draw" | "accept-draw" | "decline-draw" };
const isSquare = (s: unknown): s is Square => typeof s === "string" && /^[a-h][1-8]$/.test(s);
export function decodeDirectMessage(raw: unknown): Wire | null {
  if (!raw || typeof raw !== "object" || !("type" in raw)) return null;
  const d = raw as Record<string,unknown>;
  switch (d.type) {
    case "hello": case "resign": case "offer-draw": case "accept-draw": case "decline-draw":
      return {type:d.type};
    case "move":
      return isSquare(d.from) && isSquare(d.to) && typeof d.base === "string" &&
        (d.promotion === undefined || ["q","r","b","n"].includes(d.promotion as string)) ? d as Wire : null;
    case "move-rejected": return typeof d.base === "string" ? d as Wire : null;
    case "state":
      return typeof d.pgn === "string" && typeof d.fen === "string" && typeof d.ended === "string" &&
        typeof d.minutes === "number" && validCadence(d.minutes,(d.increment ?? 0) as number) &&
        Array.isArray(d.clock) && d.clock.length === 2 && d.clock.every(n=>typeof n==="number" && Number.isFinite(n) && n>=0) &&
        (d.outcome === undefined || d.outcome === null || isGameOutcome(d.outcome)) &&
        (d.drawOffer === undefined || [null,"w","b"].includes(d.drawOffer as Color|null)) ? d as Wire : null;
    default: return null;
  }
}
