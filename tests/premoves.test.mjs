import test from "node:test";
import assert from "node:assert/strict";
import { Chess } from "chess.js";
import { appendPremove, canPlan, legalPremove, plannedMove, premoveLimit, projectPremoves } from "../src/premoves.ts";

const move = (g, uci) => g.move({from:uci.slice(0,2),to:uci.slice(2,4),promotion:uci[4]});
const intoQueue = (g, color, list) => {
  let queue = [];
  for (const uci of list) {
    const p = projectPremoves(g,color,queue);
    assert.ok(p, "previous wishes are projectable");
    const wish = plannedMove(p,color,uci.slice(0,2),uci.slice(2,4),uci[4]);
    assert.ok(wish, "plannable: " + uci);
    queue = appendPremove(queue,wish,10);
    assert.ok(queue);
  }
  return queue;
};
test("ten FIFO wishes can use newly projected pieces; no real FEN, PGN or history changes until execution", () => {
  const g = new Chess(); move(g,"e2e4");
  const original = [g.fen(),g.pgn(),g.history()];
  const white = ["g1f3","f1e2","e1g1","d2d3","b1c3","c1e3","d1d2","a1d1","f3g5","g5f3"];
  const black = ["e7e5","b8c6","g8f6","f8e7","e8g8","d7d6","c8e6","a7a6","h7h6","d8d7"];
  let queue = intoQueue(g,"w",white);
  const projected = projectPremoves(g,"w",queue);
  assert.equal(projected.get("d1").type,"r");
  assert.equal(projected.get("f1").type,"r");
  assert.equal(projected.get("g1").type,"k");
  assert.equal(projected.get("f3").type,"n");
  assert.deepEqual([g.fen(),g.pgn(),g.history()], original);
  assert.equal(appendPremove(queue,queue[0],10),null);
  const expected = new Chess(); move(expected,"e2e4");
  for (let i=0;i<10;i++) {
    assert.equal(legalPremove(g,"w",queue[0]),false,"never during opponent's turn");
    move(g,black[i]); move(expected,black[i]);
    const head=queue[0];
    assert.equal(legalPremove(g,"w",head),true);
    queue=queue.slice(1);
    g.move(head); move(expected,white[i]);
    assert.equal(g.fen(),expected.fen());
    assert.equal(g.pgn(),expected.pgn());
  }
  assert.equal(queue.length,0);
  assert.equal(g.history().length,21);
});
test("limit is validated and appending is immutable, including a limit of one", () => {
  assert.equal(premoveLimit(1),1); assert.equal(premoveLimit(10),10);
  for (const invalid of [0,11,-1,1.5,NaN,"5",null]) assert.equal(premoveLimit(invalid),10);
  const g=new Chess(); const queue=intoQueue(g,"b",["e7e5"]);
  assert.equal(appendPremove(queue,queue[0],1),null);
  assert.equal(appendPremove(queue,queue[0],2).length,2);
  assert.equal(queue.length,1);
});
test("geometry rejects impossible displacement and own blockers; anticipates an opposing capture", () => {
  const g=new Chess(); const p=projectPremoves(g,"b",[]);
  assert.equal(canPlan(p,"b","a8","a5"),false);
  assert.equal(canPlan(p,"b","g8","g5"),false);
  assert.equal(canPlan(p,"b","e2","e4"),false);
  assert.equal(canPlan(p,"b","e7","d6"),true);
  const q=intoQueue(g,"b",["e7d6"]);
  move(g,"e2e4");
  assert.equal(legalPremove(g,"b",q[0]),false);
  const capture = new Chess("4k3/8/8/3p4/4P3/8/8/4K3 b - - 0 1");
  const [wish]=intoQueue(capture,"w",["e4d5"]);
  move(capture,"e8f8");
  assert.equal(legalPremove(capture,"w",wish),true);
  assert.equal(capture.move(wish).captured,"p");
});
test("possible en passant is validated only when the opponent actually double-steps", () => {
  const g=new Chess("4k3/3p4/8/4P3/8/8/8/4K3 b - - 0 1");
  const [wish] = intoQueue(g,"w",["e5d6"]);
  const other = new Chess(g.fen());
  move(g,"d7d5"); move(other,"e8f8");
  assert.equal(legalPremove(g,"w",wish),true);
  assert.equal(g.move(wish).isEnPassant(),true);
  assert.equal(legalPremove(other,"w",wish),false);
});
test("underpromotion changes the projected piece and enables its next move; exact promotion is required", () => {
  const g=new Chess("4k3/P7/8/8/8/8/7p/4K3 b - - 0 1");
  const q=intoQueue(g,"w",["a7a8n","a8b6"]);
  assert.equal(projectPremoves(g,"w",q).get("b6").type,"n");
  assert.equal(plannedMove(projectPremoves(g,"w",[]),"w","a7","a8"),null);
  move(g,"e8f8");
  assert.equal(legalPremove(g,"w",{...q[0],promotion:undefined}),false);
  assert.equal(legalPremove(g,"w",q[0]),true);
  g.move(q[0]); move(g,"f8e8");
  assert.equal(legalPremove(g,"w",q[1]),true);
  g.move(q[1]); assert.equal(g.get("b6").type,"n");
});
test("castling projection moves both pieces but does not bypass lost rights or an attacked transit square", () => {
  const g=new Chess("4k3/8/8/8/8/8/8/4K2R b K - 0 1");
  const q=intoQueue(g,"w",["e1g1","f1f2"]);
  assert.equal(projectPremoves(g,"w",q).get("g1").type,"k");
  assert.equal(projectPremoves(g,"w",q).get("f2").type,"r");
  move(g,"e8e7"); assert.equal(legalPremove(g,"w",q[0]),true);
  const lost=new Chess("4k3/8/8/8/8/8/8/4K2R w - - 0 1");
  assert.equal(legalPremove(lost,"w",q[0]),false);
  const attacked=new Chess("4kr2/8/8/8/8/8/8/4K2R w K - 0 1");
  assert.equal(legalPremove(attacked,"w",q[0]),false);
});
test("a missing piece or a new check invalidates the head, and a finished game cannot execute", () => {
  const g=new Chess("4k3/8/8/8/2b5/8/3P4/4K2R b K - 0 1");
  const q=intoQueue(g,"w",["d2d3","h1h2"]);
  move(g,"c4d3");
  assert.equal(legalPremove(g,"w",q[0]),false,"blocked pawn move");
  const originGone = new Chess("4k3/8/8/8/8/2b5/3N4/4K2R b K - 0 1");
  const take = intoQueue(originGone,"w",["d2f3","h1h2"]);
  move(originGone,"c3d2");
  assert.equal(legalPremove(originGone,"w",take[0]),false);
  const checked=new Chess("4k3/4r3/8/8/8/8/P7/4K3 w - - 0 1");
  assert.equal(legalPremove(checked,"w",{from:"a2",to:"a3",piece:"p"}),false);
  const mate=new Chess("7k/5KQ1/8/8/8/8/8/8 b - - 0 1");
  assert.equal(mate.isCheckmate(),true);
  assert.equal(legalPremove(mate,"b",{from:"h8",to:"h7",piece:"k"}),false);
});
