import { test } from "node:test";
import assert from "node:assert/strict";
import { Chess } from "chess.js";
import { captureArchivedGame, localGameId, onlineGameId, restoreArchive, shouldReplace, summaryOf, cursorOf } from "../src/history/archive.ts";
import { decodeSession } from "../src/session.ts";
import { makeOutcome } from "../supabase/functions/_shared/game-result.mjs";

const settings = (overrides={})=>({id:localGameId(),mode:"local",minutes:3,increment:2,depth:3,color:null,ended:null,includeUnfinished:false,now:100,...overrides});
test("archive ignores empty abandoned sessions and snapshots played interruptions without a fake result",()=>{
  const game=new Chess(), opts=settings();
  assert.equal(captureArchivedGame(game,{...opts,includeUnfinished:true}),null);
  assert.equal(captureArchivedGame(game,{...opts,ended:makeOutcome("cancelled"),includeUnfinished:true}),null);
  game.move("e4");
  assert.equal(captureArchivedGame(game,opts),null);
  const record=captureArchivedGame(game,{...opts,includeUnfinished:true});
  assert.equal(record.outcome,null);
  assert.match(record.pgn,/\[Result "\*"\]/);
  assert.equal(record.moveCount,1);
  assert.equal(restoreArchive(record).fen(),game.fen());
  assert(!Object.hasOwn(summaryOf(record),"pgn"));
  assert.deepEqual(cursorOf(record),{archivedAt:100,id:opts.id});
});
test("finished snapshot retains canonical outcome, moves, seat and cadence across locales",()=>{
  const game=new Chess();
  for(const move of ["f3","e5","g4","Qh4#"])game.move(move);
  const record=captureArchivedGame(game,settings({mode:"bot",color:"w"}));
  assert.deepEqual(record.outcome,makeOutcome("checkmate","b"));
  assert.match(record.pgn,/\[Result "0-1"\]/);
  assert.equal(record.depth,3);
  assert.equal(record.color,"w");
  assert.equal(record.increment,2);
  assert.equal(restoreArchive(record).fen(),game.fen());
  assert.throws(()=>restoreArchive({...record,moveCount:3}));
});
test("stable IDs and conditional upserts prevent duplicates and stale result downgrades",()=>{
  const game=new Chess();game.move("d4");
  const opts=settings({mode:"online",id:onlineGameId("s-1234567890","b"),color:"b",includeUnfinished:true});
  const partial=captureArchivedGame(game,opts);
  const final=captureArchivedGame(game,{...opts,ended:makeOutcome("resignation","w"),now:200});
  assert.equal(final.id,partial.id);
  assert.notEqual(final.id,onlineGameId("s-1234567890","w"));
  assert.equal(final.depth,null);
  assert.equal(shouldReplace(undefined,partial),true);
  assert.equal(shouldReplace(partial,final),true);
  assert.equal(shouldReplace(final,partial),false);
  assert.equal(shouldReplace(final,{...final,archivedAt:300}),false);
  assert.equal(shouldReplace(partial,{...partial,archivedAt:99}),false);
});
test("legacy local session remains readable and migrated game ID survives decoding",()=>{
  const base={version:1,mode:"local",pgn:"",minutes:3,increment:0,depth:3,flip:false,clock:[180,180],started:false,ended:""};
  assert.deepEqual(decodeSession(JSON.stringify(base)),base);
  const id=localGameId();
  assert.notEqual(id,localGameId());
  const migrated={...base,gameId:id};
  assert.deepEqual(decodeSession(JSON.stringify(migrated)),migrated);
  assert.equal(decodeSession(JSON.stringify({...base,gameId:"invalid"})),null);
});
