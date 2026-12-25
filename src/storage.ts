// Browser persistence boundary. The storage keys are immutable compatibility
// contracts: do not rename them without a migration.
export const storageKeys = {
  session: "square-session-v1",
  legacyPgn: "square-chess-pgn",
  room: "square-online-room-v1",
  locale: "square-locale",
  board: "square-board-theme",
  pieces: "square-piece-set",
  hints: "square-hints",
  animate: "square-animate",
  coordinates: "square-coordinates",
  last: "square-last",
  draw: "square-draw",
  autoQueen: "square-auto-queen",
  premoves: "square-premoves",
  premoveLimit: "square-premove-limit",
} as const;
export const setupKey = (mode: "bot" | "local" | "online") => "square-setup-" + mode;
export type KeyValueStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;
export function storageAdapter(resolve: () => KeyValueStore) {
  return {
    read(key: string): string | null {
      try { return resolve().getItem(key); } catch { return null; }
    },
    write(key: string, value: string): boolean {
      try { resolve().setItem(key, value); return true; } catch { return false; }
    },
    remove(key: string): boolean {
      try { resolve().removeItem(key); return true; } catch { return false; }
    },
  };
}
export const storage = storageAdapter(() => globalThis.localStorage);
