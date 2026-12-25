import type { Color, PieceSymbol } from "chess.js";
import type { CSSProperties } from "react";
import { useI18n } from "./i18n/I18nProvider";
import { pieceLabel } from "./i18n/messages";
const glyph: Record<PieceSymbol, string> = {
  k: "♚",
  q: "♛",
  b: "♝",
  n: "♞",
  r: "♜",
  p: "♟",
};
export function Piece({ color, type }: { color: Color; type: PieceSymbol }) {
  const {locale} = useI18n();
  return (
    <span
      className={"piece " + color}
      role="img"
      aria-label={pieceLabel(locale,color,type)}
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
