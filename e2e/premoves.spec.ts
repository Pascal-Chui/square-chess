import {test,expect,type Page,type BrowserContext} from "@playwright/test";
import {Chess} from "chess.js";
import {readFileSync} from "node:fs";
const sq=(p:Page,s:string)=>p.locator('[data-square="'+s+'"]');
const history=(p:Page)=>p.locator(".panel-heading").filter({hasText:"Historique"});
const count=(p:Page)=>p.locator(".premove-count");
async function play(p:Page,uci:string,touch=false) {
  for(const s of [uci.slice(0,2),uci.slice(2,4)]) {
    if(touch) await sq(p,s).tap(); else await sq(p,s).click();
  }
}
async function drag(p:Page,uci:string,context?:BrowserContext) {
  const a=(await sq(p,uci.slice(0,2)).boundingBox())!,b=(await sq(p,uci.slice(2,4)).boundingBox())!;
  const x=a.x+a.width/2,y=a.y+a.height/2, tx=b.x+b.width/2,ty=b.y+b.height/2;
  if(context) {
    const cdp=await context.newCDPSession(p);
    await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x,y}]});
    for(let i=1;i<=6;i++) await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:x+(tx-x)*i/6,y:y+(ty-y)*i/6}]});
    await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
    await cdp.detach();
  } else {
    await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(tx,ty,{steps:8});await p.mouse.up();
  }
}
async function room(a:Page,b:Page,touch=false) {
  await a.goto("./");
  await a.getByRole("button",{name:/Multijoueur/}).click();
  await a.getByRole("button",{name:/Libre/}).click();
  await a.getByRole("button",{name:"Créer un salon privé"}).click();
  const code=a.locator(".room-code");
  await expect(code).toBeVisible();
  await b.goto("./?room="+(await code.innerText()).trim());
  const join=b.getByRole("button",{name:"Rejoindre",exact:true});
  if(touch)await join.tap();else await join.click();
  await expect(b.getByText("Partie synchronisée",{exact:true})).toBeVisible();
  await expect(a.getByText("Partie synchronisée",{exact:true})).toBeVisible();
}
async function settings(page:Page,max:number,enabled=true) {
  await page.getByRole("button",{name:"Réglages",exact:true}).click();
  await page.getByRole("button",{name:"Jeu",exact:true}).click();
  const toggle=page.getByLabel("Activer les premoves");
  await toggle.check();
  await page.getByLabel("Nombre maximal de premoves").selectOption(String(max));
  if(!enabled)await toggle.uncheck();
  await page.getByRole("navigation",{name:"Navigation principale"}).getByRole("button",{name:"Partie",exact:true}).click();
  await page.locator(".history-current button").click();
}
test("all ten premoves execute FIFO once each against the real authoritative server",async({browser})=>{
  test.setTimeout(90000);
  const aContext=await browser.newContext(),bContext=await browser.newContext();
  try {
    const a=await aContext.newPage(),b=await bContext.newPage();
    await room(a,b);
    await play(a,"e2e4");
    await expect(history(a)).toContainText("1 coup");
    await expect(history(b)).toContainText("1 coup");
    const white=["g1f3","f1e2","e1g1","d2d3","b1c3","c1e3","d1d2","a1d1","f3g5","g5f3"];
    const black=["e7e5","b8c6","g8f6","f8e7","e8g8","d7d6","c8e6","a7a6","h7h6","d8d7"];
    const g=new Chess();g.move("e4");
    for(let i=0;i<white.length;i++){
      if(i===1)await drag(a,white[i]);else await play(a,white[i]);
      await expect(count(a)).toContainText((i+1)+"/10");
    }
    await play(a,"h2h3");
    await expect(count(a)).toContainText("10/10");
    await expect(a.getByText("File de premoves pleine (10).")).toBeVisible();
    await expect(history(a)).toContainText("1 coup");
    await expect(history(b)).toContainText("1 coup");
    await expect(sq(a,"g1").locator(".premove-piece")).toHaveCount(1);
    await expect(sq(b,"g1").locator(".piece-slot")).toHaveCount(1);
    await expect(sq(b,"g1").locator(".premove-piece")).toHaveCount(0);
    await expect(count(b)).toHaveCount(0);
    // Check both the actual SAN transcript and the queue length after each pair.
    for(let i=0;i<10;i++){
      const reply=g.move({from:black[i].slice(0,2),to:black[i].slice(2)});
      const wish=g.move({from:white[i].slice(0,2),to:white[i].slice(2)});
      await play(b,black[i]);
      for(const p of [a,b]){
        await expect(history(p)).toContainText((3+2*i)+" coups",{timeout:10000});
        await expect(p.getByRole("button",{name:"Coup "+(2+2*i)+" : "+reply.san,exact:true})).toHaveCount(1);
        await expect(p.getByRole("button",{name:"Coup "+(3+2*i)+" : "+wish.san,exact:true})).toHaveCount(1);
      }
      if(i<9)await expect(count(a)).toContainText((9-i)+"/10");
      else await expect(count(a)).toHaveCount(0);
    }
    await expect(a.locator(".premove-piece,.premove-order")).toHaveCount(0);
    for(const p of [a,b]) {
      await p.getByRole("button",{name:"PGN",exact:true}).click();
      const pgn=await p.getByRole("textbox",{name:"Notation PGN"}).inputValue();
      const actual=new Chess();actual.loadPgn(pgn);
      expect(actual.fen()).toBe(g.fen());
      expect(actual.history()).toEqual(g.history());
    }
  } finally {await aContext.close();await bContext.close();}
});
test("black guest on mobile: taps, finger drag, cap, cancellation, settings and final cleanup",async({browser})=>{
  test.setTimeout(60000);
  const aContext=await browser.newContext(),bContext=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  try {
    const a=await aContext.newPage(),b=await bContext.newPage();
    await room(a,b,true);
    await settings(b,2);
    await play(b,"e7e5",true);
    await drag(b,"g8f6",bContext);
    await expect(count(b)).toContainText("2/2");
    await play(b,"b8c6",true);await expect(count(b)).toContainText("2/2");
    await b.getByRole("button",{name:"Retirer le dernier premove"}).tap();
    await expect(count(b)).toContainText("1/2");
    await expect(sq(b,"g8").locator(".piece-slot")).toHaveCount(1);
    await b.getByRole("button",{name:"Vider les premoves"}).tap();
    await expect(count(b)).toHaveCount(0);
    await expect(sq(b,"e7").locator(".piece-slot")).toHaveCount(1);
    await settings(b,2,false);
    await play(b,"e7e5",true);await expect(count(b)).toHaveCount(0);
    await settings(b,2);
    await play(b,"e7e5",true);await drag(b,"g8f6",bContext);
    await expect(count(b)).toContainText("2/2");
    // Drawing never enqueues moves.
    // CDP sends a synthetic finger drag; Chromium suppresses the immediate
    // compatibility click after it. Use the standard button click for tooling.
    await b.getByRole("button",{name:"Tracer",exact:true}).click();
    await expect(b.getByRole("button",{name:"Tracer",exact:true})).toHaveAttribute("aria-pressed","true");
    await sq(b,"b8").tap();
    await expect(b.locator('[data-square-mark="b8"]')).toHaveCount(1);
    await sq(b,"c6").tap();
    await expect(b.locator('[data-arrow="b8-c6"]')).toHaveCount(1);
    await expect(count(b)).toContainText("2/2");
    await b.getByRole("button",{name:"Tracer",exact:true}).click();
    expect(await b.evaluate(()=>document.documentElement.scrollWidth)).toBe(390);
    await play(a,"e2e4");
    await expect(history(a)).toContainText("2 coups",{timeout:10000});
    await expect(history(b)).toContainText("2 coups");
    await expect(count(b)).toContainText("1/2");
    await play(a,"d2d4");
    await expect(history(a)).toContainText("4 coups",{timeout:10000});
    await expect(history(b)).toContainText("4 coups");
    await expect(count(b)).toHaveCount(0);
    await play(b,"b8c6",true);await expect(count(b)).toContainText("1/2");
    await a.getByRole("button",{name:"Abandonner",exact:true}).click();
    await a.getByRole("dialog").getByRole("button",{name:"Abandonner",exact:true}).click();
    await expect(b.getByText("Les Noirs gagnent — abandon",{exact:true})).toBeVisible();
    await expect(count(b)).toHaveCount(0);
    await expect(history(b)).toContainText("4 coups");
  } finally {await aContext.close();await bContext.close();}
});
test("illegal conditional capture flushes the entire remaining queue; manual play resumes",async({browser})=>{
  const ac=await browser.newContext(),bc=await browser.newContext();
  try{
    const a=await ac.newPage(),b=await bc.newPage();await room(a,b);
    await play(b,"e7d6");await play(b,"g8f6");
    await expect(count(b)).toContainText("2/10");
    await play(a,"e2e4");
    await expect(b.getByText("Premove illégal · file annulée.")).toBeVisible({timeout:10000});
    await expect(count(b)).toHaveCount(0);
    await expect(history(b)).toContainText("1 coup");
    await expect(sq(b,"g8").locator(".piece-slot")).toHaveCount(1);
    await play(b,"e7e5");
    await expect(history(a)).toContainText("2 coups",{timeout:10000});
    await expect(history(b)).toContainText("2 coups");
  }finally{await ac.close();await bc.close();}
});
test("real Stockfish worker: delay delivery of each bestmove, not the engine itself",async({page})=>{
  test.setTimeout(45000);
  await page.addInitScript(()=>{
    const Native=window.Worker;
    const held:Array<()=>void>=[];
    (window as any).heldBestMoves=held;
    class HeldWorker extends Native {
      handler: ((this:Worker,e:MessageEvent)=>any)|null=null;
      constructor(...args:ConstructorParameters<typeof Worker>){
        super(...args);
        this.addEventListener("message",e=>{
          if(/^bestmove /m.test(String(e.data)))held.push(()=>this.handler?.call(this,e));
          else this.handler?.call(this,e);
        });
      }
      override get onmessage(){return this.handler;}
      override set onmessage(h){this.handler=h;}
    }
    window.Worker=HeldWorker;
  });
  await page.goto("./");await page.getByRole("button",{name:/Un joueur/}).click();
  await page.getByRole("button",{name:"Facile",exact:true}).click();
  await page.getByRole("button",{name:/Libre/}).click();
  await page.getByRole("button",{name:/Commencer la partie/}).click();
  await play(page,"e2e4"); await play(page,"g1f3");await drag(page,"b1c3");
  await expect(count(page)).toContainText("2/10");
  await expect(history(page)).toContainText("1 coup");
  for(let i=0;i<2;i++){
    await page.waitForFunction(()=> (window as any).heldBestMoves.length>0);
    await page.evaluate(()=> (window as any).heldBestMoves.shift()());
    await expect(history(page)).toContainText((3+2*i)+" coups",{timeout:10000});
  }
  await expect(count(page)).toHaveCount(0);
  await expect(page.getByRole("button",{name:"Coup 3 : Nf3",exact:true})).toHaveCount(1);
  await expect(page.getByRole("button",{name:"Coup 5 : Nc3",exact:true})).toHaveCount(1);
  await expect(page.getByText(/Stockfish indisponible/)).toHaveCount(0);
});
test("scripted opponent: underpromotion can be planned and followed by another move of the promoted piece",async({page})=>{
  const g=new Chess("4k3/P7/8/8/8/8/7p/4K3 b - - 0 1");
  await page.addInitScript(pgn=>{
    localStorage.setItem("square-session-v1",JSON.stringify({version:1,mode:"bot",pgn,minutes:0,depth:0,flip:false,clock:[0,0],started:false,ended:""}));
    const pending:Array<()=>void>=[];let i=0;
    (window as any).scriptedReplies=pending;
    class ScriptedWorker {
      onmessage:((e:{data:string})=>void)|null=null;
      terminated=false;
      postMessage(line:string){
        if(line==="uci")queueMicrotask(()=>this.emit("uciok"));
        if(line==="isready")queueMicrotask(()=>this.emit("readyok"));
        if(line.startsWith("go "))pending.push(()=>this.emit("bestmove "+["e8f8","f8e8"][i++]));
      }
      emit(data:string){if(!this.terminated)this.onmessage?.({data});}
      terminate(){this.terminated=true;}
    }
    window.Worker=ScriptedWorker as unknown as typeof Worker;
  },g.pgn());
  await page.goto("./");await page.getByRole("button",{name:/Reprendre la partie/}).click();
  await play(page,"a7a8");
  await expect(page.getByText("Promotion du premove")).toBeVisible();
  await page.getByRole("button",{name:"Promouvoir en cavalier"}).click();
  await play(page,"a8b6");
  await expect(count(page)).toContainText("2/10");
  for(let i=0;i<2;i++){
    await page.waitForFunction(()=> (window as any).scriptedReplies.length>0);
    await page.evaluate(()=> (window as any).scriptedReplies.shift()());
    await expect(history(page)).toContainText((2+2*i)+" coups");
  }
  await expect(count(page)).toHaveCount(0);
  await expect(sq(page,"b6")).toHaveAttribute("aria-label",/cavalier/i);
});

test("direct fallback: real application host/guest protocol over a deterministic transport",async({browser})=>{
  test.setTimeout(60000);
  const ac=await browser.newContext(),bc=await browser.newContext();
  try {
    const sockets=new Map<string,import("@playwright/test").WebSocketRoute>();
    const fixture=readFileSync(new URL("./fixtures/direct-peer.mjs",import.meta.url),"utf8");
    for (const c of [ac,bc]) {
      // Serve the fixture in place of the PeerJS module on the direct-mode
      // dev instance. The chess app and its complete Wire protocol are real.
      await c.route(/\/node_modules\/\.vite\/deps\/peerjs\.js(?:\?|$)/,r=>r.fulfill({status:200,contentType:"application/javascript",body:fixture}));
      await c.routeWebSocket(/ws:\/\/127\.0\.0\.1:4174\/__square_peer_test/,ws=>{
        const id=new URL(ws.url()).searchParams.get("id")!;
        sockets.set(id,ws);
        ws.onMessage(raw=>{
          const msg=JSON.parse(String(raw));
          sockets.get(msg.dst)?.send(JSON.stringify({...msg,src:id}));
        });
        ws.onClose(()=>{sockets.delete(id);});
      });
    }
    const a=await ac.newPage(),b=await bc.newPage();
    await a.goto("http://127.0.0.1:4174/");
    await a.getByRole("button",{name:/Multijoueur/}).click();
    await a.getByRole("button",{name:/Libre/}).click();
    await a.getByRole("button",{name:"Créer un salon privé"}).click();
    await expect(a.getByText("En attente d’un ami",{exact:true})).toBeVisible({timeout:15000});
    const code=await a.locator(".room-code").innerText();
    await b.goto("http://127.0.0.1:4174/?room="+code);
    await b.getByRole("button",{name:"Rejoindre",exact:true}).click();
    await expect(b.getByText("Connecté à votre ami",{exact:true})).toBeVisible({timeout:15000});
    await expect(a.getByText("Connecté à votre ami",{exact:true})).toBeVisible();
    await play(b,"e7e5");await play(b,"g8f6");
    await expect(count(b)).toContainText("2/10");
    await play(a,"e2e4");
    await expect(history(a)).toContainText("2 coups");
    await expect(history(b)).toContainText("2 coups");
    await expect(count(b)).toContainText("1/10");
    await play(a,"g1f3");
    await expect(history(a)).toContainText("4 coups");
    await expect(history(b)).toContainText("4 coups");
    await expect(count(b)).toHaveCount(0);
    await play(b,"b8c6");await expect(count(b)).toContainText("1/10");
    await play(a,"b1c3");
    await expect(history(a)).toContainText("6 coups");
    await expect(history(b)).toContainText("6 coups");
    // Host queues while Black is on move instead of sending anything early.
    await play(a,"f1e2");
    await expect(history(a)).toContainText("7 coups");
    await play(a,"e1g1");await expect(count(a)).toContainText("1/10");
    await play(b,"f8e7");
    await expect(history(a)).toContainText("9 coups");
    await expect(history(b)).toContainText("9 coups");
    await expect(a.getByRole("button",{name:"Coup 9 : O-O",exact:true})).toHaveCount(1);
    await expect(count(a)).toHaveCount(0);
  } finally {await ac.close();await bc.close();}
});

test("failed online write drops speculative tail without retrying the move",async({browser})=>{
  const ac=await browser.newContext(),bc=await browser.newContext();
  try {
    const a=await ac.newPage(),b=await bc.newPage();await room(a,b);
    await play(b,"e7e5");await play(b,"g8f6");
    await expect(count(b)).toContainText("2/10");
    let attempts=0;
    await bc.route("http://127.0.0.1:8787/api",route=>{
      if(route.request().postDataJSON().action==="move"){attempts++;return route.abort("failed");}
      return route.continue();
    });
    await play(a,"e2e4");
    await expect(b.getByText("Connexion interrompue. Synchronisation en cours.")).toBeVisible({timeout:10000});
    await expect(count(b)).toHaveCount(0);
    await expect(b.getByText("Partie synchronisée",{exact:true})).toBeVisible({timeout:10000});
    expect(attempts).toBe(1);
    await expect(history(b)).toContainText("1 coup");
    await bc.unroute("http://127.0.0.1:8787/api");
    await play(b,"e7e5");await expect(history(a)).toContainText("2 coups",{timeout:10000});
  } finally {await ac.close();await bc.close();}
});

test("clock expiry beats queued premoves and freezes the position",async({page})=>{
  const g=new Chess();g.move("e4");
  await page.clock.install();
  await page.addInitScript(pgn=>{
    localStorage.setItem("square-session-v1",JSON.stringify({version:1,mode:"bot",pgn,minutes:1,depth:0,flip:false,clock:[60,12],started:true,ended:""}));
    // Hold the opponent indefinitely; the app clock, not a fake bestmove, ends
    // this game. Fast-forwarding the page makes this deterministic.
    window.Worker=class{postMessage(){} terminate(){}} as unknown as typeof Worker;
  },g.pgn());
  await page.goto("./");await page.getByRole("button",{name:/Reprendre la partie/}).click();
  await play(page,"g1f3");await expect(count(page)).toContainText("1/10");
  await page.clock.fastForward(13000);
  await expect(page.getByText("Les Blancs gagnent — temps écoulé",{exact:true})).toBeVisible();
  await expect(history(page)).toContainText("1 coup");
  await expect(count(page)).toHaveCount(0);
  await expect(sq(page,"g1").locator(".piece-slot")).toHaveCount(1);
});
