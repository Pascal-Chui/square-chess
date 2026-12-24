import test from "node:test";
import assert from "node:assert/strict";
import { Chess } from "chess.js";
test("initial position and illegal move", () => {
  const g = new Chess();
  assert.equal(g.moves().length, 20);
  assert.throws(() => g.move({ from: "e2", to: "e5" }));
  assert.equal(g.history().length, 0);
});
test("castling and en passant", () => {
  const g = new Chess("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1");
  g.move("O-O");
  assert.equal(g.get("f1").type, "r");
  assert.equal(g.get("g1").type, "k");
  const e = new Chess();
  ["e4", "a6", "e5", "d5", "exd6"].forEach((x) => e.move(x));
  assert.equal(e.get("d5"), undefined);
  assert.equal(e.get("d6").type, "p");
});
test("checkmate, promotion and PGN synchronization", () => {
  const g = new Chess();
  ["f3", "e5", "g4", "Qh4#"].forEach((x) => g.move(x));
  assert.equal(g.isCheckmate(), true);
  const receiver = new Chess();
  receiver.loadPgn(g.pgn());
  assert.equal(receiver.fen(), g.fen());
  const p = new Chess("4k3/P7/8/8/8/8/8/4K3 w - - 0 1");
  p.move({ from: "a7", to: "a8", promotion: "n" });
  assert.equal(p.get("a8").type, "n");
  assert.equal(p.isInsufficientMaterial(), true);
});
test("undo and threefold repetition", () => {
  const g = new Chess();
  for (let i = 0; i < 2; i++)
    ["Nf3", "Nf6", "Ng1", "Ng8"].forEach((x) => g.move(x));
  assert.equal(g.isThreefoldRepetition(), true);
  g.undo();
  assert.equal(g.isThreefoldRepetition(), false);
});
