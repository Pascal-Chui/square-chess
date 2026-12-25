import test from "node:test";
import assert from "node:assert/strict";
import {initialRoute,nextRoute,readEntry,readRoute,safeRoute,sameRoute} from "../src/navigation.ts";

test("navigation starts at home or an unresolved room invitation",()=>{
  assert.deepEqual(initialRoute(false,false),{screen:"home",setupMode:"bot",returnTo:"home"});
  assert.deepEqual(initialRoute(true,false),{screen:"setup",setupMode:"online",returnTo:"home"});
  assert.equal(initialRoute(true,true).screen,"home");
});
test("settings return to the exact originating screen and keep selected setup mode",()=>{
  const home=initialRoute(false,false);
  const setup=nextRoute(home,"setup","local");
  const settings=nextRoute(setup,"appearance");
  assert.equal(settings.returnTo,"setup");assert.equal(settings.setupMode,"local");
  assert.deepEqual(nextRoute(settings,"appearance"),settings);
  const game=nextRoute(setup,"game");
  assert.equal(nextRoute(game,"appearance").returnTo,"game");
  assert.equal(sameRoute(setup,game),false);
});
test("invalid or stale history entries cannot create a game or interrupt an active room",()=>{
  const game=nextRoute(initialRoute(false,false),"game");
  assert.equal(readRoute({screen:"bad",setupMode:"local",returnTo:"home"}),null);
  assert.equal(readEntry({squareChessNavigation:{route:game,previous:{}}}).previous,null);
  assert.equal(safeRoute(game,false,false).screen,"home");
  assert.equal(safeRoute(nextRoute(game,"setup","online"),true,true).screen,"game");
  assert.equal(safeRoute(nextRoute(game,"appearance"),true,true).screen,"appearance");
  assert.deepEqual(readEntry({squareChessNavigation:{route:game,previous:initialRoute(false,false)}}).route,game);
  assert.equal(readEntry(null),null);
});
