import type { Color, PieceSymbol, Square } from "chess.js";
import { validCadence } from "./session";
export type RoomAction = "create" | "join" | "sync" | "move" | "resign" | "offer-draw" | "accept-draw" | "decline-draw" | "cancel";
export type RoomSession = {
  code: string; token: string; color: Color; minutes: number; increment?: number;
  endpoint: string; pending: "create" | "join" | null;
};
export type RoomState = {
  protocol: 1; code: string; version: number; color: Color;
  status: "waiting" | "active" | "finished"; minutes: number; increment?: number;
  pgn: string; fen: string; turn: Color; clock: [number, number];
  ended: string; drawOffer: Color | null; serverTime: number;
};
export type RoomMove = { from: Square; to: Square; promotion?: PieceSymbol };
const ROOM_KEY = "square-online-room-v1";
export const serverCode = (code: string) => /^s-[a-f0-9]{20}$/.test(code);
const secret = (n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n)), n => n.toString(16).padStart(2,"0")).join("");
export function endpointUrl(raw: unknown) {
  if (typeof raw !== "string" || !raw) return "";
  try {
    const u = new URL(raw,location.href);
    // Never send private room credentials to insecure remote origins or URL userinfo.
    if (u.username || u.password || u.search || u.hash ||
        !(u.protocol === "https:" || (u.protocol === "http:" && ["localhost","127.0.0.1","[::1]"].includes(u.hostname)))) return "";
    return u.href;
  } catch { return ""; }
}
export async function configuredEndpoint() {
  const env = endpointUrl(import.meta.env.VITE_MULTIPLAYER_URL);
  if (env) return env;
  try {
    const response = await fetch(import.meta.env.BASE_URL + "multiplayer-config.json", {
      cache:"no-store",signal:AbortSignal.timeout(5000),
    });
    if (!response.ok) return "";
    return endpointUrl((await response.json()).url);
  } catch { return ""; }
}
export function readRoom(): RoomSession | null {
  try {
    const r = JSON.parse(localStorage.getItem(ROOM_KEY) || "null");
    if (!r || !serverCode(r.code) || typeof r.token !== "string" || !/^[a-f0-9]{64}$/.test(r.token) ||
        !["w","b"].includes(r.color) || !validCadence(r.minutes,r.increment ?? 0) ||
        !["create","join",null].includes(r.pending) || !r.endpoint || endpointUrl(r.endpoint) !== r.endpoint) return null;
    return r;
  } catch { return null; }
}
export function writeRoom(room: RoomSession) {
  try { localStorage.setItem(ROOM_KEY,JSON.stringify(room)); return true; } catch { return false; }
}
export function clearRoom() { try { localStorage.removeItem(ROOM_KEY); } catch {} }
export function newRoom(endpoint: string, host: boolean, minutes: number, code: string, increment = 0): RoomSession {
  return { code:host ? "s-" + secret(10) : code, token:secret(32), color:host ? "w":"b",
    endpoint, minutes, increment, pending:host ? "create" : "join" };
}
export class RoomError extends Error {
  constructor(message: string, public code: string, public status: number) { super(message); }
}
function isState(d: any, session: RoomSession): d is RoomState {
  return d?.protocol === 1 && d.code === session.code && d.color === session.color &&
    Number.isSafeInteger(d.version) && d.version >= 0 && ["waiting","active","finished"].includes(d.status) &&
    validCadence(d.minutes,d.increment ?? 0) && typeof d.pgn === "string" && typeof d.fen === "string" &&
    ["w","b"].includes(d.turn) && Array.isArray(d.clock) && d.clock.length === 2 &&
    d.clock.every((n: unknown) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= d.minutes * 60 + (d.increment ?? 0) * (d.pgn.length + 1)) &&
    typeof d.ended === "string" && [null,"w","b"].includes(d.drawOffer) && Number.isFinite(d.serverTime);
}
export async function roomRequest(session: RoomSession, action: RoomAction, args: Record<string,unknown> = {}): Promise<RoomState> {
  const response = await fetch(session.endpoint,{method:"POST", cache:"no-store",
    headers:{"Content-Type":"application/json"}, body:JSON.stringify({
      ...args, action, code:session.code, token:session.token,
    }), signal:AbortSignal.timeout(8000)});
  let d: any;
  try { d = await response.json(); } catch { throw new RoomError("Réponse du serveur invalide.","server",response.status); }
  if (!response.ok) throw new RoomError(typeof d?.message === "string" ? d.message : "Connexion impossible.", d?.error || "server",response.status);
  if (!isState(d,session)) throw new RoomError("État du salon invalide.","server",503);
  return d;
}
