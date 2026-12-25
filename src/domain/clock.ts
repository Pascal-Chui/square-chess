import type { Color } from "chess.js";
export type ClockPair = [number, number];
export function clockRuns(opts: {
  mode: "bot" | "local" | "online"; screen: string; role: "host" | "guest" | null;
  started: boolean; over: boolean; minutes: number; botError: boolean;
}) {
  if (!opts.started || opts.over || !opts.minutes) return false;
  if (opts.mode === "online") return opts.role === "host";
  return opts.screen === "game" && !(opts.mode === "bot" && opts.botError);
}
export function tickClock(clock: ClockPair, color: Color, elapsedMs: number): ClockPair {
  const next = [...clock] as ClockPair;
  const i = color === "w" ? 0 : 1;
  next[i] = Math.max(0, next[i] - Math.max(0, elapsedMs) / 1000);
  return next;
}
export function incrementClock(clock: ClockPair, color: Color, seconds: number): ClockPair {
  const next = [...clock] as ClockPair;
  next[color === "w" ? 0 : 1] += seconds;
  return next;
}
