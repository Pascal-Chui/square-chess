import type { Color, PieceSymbol } from "chess.js";
import type { CSSProperties } from "react";
export const names: Record<PieceSymbol, string> = {
  k: "Roi",
  q: "Dame",
  b: "Fou",
  n: "Cavalier",
  r: "Tour",
  p: "Pion",
};
const glyph: Record<PieceSymbol, string> = {
  k: "♚",
  q: "♛",
  b: "♝",
  n: "♞",
  r: "♜",
  p: "♟",
};
export function Piece({ color, type }: { color: Color; type: PieceSymbol }) {
  return (
    <span
      className={"piece " + color}
      role="img"
      aria-label={names[type] + " " + (color === "w" ? "blanc" : "noir")}
      style={
        {
          "--symbol": `"${glyph[type]}"`,
          "--sprite-x": `var(--sprite-${color}-${type}-x)`,
          "--sprite-y": `var(--sprite-${color}-${type}-y)`,
        } as CSSProperties
      }
    />
  );
}
