import test from "node:test";
import assert from "node:assert/strict";
import { Chess } from "chess.js";
import { point, arrowGeometry, toggleMark } from "../src/annotations.ts";
import { clockRuns, decodeSession } from "../src/session.ts";

test("annotation geometry follows the actual square when the board is flipped", () => {
  assert.deepEqual(point("a1", false), {x:.5,y:7.5});
  assert.deepEqual(point("a1", true), {x:7.5,y:.5});
  const a = arrowGeometry("e2","e4", false), b = arrowGeometry("e2","e4", true);
  assert.equal(a.width, 25);
  assert.equal(a.rotation, -90);
  assert.equal(b.rotation, 90);
  assert.equal(a.x + b.x, 100);
  assert.equal(a.y + b.y, 100);
});
test("same annotation toggles off; a different colour replaces it", () => {
  const gold = {from:"a1",to:"a4",color:"gold"};
  const red = {...gold,color:"red"};
  assert.deepEqual(toggleMark([],gold),[gold]);
  assert.deepEqual(toggleMark([gold],red),[red]);
  assert.deepEqual(toggleMark([red],red),[]);
});
test("online host clock continues across menus; local sessions pause", () => {
  const active = {mode:"online", screen:"home", role:"host", started:true, over:false, minutes:5, botError:false};
  assert.equal(clockRuns(active),true);
  assert.equal(clockRuns({...active,screen:"appearance"}),true);
  assert.equal(clockRuns({...active,role:"guest"}),false);
  assert.equal(clockRuns({...active,over:true}),false);
  assert.equal(clockRuns({...active,mode:"bot",role:null}),false);
  assert.equal(clockRuns({...active,mode:"local",role:null}),false);
  assert.equal(clockRuns({...active,mode:"bot",screen:"game",role:null}),true);
  assert.equal(clockRuns({...active,mode:"bot",screen:"game",role:null,botError:true}),false);
});
test("complete saved bot session preserves mode, level, clock, PGN; invalid data rejected", () => {
  const g = new Chess(); g.move("e4"); g.move("e5");
  const saved = {version:1,mode:"bot",pgn:g.pgn(),minutes:5,depth:4,flip:true,clock:[298,296],started:true,ended:""};
  assert.deepEqual(decodeSession(JSON.stringify(saved)),saved);
  assert.equal(decodeSession(JSON.stringify({...saved,mode:"online"})),null);
  assert.equal(decodeSession(JSON.stringify({...saved,clock:[-1,299]})),null);
  assert.equal(decodeSession(JSON.stringify({...saved,depth:99})),null);
});
