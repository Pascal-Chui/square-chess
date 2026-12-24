import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { Chess } from "chess.js";
import { levels, engineOptions, parseBestMove, positionCommand } from "../src/stockfish.ts";

const engine = fileURLToPath(new URL("../node_modules/stockfish/bin/stockfish-19-lite-single.js", import.meta.url));
function search(fen) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [engine], { stdio: ["pipe", "pipe", "pipe"] });
    const lines = createInterface({ input: child.stdout });
    const send = (s) => child.stdin.write(s + "\n");
    let identity = "", done = false;
    const finish = (error, result) => {
      if (done) return;
      done = true;
      clearTimeout(timeout);
      lines.close();
      child.kill();
      if (error) reject(error); else resolve(result);
    };
    const timeout = setTimeout(() => finish(Error("Stockfish timed out")), 16000);
    child.on("error", e => finish(e));
    child.on("exit", () => finish(Error("Stockfish exited without bestmove")));
    lines.on("line", line => {
      if (line.startsWith("id name ")) identity = line;
      if (line === "uciok") {
        send("setoption name Skill Level value 20");
        send("isready");
      } else if (line === "readyok") {
        send("position fen " + fen);
        send("go depth 8");
      } else if (line.startsWith("bestmove ")) {
        finish(null, { identity, move: parseBestMove(line) });
      }
    });
    send("uci");
  });
}
test("UCI levels, max strength and time cap", () => {
  assert.equal(levels.length, 6);
  assert.match(engineOptions(3).options.join("\n"), /UCI_Elo value 1900/);
  assert.match(engineOptions(5).options.join("\n"), /Skill Level value 20/);
  assert.match(engineOptions(5).options.join("\n"), /UCI_LimitStrength value false/);
  assert.equal(engineOptions(5, 1200).go, "go movetime 100");
  assert.deepEqual(parseBestMove("bestmove a7a8q ponder h7h6"), { from: "a7", to: "a8", promotion: "q" });
  const g = new Chess(); g.move("e4"); g.move("e5");
  assert.equal(positionCommand(g.fen(), g.history({verbose:true})), "position fen " + g.history({verbose:true})[0].before + " moves e2e4 e7e5");
});
test("real Stockfish 19 WASM finds forced back-rank mate for both colours", async () => {
  for (const fen of [
    "6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1",
    "4r1k1/5ppp/8/8/8/8/5PPP/6K1 b - - 0 1",
  ]) {
    const result = await search(fen);
    assert.match(result.identity, /Stockfish 19 Lite WASM/);
    const g = new Chess(fen);
    assert.ok(result.move);
    g.move(result.move);
    assert.equal(g.isCheckmate(), true);
  }
});
