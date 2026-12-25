// Canonical game result shared by the browser, Node and Supabase.
// The legacy French representation is a compatibility codec only, never an
// input to new business decisions or to the translated interface.
export const RESULT_SCHEMA_VERSION = 1;
/** @typedef {"w" | "b"} Color */
/** @typedef {"checkmate" | "stalemate" | "repetition" | "insufficientMaterial" | "draw" | "resignation" | "timeout" | "timeoutInsufficientMaterial" | "agreement" | "cancelled" | "unknown"} Reason */
/** @typedef {{status: "finished" | "cancelled", winner: Color | null, reason: Reason}} GameOutcome */
/** @typedef {import("chess.js").Chess} Chess */
const winReasons = new Set(["checkmate", "resignation", "timeout"]);
const drawReasons = new Set(["stalemate", "repetition", "insufficientMaterial", "draw", "timeoutInsufficientMaterial", "agreement"]);
/** @param {unknown} outcome @returns {outcome is GameOutcome} */
export function isGameOutcome(outcome) {
  if (!outcome || typeof outcome !== "object") return false;
  const o = /** @type {GameOutcome} */ (outcome);
  if (o.status === "cancelled") return o.reason === "cancelled" && o.winner === null;
  return o.status === "finished" && (
    winReasons.has(o.reason) && (o.winner === "w" || o.winner === "b") ||
    (drawReasons.has(o.reason) || o.reason === "unknown") && o.winner === null
  );
}
/** @param {Reason} reason @param {Color | null} [winner] @returns {GameOutcome} */
export function makeOutcome(reason, winner = null) {
  const outcome = { status: reason === "cancelled" ? /** @type {const} */ ("cancelled") : /** @type {const} */ ("finished"), winner, reason };
  if (!isGameOutcome(outcome)) throw new Error("Invalid game outcome");
  return outcome;
}
/** @param {Chess} game @returns {GameOutcome | null} */
export function chessOutcome(game) {
  if (game.isCheckmate()) return makeOutcome("checkmate", game.turn() === "w" ? "b" : "w");
  if (game.isStalemate()) return makeOutcome("stalemate");
  if (game.isThreefoldRepetition()) return makeOutcome("repetition");
  if (game.isInsufficientMaterial()) return makeOutcome("insufficientMaterial");
  if (game.isDraw()) return makeOutcome("draw");
  return null;
}
/** @param {Chess} game @param {Color} flagged */
export function timeoutOutcome(game, flagged) {
  // Same casual-game policy in all modes. A bare king cannot win on time.
  // This deliberately does not claim full FIDE mating-possibility coverage.
  const other = flagged === "w" ? "b" : "w";
  return game.board().flat().some(p => p && p.color === other && p.type !== "k")
    ? makeOutcome("timeout", other) : makeOutcome("timeoutInsufficientMaterial");
}
/** @param {GameOutcome | null} result */
export function legacyEnded(result) {
  if (!result) return "";
  const winner = result.winner === "w" ? "Les Blancs" : "Les Noirs";
  switch (result.reason) {
    case "checkmate": return winner + " gagnent — échec et mat";
    case "resignation": return winner + " gagnent — abandon";
    case "timeout": return winner + " gagnent — temps écoulé";
    case "stalemate": return "Partie nulle — pat";
    case "repetition": return "Partie nulle — répétition";
    case "insufficientMaterial": return "Partie nulle — matériel insuffisant";
    case "timeoutInsufficientMaterial": return "Partie nulle — temps écoulé, matériel insuffisant";
    case "agreement": return "Partie nulle — accord mutuel";
    case "draw": return "Partie nulle";
    case "cancelled": return "Salon fermé";
    case "unknown": return "Partie terminée";
  }
}
const legacy = new Map();
for (const reason of ["checkmate","resignation","timeout"]) {
  for (const winner of ["w","b"]) {
    const result = makeOutcome(reason, winner);
    legacy.set(legacyEnded(result), result);
  }
}
for (const reason of ["stalemate","repetition","insufficientMaterial","timeoutInsufficientMaterial","agreement","draw","cancelled","unknown"]) {
  const result = makeOutcome(reason);
  legacy.set(legacyEnded(result), result);
}
/** @param {unknown} value @returns {GameOutcome | null} */
export function decodeLegacyOutcome(value) {
  if (typeof value !== "string" || value === "") return null;
  // Unknown legacy messages preserve termination, never invent a winner or draw.
  const result = legacy.get(value);
  return result ? {...result} : makeOutcome("unknown");
}
/** @param {unknown} value @param {unknown} legacyValue @returns {GameOutcome | null} */
export function decodeOutcome(value, legacyValue) {
  return isGameOutcome(value) ? {...value} : decodeLegacyOutcome(legacyValue);
}
/** @param {GameOutcome | null} result */
export function pgnResult(result) {
  if (!result || result.status !== "finished" || result.reason === "unknown") return "*";
  return result.winner === "w" ? "1-0" : result.winner === "b" ? "0-1" : "1/2-1/2";
}
