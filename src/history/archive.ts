import { Chess, type Color } from "chess.js";
import { exportPgn, resolveOutcome } from "../game-details.ts";
import type { GameOutcome } from "../../supabase/functions/_shared/game-result.mjs";
import type { Mode } from "../Menu";
import { validCadence } from "../session.ts";

export const ARCHIVE_PAGE_SIZE = 12;
export type ArchiveFilter = "all" | Mode;
export type ArchiveSummary = {
  schema: 1; id: string; mode: Mode; archivedAt: number; moveCount: number;
  outcome: GameOutcome | null; minutes: number; increment: number;
  depth: number | null; color: Color | null;
};
export type ArchivedGame = ArchiveSummary & { pgn: string };
export type ArchiveCursor = { archivedAt:number; id:string };
export type ArchivePage = { items:ArchiveSummary[]; next:ArchiveCursor|null };

export function localGameId() { return "local:"+crypto.randomUUID(); }
// Only the random room identifier and seat are retained, never a token or endpoint.
export function onlineGameId(code:string, color:Color) { return "online:"+code+":"+color; }
export function captureArchivedGame(game:Chess, options:{
  id:string; mode:Mode; minutes:number; increment:number; depth:number; color:Color|null;
  ended:GameOutcome|null; includeUnfinished:boolean; now?:number;
}):ArchivedGame|null {
  const outcome=resolveOutcome(game,options.ended);
  const moveCount=game.history().length;
  if (outcome?.status==="cancelled" && !moveCount) return null;
  if (!outcome && (!options.includeUnfinished || !moveCount)) return null;
  if (!validCadence(options.minutes,options.increment)) throw new Error("Invalid time control");
  return {
    schema:1,id:options.id,mode:options.mode,archivedAt:options.now??Date.now(),moveCount,
    outcome,minutes:options.minutes,increment:options.increment,
    depth:options.mode==="bot"?options.depth:null,color:options.mode==="local"?null:options.color,
    pgn:exportPgn(game,outcome),
  };
}
export function summaryOf({pgn:_, ...summary}:ArchivedGame):ArchiveSummary { return summary; }
export function restoreArchive(record:ArchivedGame) {
  const game=new Chess(); game.loadPgn(record.pgn);
  if(game.history().length!==record.moveCount) throw new Error("Archive move count mismatch");
  return game;
}
export function cursorOf(summary:ArchiveSummary):ArchiveCursor {
  return {archivedAt:summary.archivedAt,id:summary.id};
}
// A terminal record cannot be downgraded by a stale or interrupted snapshot.
// Repeated saves of the same completed game retain the original archive date.
export function shouldReplace(previous:ArchiveSummary|undefined, incoming:ArchiveSummary) {
  if(!previous) return true;
  if(previous.outcome?.status==="finished") return false;
  if(incoming.outcome?.status==="finished") return true;
  return incoming.archivedAt>=previous.archivedAt && incoming.moveCount>=previous.moveCount;
}
