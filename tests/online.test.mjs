import test from "node:test";
import assert from "node:assert/strict";
import { Chess } from "chess.js";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHandler } from "../supabase/functions/square-chess/core.mjs";
import { fileStore } from "../server/room-store.mjs";

const token = () => randomBytes(32).toString("hex");
const code = () => "s-" + randomBytes(10).toString("hex");
function fixture(file) {
  const room = code(), white = token(), black = token();
  let time = Date.now(), store = fileStore(file), h;
  function restart() { store = fileStore(file); h = createHandler({Chess,store,now:()=>time,onError: e=>{throw e;}}); }
  restart();
  async function call(action,who=white,fields={}) {
    const res = await h(new Request("http://localhost/api",{method:"POST",body:JSON.stringify({code:room,token:who,action,...fields})}));
    return {status:res.status,data:await res.json()};
  }
  async function active(minutes=3) {
    const create = await call("create",white,{minutes});
    assert.equal(create.status,201);
    const guest = await call("join",black);
    assert.equal(guest.status,200);
    return guest.data;
  }
  return {room,white,black,call,active,restart,advance:ms=>{time+=ms;}};
}

test("room seats are authenticated, create/join retries are idempotent and secrets are not disclosed", async()=>{
  const f=fixture();
  const a=await f.call("create",f.white,{minutes:5});
  assert.equal(a.data.status,"waiting"); assert.equal(a.data.color,"w");
  assert.equal(a.data.version,0);
  assert(!JSON.stringify(a.data).includes(f.white));
  assert(!("whiteHash" in a.data));
  assert.equal((await f.call("create",f.white,{minutes:3})).data.minutes,5);
  assert.equal((await f.call("create",token(),{minutes:5})).status,409);
  assert.equal((await f.call("sync",token())).status,403);
  const first=await f.call("join",f.black);
  assert.equal(first.data.status,"active");
  assert.equal(first.data.color,"b");
  assert.equal((await f.call("join",f.black)).data.version,first.data.version);
  assert.equal((await f.call("join",token())).status,409);
});

test("concurrent guests cannot both reserve the second seat",async()=>{
  const f=fixture();
  await f.call("create",f.white,{minutes:3});
  const results=await Promise.all([f.call("join",f.black),f.call("join",token())]);
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
});

test("server rejects out-of-turn, illegal, stale and fabricated state; simultaneous moves only apply once",async()=>{
  const f=fixture(); const start=await f.active();
  const v=start.version;
  assert.equal((await f.call("move",f.black,{version:v,from:"e7",to:"e5"})).data.error,"turn");
  assert.equal((await f.call("move",f.white,{version:v,from:"e2",to:"e5"})).data.error,"move");
  const [a,b]=await Promise.all([
    f.call("move",f.white,{version:v,from:"e2",to:"e4",clock:[999,0],pgn:"fake",color:"b"}),
    f.call("move",f.white,{version:v,from:"d2",to:"d4"})
  ]);
  assert.deepEqual([a.status,b.status].sort(),[200,409]);
  const state=(await f.call("sync",f.black)).data;
  assert.equal(state.version,v+1); assert.equal(state.turn,"b");
  assert.deepEqual(state.clock,[180,180]);
  assert.equal(new Chess(state.fen).turn(),"b");
  assert.equal((await f.call("move",f.black,{version:v,from:"e7",to:"e5"})).data.error,"stale");
  const result=await f.call("move",f.black,{version:v+1,from:"e7",to:"e5"});
  assert.equal(result.status,200);
  assert.equal(result.data.turn,"w");
});

test("clock waits for second player, runs without clients, switches on accepted moves and expires authoritatively", async()=>{
  const f=fixture();
  await f.call("create",f.white,{minutes:3}); f.advance(40000);
  assert.deepEqual((await f.call("sync")).data.clock,[180,180]);
  const guest=await f.call("join",f.black); f.advance(4000);
  const a=await f.call("move",f.white,{version:guest.data.version,from:"e2",to:"e4"});
  assert.deepEqual(a.data.clock,[176,180]);
  f.advance(181000);
  const b=await f.call("move",f.black,{version:a.data.version,from:"e7",to:"e5"});
  assert.equal(b.data.status,"finished");
  assert.equal(b.data.ended,"Les Blancs gagnent — temps écoulé");
  assert.deepEqual(b.data.clock,[176,0]);
  f.advance(12000);
  assert.deepEqual((await f.call("sync")).data.clock,b.data.clock);
  assert.equal((await f.call("sync",f.black)).data.fen,a.data.fen);
});

test("persistent file database restores position, seat secrets and elapsed time after restart",async()=>{
  const dir=mkdtempSync(join(tmpdir(),"square-test-")), file=join(dir,"rooms.json");
  try {
    const f=fixture(file);const begin=await f.active(); f.advance(3000);
    const played=await f.call("move",f.white,{version:begin.version,from:"e2",to:"e4"});
    const disk=readFileSync(file,"utf8");
    assert(!disk.includes(f.white));assert(!disk.includes(f.black));
    f.advance(6000); f.restart();
    const resumed=(await f.call("sync",f.black)).data;
    assert.equal(resumed.fen,played.data.fen);
    assert.equal(resumed.color,"b");
    assert.deepEqual(resumed.clock,[177,174]);
    assert.equal((await f.call("sync",token())).status,403);
  } finally { rmSync(dir,{recursive:true,force:true}); }
});

test("draw offers cannot be accepted by the proposer; a decline and an acceptance are synchronized",async()=>{
  const f=fixture(); const active=await f.active(0);
  const offer=await f.call("offer-draw",f.white,{version:active.version});
  assert.equal(offer.data.drawOffer,"w");
  assert.equal((await f.call("accept-draw",f.white,{version:offer.data.version})).status,409);
  const declined=await f.call("decline-draw",f.black,{version:offer.data.version});
  assert.equal(declined.data.drawOffer,null);
  const again=await f.call("offer-draw",f.black,{version:declined.data.version});
  const accepted=await f.call("accept-draw",f.white,{version:again.data.version});
  assert.equal(accepted.data.status,"finished");
  assert.equal(accepted.data.ended,"Partie nulle — accord mutuel");
});

test("checkmate, resignation, cancellation and a missing room have server-owned outcomes",async()=>{
  const f=fixture(); let state=await f.active();
  for(const [who,from,to] of [[f.white,"f2","f3"],[f.black,"e7","e5"],[f.white,"g2","g4"],[f.black,"d8","h4"]]) {
    const r=await f.call("move",who,{version:state.version,from,to}); assert.equal(r.status,200); state=r.data;
  }
  assert.equal(state.status,"finished");
  assert.equal(state.ended,"Les Noirs gagnent — échec et mat");
  const g=fixture(), live=await g.active();
  assert.equal((await g.call("resign",g.black,{version:live.version})).data.ended,"Les Blancs gagnent — abandon");
  const h=fixture();
  assert.equal((await h.call("sync")).status,404);
  const waiting=await h.call("create",h.white,{minutes:10});
  assert.equal((await h.call("cancel",h.white,{version:waiting.data.version})).data.ended,"Salon fermé");
  assert.equal((await h.call("join",h.black)).status,409);
});

test("bad input and oversized bodies are rejected and CORS preflight is supported",async()=>{
  const handler=createHandler({Chess,store:fileStore()});
  assert.equal((await handler(new Request("http://localhost/api",{method:"OPTIONS"}))).status,204);
  assert.equal((await handler(new Request("http://localhost/api",{method:"POST",body:"x".repeat(4100)}))).status,413);
  assert.equal((await handler(new Request("http://localhost/api",{method:"POST",body:"{"}))).status,400);
  assert.equal((await handler(new Request("http://localhost/api",{method:"POST",body:JSON.stringify({action:"create",code:code(),token:[],minutes:0})}))).status,400);
});

test("server accepts 1+2 bullet and grants increment to the mover only on legal moves",async()=>{
  const f=fixture();
  assert.equal((await f.call("create",f.white,{minutes:0,increment:2})).status,400);
  const c=await f.call("create",f.white,{minutes:1,increment:2});
  assert.equal(c.status,201);assert.equal(c.data.increment,2);
  const state=(await f.call("join",f.black)).data;
  f.advance(500);
  const invalid=await f.call("move",f.white,{version:state.version,from:"e2",to:"e5"});
  assert.equal(invalid.status,400);
  const valid=await f.call("move",f.white,{version:state.version,from:"e2",to:"e4"});
  assert.deepEqual(valid.data.clock,[61.5,60]);
  f.advance(1000);
  const reply=await f.call("move",f.black,{version:valid.data.version,from:"e7",to:"e5"});
  assert.deepEqual(reply.data.clock,[61.5,61]);
});
