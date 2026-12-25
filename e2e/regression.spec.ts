import {test,expect,type Page} from "@playwright/test";
import { Chess } from "chess.js";
import {readFileSync} from "node:fs";
const sq=(page:Page,s:string)=>page.locator('[data-square="'+s+'"]');
async function setup(page:Page,mode=/Deux joueurs/,minutes=/Libre/,inc?:number) {
  await page.goto("./");
  await page.getByRole("button",{name:mode}).click();
  await page.getByRole("button",{name:minutes}).click();
  if(inc!==undefined)await page.getByRole("button",{name:new RegExp("^"+inc+" seconde")}).click();
  await page.getByRole("button",{name:/Commencer la partie/}).click();
}
async function move(page:Page,from:string,to:string){
  await sq(page,from).click();await sq(page,to).click();
  await expect(sq(page,to).locator(".piece-slot")).toHaveCount(1);
}
async function resume(page:Page,game:Chess,mode:"local"|"bot",clock:[number,number],ended=""){
  await page.addInitScript(s=>localStorage.setItem("square-session-v1",JSON.stringify(s)),{version:1,mode,pgn:game.pgn(),minutes:1,increment:0,depth:0,flip:false,clock,started:true,ended});
  await page.goto("./");
  await page.getByRole("button",{name:/Reprendre la partie/}).click();
}
test("checkmate freezes undo and replay resets position, result, and clocks",async({page})=>{
  await setup(page,/Deux joueurs/,/1 min/);
  await move(page,"f2","f3");await move(page,"e7","e5");await move(page,"g2","g4");await move(page,"d8","h4");
  await expect(page.getByText("Les Noirs gagnent — échec et mat",{exact:true})).toBeVisible();
  await expect(page.getByRole("button",{name:/Annuler/})).toBeDisabled();
  await expect(page.getByRole("region",{name:"Résultat de la partie"})).toBeVisible();
  await page.getByRole("button",{name:"Rejouer",exact:true}).click();
  await expect(page.locator(".board .piece-slot")).toHaveCount(32);
  await expect(page.locator(".clock").first()).toHaveText("01:00");
  await expect(sq(page,"d8").locator(".piece-slot")).toHaveCount(1);
  await expect(page.getByText("0 coups",{exact:true})).toBeVisible();
});
test("bot game on time expiry cannot be resurrected with undo; replay is functional",async({page})=>{
  const g=new Chess();g.move("e4");g.move("e5");
  await resume(page,g,"bot",[0.25,59]);
  await expect(page.getByText("Les Noirs gagnent — temps écoulé",{exact:true})).toBeVisible({timeout:5000});
  await expect(page.getByRole("button",{name:/Annuler/})).toBeDisabled();
  await expect(sq(page,"e4").locator(".piece-slot")).toHaveCount(1);
  await page.getByRole("button",{name:"Rejouer",exact:true}).click();
  await expect(page.locator(".clock").last()).toHaveText("01:00");
  await expect(sq(page,"e2").locator(".piece-slot")).toHaveCount(1);
  await expect(page.getByText("0 coups",{exact:true})).toBeVisible();
});
test("stalemate and resignation are final; PGN result and download available",async({page})=>{
  const g=new Chess("7k/5K2/8/6Q1/8/8/8/8 w - - 0 1");g.move("Qg6");
  await resume(page,g,"local",[59,60]);
  await expect(page.getByText("Partie nulle — pat",{exact:true})).toBeVisible();
  await expect(page.getByRole("button",{name:/Annuler/})).toBeDisabled();
  await page.getByRole("button",{name:"Rejouer",exact:true}).click();
  await move(page,"e2","e4");
  await page.getByRole("button",{name:"Abandonner",exact:true}).click();
  await expect(page.getByRole("dialog",{name:"Abandonner la partie"})).toBeVisible();
  await page.getByRole("dialog").getByRole("button",{name:"Abandonner",exact:true}).click();
  await expect(page.getByText("Les Blancs gagnent — abandon",{exact:true})).toBeVisible();
  await expect(page.getByRole("button",{name:/Annuler/})).toBeDisabled();
  await page.getByRole("button",{name:"PGN",exact:true}).click();
  await expect(page.getByRole("textbox",{name:"Notation PGN"})).toHaveValue(/\[Result "1-0"\]/);
  const downloading=page.waitForEvent("download");
  await page.getByRole("button",{name:"Télécharger .pgn"}).click();
  const downloaded=await downloading;
  expect(downloaded.suggestedFilename()).toMatch(/\.pgn$/);
  expect(readFileSync((await downloaded.path())!,"utf8")).toContain("1-0");
});
test("at 1920x959 complete board, both clocks and tools fit above the fold",async({page})=>{
  await page.setViewportSize({width:1920,height:959});
  await setup(page);
  for(const selector of [".board",".player",".game-status-row",".board-tools"]){
    const box=await page.locator(selector).last().boundingBox();
    expect(box).not.toBeNull();
    expect(box!.y+box!.height).toBeLessThanOrEqual(959);
  }
  const board=(await page.locator(".board").boundingBox())!;
  expect(board.width).toBeGreaterThan(690);
  expect(board.width).toBeCloseTo(board.height,0);
  await page.getByRole("button",{name:"Tracer",exact:true}).click();
  const ink=(await page.locator(".ink-panel").boundingBox())!;
  expect(ink.y+ink.height).toBeLessThanOrEqual(959);
});
test("opening, material, singular, and move history follow the live position",async({page})=>{
  await setup(page);
  await move(page,"e2","e4");
  await expect(page.getByText("1 coup",{exact:true})).toBeVisible();
  await move(page,"d7","d5");await move(page,"e4","d5");
  await expect(page.getByText("Défense scandinave",{exact:true})).toBeVisible();
  await expect(page.locator(".material-row").first()).toContainText("+1");
  // Legal quiet moves to overflow history.
  for(const [from,to] of [["g8","f6"],["g1","f3"],["b8","c6"],["b1","c3"],["e7","e6"],["d2","d4"],["f8","e7"],["f1","d3"],["e8","g8"],["e1","g1"],["c6","b4"],["a2","a3"],["b4","d5"],["h2","h3"],["b7","b6"],["c1","e3"],["c8","b7"],["d1","e2"],["d8","d6"],["f1","e1"]]){
    await move(page,from,to);
  }
  const list=page.locator(".move-list");
  for (const selector of ["html",".game-sidebar",".move-list"]) {
    const style = await page.locator(selector).evaluate(e => {
      const s = getComputedStyle(e);
      const arrow = getComputedStyle(e,"::-webkit-scrollbar-button");
      return {width:s.scrollbarWidth,color:s.scrollbarColor,arrow:arrow.display};
    });
    expect(style).toEqual({width:"thin",color:"rgb(64, 80, 93) rgb(12, 21, 32)",arrow:"none"});
  }
  expect(await list.evaluate(e=>e.scrollHeight-e.clientHeight)).toBeGreaterThan(0);
  expect(await list.evaluate(e=>e.scrollTop)).toBeGreaterThan(0);
  expect(await list.evaluate(e=>Math.abs(e.scrollHeight-e.clientHeight-e.scrollTop))).toBeLessThan(3);
  await page.getByRole("button",{name:"Premier coup"}).click();
  expect(await list.evaluate(e=>e.scrollTop)).toBe(0);
});
test("1+2 increment, per-mode setup and agreement on a draw",async({page})=>{
  await setup(page,/Deux joueurs/,/1 min/,2);
  await move(page,"e2","e4");
  expect(await page.locator(".clock").last().innerText()).toBe("01:02");
  await page.getByRole("button",{name:"Proposer la nulle",exact:true}).click();
  await page.getByRole("dialog",{name:"Proposition de nulle"}).getByRole("button",{name:"Accepter"}).click();
  await expect(page.getByText("Partie nulle — accord mutuel",{exact:true})).toBeVisible();
  await expect(page.getByRole("button",{name:/Annuler/})).toBeDisabled();
  await page.getByRole("button",{name:"Square Chess — Accueil"}).click();
  await page.getByRole("button",{name:/Un joueur/}).click();
  await expect(page.getByRole("button",{name:"10 min",exact:true})).toHaveAttribute("aria-pressed","true");
  await page.getByRole("button",{name:"5 min",exact:true}).click();
  await page.getByRole("button",{name:"3 secondes par coup"}).click();
  await page.getByRole("navigation",{name:"Navigation principale"}).getByRole("button",{name:"Accueil",exact:true}).click();
  await page.getByRole("button",{name:/Deux joueurs/}).click();
  await expect(page.getByRole("button",{name:"1 min",exact:true})).toHaveAttribute("aria-pressed","true");
  await expect(page.getByRole("button",{name:"2 secondes par coup"})).toHaveAttribute("aria-pressed","true");
});
test("optional Stockfish analysis produces an actual normalized score",async({page})=>{
  await setup(page);
  await page.getByRole("button",{name:"Évaluation Stockfish",exact:true}).click();
  await expect(page.locator(".eval-caption strong")).toHaveText(/^[+−]\d+\.\d+$/, {timeout:15000});
  await expect(page.locator(".eval-meter span")).toBeVisible();
});
test("starting a new game asks before replacing a game in progress",async({page})=>{
  await setup(page,/Deux joueurs/,/Libre/);
  await move(page,"e2","e4");
  await page.getByRole("button",{name:"Nouvelle partie",exact:true}).click();
  await page.getByRole("button",{name:/Commencer la partie/}).click();
  const dialog=page.getByRole("dialog",{name:"Remplacer la partie en cours"});
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button",{name:"Garder ma partie"}).click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole("button",{name:"Partie",exact:true}).click();
  await page.locator(".history-current button").click();
  await expect(sq(page,"e4").locator(".piece-slot")).toHaveCount(1);
  await page.getByRole("button",{name:"Nouvelle partie",exact:true}).click();
  await page.getByRole("button",{name:/Commencer la partie/}).click();
  await page.getByRole("dialog",{name:"Remplacer la partie en cours"}).getByRole("button",{name:"Nouvelle partie"}).click();
  await expect(sq(page,"e2").locator(".piece-slot")).toHaveCount(1);
  await expect(page.getByText("0 coups",{exact:true})).toBeVisible();
});
test("a game that ends on screen shows its result over the board",async({page})=>{
  await setup(page,/Deux joueurs/,/Libre/);
  await move(page,"f2","f3");await move(page,"e7","e5");await move(page,"g2","g4");await move(page,"d8","h4");
  const banner=page.getByRole("region",{name:"Fin de partie"});
  await expect(banner).toBeVisible();
  await expect(banner.getByRole("heading",{name:"Les Noirs gagnent"})).toBeVisible();
  await banner.getByRole("button",{name:"Voir l’échiquier"}).click();
  await expect(banner).toHaveCount(0);
  await expect(page.getByRole("region",{name:"Résultat de la partie"})).toBeVisible();
});
