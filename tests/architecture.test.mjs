import test from "node:test";
import assert from "node:assert/strict";
import { Chess } from "chess.js";
import { fr } from "../src/i18n/fr.ts";
import { en } from "../src/i18n/en.ts";
import { es } from "../src/i18n/es.ts";
import { it } from "../src/i18n/it.ts";
import { pt } from "../src/i18n/pt.ts";
import { de } from "../src/i18n/de.ts";
import { locales, parseLocale, translate, pluralKey, pieceLabel, outcomeParts, roomErrorMessage } from "../src/i18n/messages.ts";
import { chessOutcome, makeOutcome, decodeLegacyOutcome, decodeOutcome, isGameOutcome, legacyEnded, pgnResult, timeoutOutcome } from "../supabase/functions/_shared/game-result.mjs";
import { exportPgn, resolveOutcome } from "../src/game-details.ts";
import { storageAdapter, storageKeys } from "../src/storage.ts";
import { decodeSession, storedSession, saveSession } from "../src/session.ts";
import { tickClock, incrementClock } from "../src/domain/clock.ts";
import { snapshotPosition, restorePosition, applyLegalMove } from "../src/domain/game.ts";
import { decodeDirectMessage } from "../src/multiplayer/direct-protocol.ts";

test("catalogues have identical stable keys and interpolation placeholders",()=>{
  const catalogs={fr,en,es,it,pt,de};
  assert.deepEqual(Object.keys(catalogs).sort(),Object.keys(locales).sort());
  const args = text => [...text.matchAll(/\{(\w+)\}/g)].map(m=>m[1]).sort();
  for(const [locale,catalog] of Object.entries(catalogs)) {
    assert.deepEqual(Object.keys(catalog).sort(),Object.keys(fr).sort());
    assert.equal(parseLocale(locale),locale);
    for(const key of Object.keys(fr)) {
      assert(catalog[key].trim(),locale+":"+key);
      assert.deepEqual(args(fr[key]),args(catalog[key]),locale+":"+key);
      assert.equal(translate(locale,key,Object.fromEntries(args(fr[key]).map(p=>[p,"VAL"]))),catalog[key].replace(/\{(\w+)\}/g,"VAL"));
    }
    assert.equal(pluralKey(locale,0),"other");
    assert.equal(pluralKey(locale,1),"one");
    assert.equal(pluralKey(locale,2),"other");
  }
  assert.equal(translate("en","premove.full",{limit:10}),"Premove queue full (10).");
  assert.equal(translate("fr","game.moveCount.other",{count:0}),"0 coups");
  assert.equal(pluralKey("fr",0),"other");
  assert.equal(pluralKey("en",1),"one");
  assert.equal(pluralKey("en",2),"other");
  assert.equal(parseLocale("obsolete"),"fr");
  assert.equal(parseLocale("__proto__"),"fr");
  assert.equal(locales.en.dir,"ltr");
});
test("piece color agreement and game result translation in every new locale",()=>{
  const expected={
    fr:["Tour blanche","Dame noire","Les Blancs gagnent — abandon"],
    en:["White Rook","Black Queen","White wins — resignation"],
    es:["Torre blanca","Dama negra","Ganan las blancas — abandono"],
    it:["Torre bianca","Donna nera","Vincono i bianchi — abbandono"],
    pt:["Torre branca","Dama preta","Brancas vencem — abandono"],
    de:["Weißer Turm","Schwarze Dame","Weiß gewinnt — Aufgabe"],
  };
  for(const [locale,[rook,queen,result]] of Object.entries(expected)){
    assert.equal(pieceLabel(locale,"w","r"),rook);
    assert.equal(pieceLabel(locale,"b","q"),queen);
    assert.equal(outcomeParts(makeOutcome("resignation","w"),(key,args)=>translate(locale,key,args)).summary,result);
  }
});
test("typed results round-trip old French protocol and are independent of locale + PGN",()=>{
  for (const result of [
    makeOutcome("checkmate","w"),makeOutcome("resignation","b"),makeOutcome("timeout","w"),
    makeOutcome("stalemate"),makeOutcome("repetition"),makeOutcome("insufficientMaterial"),
    makeOutcome("timeoutInsufficientMaterial"),makeOutcome("agreement"),makeOutcome("draw"),makeOutcome("cancelled"),
  ]) {
    assert.deepEqual(decodeLegacyOutcome(legacyEnded(result)),result);
    const g=new Chess();g.move("e4");
    const translated = outcomeParts(result,(key,args)=>translate("en",key,args));
    assert(translated.title);
    assert.match(exportPgn(g,result),new RegExp('\\[Result "'+pgnResult(result).replace("*","\\*")+'"\\]'));
    assert.deepEqual(decodeOutcome(result,legacyEnded(result)),result);
  }
  const result=makeOutcome("resignation","b");
  assert.equal(outcomeParts(result,(k,a)=>translate("fr",k,a)).summary,"Les Noirs gagnent — abandon");
  assert.equal(outcomeParts(result,(k,a)=>translate("en",k,a)).summary,"Black wins — resignation");
  assert.equal(pgnResult(decodeLegacyOutcome("Les Blancs something unknown")),"*");
  assert.equal(pgnResult(decodeLegacyOutcome("Black wins — resignation")),"*");
  assert.equal(pgnResult(makeOutcome("cancelled")),"*");
  assert.equal(isGameOutcome({status:"finished",winner:"w",reason:"stalemate"}),false);
  assert.equal(isGameOutcome({status:"finished",winner:null,reason:"checkmate"}),false);
});
test("Chess.js terminal outcome and full-history restore do not require translated text",()=>{
  const game=new Chess();
  for(const [from,to] of [["f2","f3"],["e7","e5"],["g2","g4"],["d8","h4"]]) assert(applyLegalMove(game,from,to));
  const snapshot=snapshotPosition(game);
  assert.equal(restorePosition(snapshot.pgn,snapshot.fen,"w").fen(),snapshot.fen);
  assert.equal(snapshot.moves.length,4);
  assert.throws(()=>restorePosition(snapshot.pgn,new Chess().fen()));
  assert.deepEqual(chessOutcome(game),makeOutcome("checkmate","b"));
  assert.deepEqual(resolveOutcome(game,null),makeOutcome("checkmate","b"));
});
test("clock operations are immutable and bare-king timeout policy is shared",()=>{
  const clock=[10,20];
  assert.deepEqual(tickClock(clock,"w",1500),[8.5,20]);
  assert.deepEqual(tickClock(clock,"b",30000),[10,0]);
  assert.deepEqual(incrementClock(clock,"b",2),[10,22]);
  assert.deepEqual(clock,[10,20]);
  const game=new Chess("8/8/8/8/8/8/1r6/K4k2 b - - 0 1");
  assert.deepEqual(timeoutOutcome(game,"b"),makeOutcome("timeoutInsufficientMaterial"));
  assert.deepEqual(timeoutOutcome(game,"w"),makeOutcome("timeout","b"));
});
test("storage exceptions do not crash and future session formats are preserved",()=>{
  const unavailable=storageAdapter(()=>{throw Error("unavailable")});
  assert.equal(unavailable.read("x"),null);
  assert.equal(unavailable.write("x","y"),false);
  assert.equal(unavailable.remove("x"),false);
  const data=new Map();
  const fake={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
  const original=Object.getOwnPropertyDescriptor(globalThis,"localStorage");
  Object.defineProperty(globalThis,"localStorage",{configurable:true,value:fake});
  try {
    const g=new Chess();g.move("e4");
    const v1={version:1,mode:"local",pgn:g.pgn(),minutes:5,depth:3,flip:false,clock:[300,300],started:true,ended:"Les Blancs gagnent — abandon"};
    data.set(storageKeys.session,JSON.stringify(v1));
    assert.deepEqual(storedSession(),v1);
    const typed=decodeLegacyOutcome(v1.ended);
    const v2={...v1,schemaVersion:2,outcome:typed};
    assert.equal(saveSession(v2),true);
    assert.deepEqual(storedSession(),v2);
    assert.deepEqual(decodeSession(JSON.stringify(v2)),v2);
    assert.equal(decodeSession(JSON.stringify({...v2,outcome:{status:"finished",winner:"b",reason:"draw"}})),null);
    const future=JSON.stringify({...v2,schemaVersion:99});
    data.set(storageKeys.session,future);
    data.set(storageKeys.legacyPgn,g.pgn());
    assert.equal(storedSession(),null);
    assert.equal(saveSession(v2),false);
    assert.equal(data.get(storageKeys.session),future);
  } finally {
    if(original) Object.defineProperty(globalThis,"localStorage",original);
    else delete globalThis.localStorage;
  }
});
test("transport decoder rejects invalid commands but retains compatibility with old peers",()=>{
  assert.deepEqual(decodeDirectMessage({type:"hello"}),{type:"hello"});
  assert.equal(decodeDirectMessage({type:"move",from:"x2",to:"e4",base:"x"}),null);
  assert.equal(decodeDirectMessage({type:"move",from:"e2",to:"e4",promotion:"k",base:"x"}),null);
  const state={type:"state",pgn:"",fen:new Chess().fen(),clock:[300,300],minutes:5,ended:"",drawOffer:null};
  assert.deepEqual(decodeDirectMessage(state),state);
  assert.equal(decodeDirectMessage({...state,clock:[-1,5]}),null);
  assert.equal(decodeDirectMessage({...state,outcome:{winner:null,status:"finished",reason:"timeout"}}),null);
  assert.equal(roomErrorMessage("offerPending").key,"net.error.offerPending");
  assert.equal(roomErrorMessage("fake.server.secret").key,"net.error.server");
});

test("protocol version is separate from revisions; old clients and new V1 clients interoperate", async()=>{
  const { ROOM_PROTOCOL_VERSION, supportsRoomProtocol }=await import("../supabase/functions/_shared/room-protocol.mjs");
  const { createHandler }=await import("../supabase/functions/square-chess/core.mjs");
  const rooms=new Map();
  const handler=createHandler({Chess,store:{
    get:async code=>rooms.get(code)??null,
    create:async row=>{if(rooms.has(row.code))return false;rooms.set(row.code,row);return true;},
    compareAndSwap:async (row,version)=>{if(rooms.get(row.code)?.version!==version)return false;rooms.set(row.code,row);return true;},
  }});
  const code="s-"+"a".repeat(20),token="b".repeat(64);
  const send=data=>handler(new Request("https://room.invalid",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({code,token,...data})}));
  assert(supportsRoomProtocol(undefined)); assert(supportsRoomProtocol(ROOM_PROTOCOL_VERSION));
  assert.equal(supportsRoomProtocol(2),false);
  const old=await send({action:"create",minutes:5});
  assert.equal(old.status,201);
  const state=await old.json();
  assert.equal(state.protocol,1);assert.equal(state.version,0);
  assert.equal((await send({action:"sync",protocol:1})).status,200);
  const incompatible=await send({action:"sync",protocol:2});
  assert.equal(incompatible.status,409);assert.equal((await incompatible.json()).error,"protocol");
});
test("polling policy and disposal prevent stale replies from altering a replacement game",async()=>{
  const {createPoller,pollDelay,retryDelay}=await import("../src/multiplayer/polling.ts");
  assert.equal(pollDelay("active",false,true),400);
  assert.equal(pollDelay("active",false,false),900);
  assert.equal(pollDelay("waiting",false,true),1500);
  assert.equal(pollDelay("active",true,true),4000);
  assert.equal(retryDelay(5000),8000);
  let resolve,accepted=0,scheduled=0;
  const poller=createPoller({
    isCurrent:()=>true,stopped:()=>false,writing:()=>false,hidden:()=>false,hasPremoves:()=>false,
    request:()=>new Promise(r=>{resolve=r;}),accept:()=>{accepted++;},reject:()=>assert.fail("unexpected rejection"),
    schedule:()=>++scheduled,cancel:()=>{},
  });
  poller.start();poller.dispose();resolve({status:"active"});
  await new Promise(r=>setImmediate(r));
  assert.equal(accepted,0);assert.equal(scheduled,0);
});
