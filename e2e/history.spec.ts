import {test,expect,type Page} from "@playwright/test";
import {Chess} from "chess.js";
const nav=(p:Page,name:string)=>p.getByRole("navigation",{name:"Navigation principale"}).getByRole("button",{name,exact:true});
const sq=(p:Page,s:string)=>p.locator('[data-square="'+s+'"]');
const rows=(p:Page)=>p.locator(".history-row");
async function startLocal(p:Page){
  await p.getByRole("button",{name:/Deux joueurs/}).click();
  await p.getByRole("button",{name:/Libre/}).click();
  await p.getByRole("button",{name:"Commencer la partie",exact:true}).click();
}
async function move(p:Page,from:string,to:string){
  await sq(p,from).click();await sq(p,to).click();
  await expect(sq(p,to).locator(".piece-slot")).toHaveCount(1);
}
async function resign(p:Page){
  await p.getByRole("button",{name:"Abandonner",exact:true}).click();
  await p.getByRole("dialog").getByRole("button",{name:"Abandonner",exact:true}).click();
  await expect(p.getByText(/gagnent — abandon/)).toBeVisible();
}
test("finished and interrupted local games persist independently of current game, and replay is read-only",async({page})=>{
  await page.goto("./");await startLocal(page);
  await move(page,"e2","e4");await resign(page);
  await page.getByRole("button",{name:"Rejouer",exact:true}).click();
  await move(page,"d2","d4");
  await nav(page,"Partie").click();
  await expect(page.getByRole("heading",{name:"Mes parties"})).toBeVisible();
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText("Les Blancs gagnent — abandon");
  await rows(page).first().click();
  await expect(page.getByText(/Lecture seule/)).toBeVisible();
  expect((await page.locator(".archive-review .board").boundingBox())!.width).toBeGreaterThan(600);
  await expect(sq(page,"e4").locator(".piece-slot")).toHaveCount(1);
  await page.getByRole("button",{name:"Premier coup",exact:true}).click();
  await expect(sq(page,"e2").locator(".piece-slot")).toHaveCount(1);
  await sq(page,"d2").click();await sq(page,"d4").click();
  await expect(sq(page,"d2").locator(".piece-slot")).toHaveCount(1);
  await page.getByRole("button",{name:"Dernier coup",exact:true}).click();
  await page.getByRole("button",{name:"Aperçu PGN",exact:true}).click();
  await expect(page.getByRole("textbox",{name:"Notation PGN"})).toHaveValue(/\[Result "1-0"\]/);
  await page.getByRole("button",{name:"Retour aux parties"}).click();
  await page.locator(".history-current button").click();
  await expect(sq(page,"d4").locator(".piece-slot")).toHaveCount(1);
  await expect(sq(page,"e2").locator(".piece-slot")).toHaveCount(1);
  await page.reload();await nav(page,"Partie").click();
  await expect(rows(page)).toHaveCount(1);
  await page.getByRole("button",{name:"Nouvelle partie",exact:true}).click();
  await startLocal(page);
  await page.getByRole("dialog").getByRole("button",{name:"Nouvelle partie",exact:true}).click();
  await expect(page.locator(".board .piece-slot")).toHaveCount(32);
  await nav(page,"Partie").click();
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).first()).toContainText("Partie interrompue");
  await page.getByRole("button",{name:"Contre l’ordinateur",exact:true}).click();
  await expect(rows(page)).toHaveCount(0);
  await expect(page.getByText("Aucune partie archivée.")).toBeVisible();
});
test("pagination loads only 12 summaries at a time and mobile history stays within viewport",async({browser})=>{
  const context=await browser.newContext({viewport:{width:320,height:700},hasTouch:true,isMobile:true});
  try{
    const page=await context.newPage();await page.goto("./");await nav(page,"Partie").tap();
    await expect(page.getByText("Aucune partie archivée.")).toBeVisible();
    const game=new Chess();game.move("e4");const pgn=game.pgn();
    await page.evaluate(async(pgn)=>{
      const db=await new Promise<IDBDatabase>((resolve,reject)=>{const r=indexedDB.open("square-chess-history",1);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
      await new Promise<void>((resolve,reject)=>{
        const tx=db.transaction(["summaries","details"],"readwrite");
        for(let i=0;i<25;i++){
          const id="seed-"+i.toString().padStart(2,"0");
          tx.objectStore("summaries").put({schema:1,id,mode:i%2?"bot":"local",archivedAt:1000,moveCount:1,outcome:null,minutes:0,increment:0,depth:i%2?3:null,color:i%2?"w":null});
          tx.objectStore("details").put({id,pgn});
        }
        tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error);
      });
      db.close();
    },pgn);
    await page.reload();await nav(page,"Partie").tap();
    await expect(rows(page)).toHaveCount(12);
    await expect(rows(page).first()).toHaveAttribute("data-archive-id","seed-24");
    await page.getByRole("button",{name:"Charger plus"}).tap();
    await expect(rows(page)).toHaveCount(24);
    await page.getByRole("button",{name:"Charger plus"}).tap();
    await expect(rows(page)).toHaveCount(25);
    await expect(page.getByRole("button",{name:"Charger plus"})).toHaveCount(0);
    expect(new Set(await rows(page).evaluateAll(rs=>rs.map(r=>r.getAttribute("data-archive-id")))).size).toBe(25);
    await page.getByRole("button",{name:"Contre l’ordinateur",exact:true}).tap();
    await expect(rows(page)).toHaveCount(12);
    await expect(rows(page).first()).toHaveAttribute("data-archive-id","seed-23");
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(320);
    await rows(page).first().tap();
    await expect(sq(page,"e4").locator(".piece-slot")).toHaveCount(1);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(320);
    await page.getByRole("button",{name:"Retour aux parties"}).tap();
    await expect(rows(page)).toHaveCount(12);
  }finally{await context.close();}
});
test("a completed Stockfish game is archived as computer mode",async({page})=>{
  await page.goto("./");
  await page.getByRole("button",{name:/Un joueur/}).click();
  await page.getByRole("button",{name:/Libre/}).click();
  await page.getByRole("button",{name:"Commencer la partie",exact:true}).click();
  await move(page,"e2","e4");
  await expect(page.locator(".panel-heading").filter({hasText:"Historique"})).toContainText("2 coups",{timeout:15000});
  await resign(page);
  await page.getByRole("button",{name:"Rejouer",exact:true}).click();
  await nav(page,"Partie").click();
  await page.getByRole("button",{name:"Contre l’ordinateur",exact:true}).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText("2 coups");
  await expect(rows(page).first()).toContainText("Les Noirs gagnent — abandon");
});
test("both online seats retain finished game when leaving the room",async({browser})=>{
  const host=await browser.newContext(),guest=await browser.newContext();
  try{
    const a=await host.newPage(),b=await guest.newPage();
    await a.goto("./");await a.getByRole("button",{name:/Multijoueur/}).click();
    await a.getByRole("button",{name:/Libre/}).click();
    await a.getByRole("button",{name:"Créer un salon privé",exact:true}).click();
    const code=(await a.locator(".room-code").innerText()).trim();
    await b.goto("./?room="+code);await b.getByRole("button",{name:"Rejoindre",exact:true}).click();
    await expect(a.getByText("Partie synchronisée",{exact:true})).toBeVisible();
    await move(a,"e2","e4");
    await expect(sq(b,"e4").locator(".piece-slot")).toHaveCount(1);
    await resign(b);
    await expect(a.getByText("Les Blancs gagnent — abandon",{exact:true})).toBeVisible();
    for(const p of [a,b]){
      await p.getByRole("button",{name:"Quitter le salon",exact:true}).click();
      await nav(p,"Partie").click();
      await p.getByRole("button",{name:"Multijoueur",exact:true}).click();
      await expect(rows(p)).toHaveCount(1);
      await expect(rows(p).first()).toContainText("Les Blancs gagnent — abandon");
      await rows(p).first().click();
      await expect(sq(p,"e4").locator(".piece-slot")).toHaveCount(1);
    }
  }finally{await host.close();await guest.close();}
});
test("starting local play directly after online result archives the retained unfinished local game too",async({browser})=>{
  const host=await browser.newContext(),guest=await browser.newContext();
  try{
    const a=await host.newPage(),b=await guest.newPage();
    await a.goto("./");await startLocal(a);await move(a,"d2","d4");
    await nav(a,"Accueil").click();await a.getByRole("button",{name:/Multijoueur/}).click();
    await a.getByRole("button",{name:/Libre/}).click();
    await a.getByRole("button",{name:"Créer un salon privé",exact:true}).click();
    const code=(await a.locator(".room-code").innerText()).trim();
    await b.goto("./?room="+code);await b.getByRole("button",{name:"Rejoindre",exact:true}).click();
    await expect(a.getByText("Partie synchronisée",{exact:true})).toBeVisible();
    await move(a,"e2","e4");
    await expect(sq(b,"e4").locator(".piece-slot")).toHaveCount(1);
    await resign(b);
    await expect(a.getByText("Les Blancs gagnent — abandon",{exact:true})).toBeVisible();
    await nav(a,"Accueil").click();await startLocal(a);
    await expect(a.getByRole("dialog",{name:"Remplacer la partie en cours"})).toBeVisible();
    await a.getByRole("dialog").getByRole("button",{name:"Nouvelle partie",exact:true}).click();
    await expect(a.locator(".board .piece-slot")).toHaveCount(32);
    await nav(a,"Partie").click();
    await expect(rows(a)).toHaveCount(2);
    await expect(rows(a).first()).toContainText("Partie interrompue");
    await expect(rows(a).last()).toContainText("Les Blancs gagnent — abandon");
  }finally{await host.close();await guest.close();}
});
test("failed archival prevents silently replacing a played game",async({page})=>{
  await page.addInitScript(()=>Object.defineProperty(window,"indexedDB",{get(){throw new Error("Storage blocked");}}));
  await page.goto("./");await startLocal(page);await move(page,"e2","e4");
  await nav(page,"Accueil").click();await startLocal(page);
  await page.getByRole("dialog").getByRole("button",{name:"Nouvelle partie",exact:true}).click();
  await expect(page.getByText(/Impossible d’archiver la partie/)).toBeVisible();
  await expect(page.getByRole("dialog",{name:"Remplacer la partie en cours"})).toBeVisible();
  await page.getByRole("button",{name:"Garder ma partie",exact:true}).click();
  await nav(page,"Accueil").click();
  await page.getByRole("button",{name:/Reprendre la partie/}).click();
  await expect(sq(page,"e4").locator(".piece-slot")).toHaveCount(1);
});
