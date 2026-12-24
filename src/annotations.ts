import type { Square } from "chess.js";
export const inkColors = {
  gold: "#eab94e", blue: "#459be3", red: "#ed6565",
} as const;
export type InkColor = keyof typeof inkColors;
export type Mark = { from: Square; to: Square; color: InkColor };
export function toggleMark(marks: readonly Mark[], mark: Mark): Mark[] {
  const same = (m: Mark) => m.from === mark.from && m.to === mark.to;
  const old = marks.find(same);
  if (old?.color === mark.color) return marks.filter(m => !same(m));
  return [...marks.filter(m => !same(m)), mark];
}
export function point(square: Square, flip: boolean) {
  const file = "abcdefgh".indexOf(square[0]);
  const rank = Number(square[1]);
  return { x: (flip ? 7 - file : file) + 0.5, y: (flip ? rank - 1 : 8 - rank) + 0.5 };
}
export function arrowGeometry(from: Square, to: Square, flip: boolean) {
  const a = point(from, flip), b = point(to, flip);
  const dx = b.x - a.x, dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  return {
    x: a.x / 8 * 100, y: a.y / 8 * 100,
    width: len / 8 * 100,
    rotation: Math.atan2(dy, dx) * 180 / Math.PI,
    head: Math.min(45, (0.46 / (len || 1)) * 100),
  };
}
