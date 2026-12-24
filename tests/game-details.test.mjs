import test from "node:test";
import assert from "node:assert/strict";
import { Chess } from "chess.js";
import { undoAllowed,outcome,exportPgn,material,capturedBy,opening,readEvaluation,evaluationLabel,evaluationPercent } from "../src/game-details.ts";
import { decodeSession,validCadence } from "../src/session.ts";

test("finished positions, resignation, time expiration and online games forbid undo",()=>{
  const game=new Chess();
  game.move("e4");
  assert.equal(undoAllowed(game,"","local"),true);
  assert.equal(undoAllowed(game,"Les Noirs gagnent — temps écoulé","bot"),false);
  assert.equal(undoAllowed(game,"Les Blancs gagnent — abandon","local"),false);
  assert.equal(undoAllowed(game,"","online"),false);
  assert.equal(undoAllowed(game,"","local",true),false);
  const mat=new Chess();for(const m of ["f3","e5","g4","Qh4#"]) mat.move(m);
  assert.equal(undoAllowed(mat,"","local"),false);
  assert.equal(outcome(mat,""),"Les Noirs gagnent — échec et mat");
  const pat=new Chess("7k/5K2/8/6Q1/8/8/8/8 w - - 0 1");pat.move("Qg6");
  assert(pat.isStalemate());assert.equal(undoAllowed(pat,"","local"),false);
  assert.equal(outcome(pat,""),"Partie nulle — pat");
});
test("PGN export includes the official result without editing the in-memory game",()=>{
  const game=new Chess();game.move("e4");const before=game.pgn();
  const pgn=exportPgn(game,"Les Noirs gagnent — abandon");
  assert.match(pgn,/\[Result "0-1"\]/);assert.match(pgn,/0-1$/);
  assert.equal(game.pgn(),before);
});
test("opening lookup follows known positions and material correctly accounts for captures and promotion",()=>{
  const g=new Chess();for(const m of ["e4","d5","exd5","Qxd5","Nc3"])g.move(m);
  assert.equal(opening(g.history({verbose:true})).name,"Défense scandinave");
  assert.equal(material(g.fen()),0);
  assert.deepEqual(capturedBy(g.history({verbose:true}),"w"),["p"]);
  assert.equal(material("7k/8/8/8/8/8/Q7/K7 w - - 0 1"),9);
  const italian=new Chess();for(const m of ["e4","e5","Nf3","Nc6","Bc4","Bc5","d3"])italian.move(m);
  assert.equal(opening(italian.history({verbose:true})).name,"Giuoco Piano");
});
test("evaluation is normalized to white, rejects bound-only output and reports mate",()=>{
  assert.deepEqual(readEvaluation("info depth 12 score cp 72 nodes 100","b"),{cp:-72});
  assert.equal(evaluationLabel({cp:123}),"+1.2");
  assert.equal(readEvaluation("info depth 10 score cp 12 lowerbound","w"),null);
  assert.equal(evaluationLabel({mate:-3}),"−M3");
  assert.equal(evaluationPercent({cp:0}),50);
  assert.equal(evaluationPercent({mate:0,winner:"b"}),0);
  assert.equal(evaluationPercent({mate:0,winner:"w"}),100);
  assert(evaluationPercent({cp:150})>50);
});
test("bullet and increment preserve a clock that legitimately exceeds the starting time",()=>{
  const game=new Chess();game.move("e4");
  const saved={version:1,mode:"local",pgn:game.pgn(),minutes:1,increment:2,depth:3,flip:false,clock:[62,60],clockHistory:[[60,60]],started:true,ended:""};
  assert.deepEqual(decodeSession(JSON.stringify(saved)),saved);
  assert.equal(decodeSession(JSON.stringify({...saved,clock:[100,60]})),null);
  assert.equal(validCadence(0,2),false);
  assert.equal(validCadence(1,2),true);
});
