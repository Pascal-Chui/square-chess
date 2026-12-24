import { centeredSprite, spriteBounds, spriteTypes } from "./spriteGeometry";
export const boards = [
  {
    id: "royal",
    name: "Royal",
    light: "#e9dfca",
    dark: "#263e58",
    frame: "#a68a52",
  },
  {
    id: "forest",
    name: "Forêt",
    light: "#e7e7d3",
    dark: "#54735f",
    frame: "#75947a",
  },
  {
    id: "walnut",
    name: "Noyer",
    light: "#e8ccb0",
    dark: "#926b4e",
    frame: "#b68c5e",
  },
  {
    id: "slate",
    name: "Ardoise",
    light: "#dce2e8",
    dark: "#657587",
    frame: "#8ea3ba",
  },
] as const;
export const sets = [
  { id: "royal", name: "Ivoire & Or", asset: "chess-pieces.png" },
  { id: "atelier", name: "Atelier", asset: "chess-pieces-atelier.png" },
] as const;
export type BoardTheme = (typeof boards)[number]["id"];
export type PieceSet = (typeof sets)[number]["id"];
export const getBoard = (id: BoardTheme) =>
  boards.find((p) => p.id === id) ?? boards[0];
export const getSet = (id: PieceSet) =>
  sets.find((p) => p.id === id) ?? sets[0];
export function spriteStyle(id: PieceSet) {
  const style: Record<string, string> = {
    "--pieces-image": `url("${new URL(import.meta.env.BASE_URL + "assets/" + getSet(id).asset, document.baseURI).href}")`,
  };
  spriteBounds[id].forEach((bounds, index) => {
    const key = `--sprite-${index < 6 ? "w" : "b"}-${spriteTypes[index % 6]}`;
    const { x, y } = centeredSprite(bounds);
    style[key + "-x"] = `${x}%`;
    style[key + "-y"] = `${y}%`;
  });
  return style;
}
export function savedPreference<T extends string>(
  key: string,
  choices: readonly { id: T }[],
  fallback: T,
): T {
  try {
    const v = localStorage.getItem(key);
    if (choices.some((item) => item.id === v)) return v as T;
  } catch {}
  return fallback;
}
