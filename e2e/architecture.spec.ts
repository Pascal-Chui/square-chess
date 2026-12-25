import {test,expect,type Page} from "@playwright/test";
const sq=(page:Page,s:string)=>page.locator(`[data-square="${s}"]`);
async function playLocal(page:Page) {
  await page.goto("./");
  await page.getByRole("button",{name:/Deux joueurs/}).click();
  await page.getByRole("button",{name:/Libre/}).click();
  await page.getByRole("button",{name:"Commencer la partie"}).click();
}
async function english(page:Page) {
  await page.getByRole("navigation").getByRole("button",{name:"Réglages"}).click();
  await page.getByRole("button",{name:"Application",exact:true}).click();
  await page.getByRole("combobox",{name:"Langue",exact:true}).selectOption("en");
  await expect(page.locator("html")).toHaveAttribute("lang","en");
}
test("language changes instantly and preserves an actual game, PGN and reload",async({page})=>{
  await playLocal(page);
  await sq(page,"e2").click();await sq(page,"e4").click();
  await english(page);
  await page.getByRole("navigation").getByRole("button",{name:"Game",exact:true}).click();
  await page.locator(".history-current button").click();
  await expect(sq(page,"e4").locator(".piece-slot")).toHaveCount(1);
  await expect(page.getByText("Black to move",{exact:true})).toBeVisible();
  await expect(page.locator(".opening-name")).toHaveText("King’s Pawn Opening");
  await page.getByRole("button",{name:"Resign",exact:true}).click();
  await page.getByRole("dialog",{name:"Resign game"}).getByRole("button",{name:"Resign"}).click();
  await expect(page.getByText("White wins — resignation",{exact:true})).toBeVisible();
  await page.getByRole("button",{name:"View board"}).click();
  await page.getByRole("button",{name:"Export completed game"}).click();
  await expect(page.getByRole("textbox",{name:"PGN notation"})).toHaveValue(/\[Result "1-0"\]/);
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang","en");
  await page.getByRole("button",{name:/Resume game/}).click();
  await expect(page.getByText("White wins — resignation",{exact:true})).toBeVisible();
  await expect(sq(page,"e4").locator(".piece-slot")).toHaveCount(1);
});
test("server game plays across French and English with identical official PGN",async({browser})=>{
  const a=await browser.newContext(), b=await browser.newContext();
  try {
    const host=await a.newPage(),guest=await b.newPage();
    await guest.addInitScript(()=>localStorage.setItem("square-locale","en"));
    await host.goto("./");
    await host.getByRole("button",{name:/Multijoueur/}).click();
    await host.getByRole("button",{name:/Libre/}).click();
    await host.getByRole("button",{name:"Créer un salon privé"}).click();
    const code=host.locator(".room-code");await expect(code).toBeVisible();
    await guest.goto("./?room="+(await code.innerText()).trim());
    await guest.getByRole("button",{name:"Join",exact:true}).click();
    await expect(guest.getByText("Game synchronized",{exact:true})).toBeVisible();
    await expect(host.getByText("Partie synchronisée",{exact:true})).toBeVisible();
    await sq(host,"e2").click();await sq(host,"e4").click();
    await expect(sq(guest,"e4").locator(".piece-slot")).toHaveCount(1);
    await host.getByRole("button",{name:"Abandonner",exact:true}).click();
    await host.getByRole("dialog",{name:"Abandonner la partie"}).getByRole("button",{name:"Abandonner"}).click();
    await expect(guest.getByText("Black wins — resignation",{exact:true})).toBeVisible();
    await expect(host.getByText("Les Noirs gagnent — abandon",{exact:true})).toBeVisible();
    await guest.getByRole("button",{name:"View board"}).click();
    await guest.getByRole("button",{name:"Export completed game"}).click();
    await expect(guest.getByRole("textbox",{name:"PGN notation"})).toHaveValue(/\[Result "0-1"\]/);
  } finally { await a.close();await b.close(); }
});
test("roving keyboard focus moves a piece without navigating the history and modal focus returns",async({page})=>{
  await playLocal(page);
  await expect(page.locator('.board .square[tabindex="0"]')).toHaveCount(1);
  await sq(page,"e2").focus();
  await expect(sq(page,"e2")).toHaveAttribute("aria-label",/e2 Pion blanc/);
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");
  await expect(sq(page,"e4")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(sq(page,"e4").locator(".piece-slot")).toHaveCount(1);
  await expect(page.getByText("1 coup",{exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Retourner l’échiquier"}).click();
  await sq(page,"e7").focus();
  await page.keyboard.press("ArrowUp");
  await expect(sq(page,"e8")).not.toBeFocused();
  await expect(sq(page,"e6")).toBeFocused();
  const resign=page.getByRole("button",{name:"Abandonner",exact:true});
  await resign.focus();await resign.click();
  const dialog=page.getByRole("dialog",{name:"Abandonner la partie"});
  await expect(dialog).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("button",{name:"Continuer"})).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(dialog.getByRole("button",{name:"Abandonner"})).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(resign).toBeFocused();
});
test("English mobile at 320px stays navigable without horizontal overflow",async({browser})=>{
  const context=await browser.newContext({viewport:{width:320,height:740},isMobile:true,hasTouch:true,deviceScaleFactor:2});
  try {
    const page=await context.newPage();
    await page.addInitScript(()=>localStorage.setItem("square-locale","en"));
    await page.goto("./");await page.getByRole("button",{name:/Two players/}).tap();
    await expect(page.getByRole("button",{name:"Start game"})).toBeVisible();
    await page.getByRole("button",{name:"Start game"}).tap();
    await expect(page.locator(".board")).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await page.getByRole("navigation").getByRole("button",{name:"Settings"}).tap();
    await page.getByRole("button",{name:"Application",exact:true}).tap();
    await expect(page.getByRole("combobox",{name:"Language",exact:true})).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  } finally { await context.close(); }
});

const additionalLocales = [
  {locale:"es", lang:"es", language:"Idioma", game:"Partida", turn:"Juegan las negras", pawn:"Peón blanco", resume:"Reanudar partida", settings:"Ajustes", app:"Aplicación", resign:"Abandonar", dialog:"Abandonar partida", outcome:"Ganan las blancas — abandono", view:"Ver tablero", export:"Exportar partida terminada", notation:"Notación PGN"},
  {locale:"it", lang:"it", language:"Lingua", game:"Partita", turn:"Muovono i neri", pawn:"Pedone bianco", resume:"Riprendi partita", settings:"Impostazioni", app:"Applicazione", resign:"Abbandona", dialog:"Abbandona partita", outcome:"Vincono i bianchi — abbandono", view:"Mostra scacchiera", export:"Esporta partita terminata", notation:"Notazione PGN"},
  {locale:"pt", lang:"pt-BR", language:"Idioma", game:"Partida", turn:"Vez das pretas", pawn:"Peão branco", resume:"Retomar partida", settings:"Configurações", app:"Aplicativo", resign:"Abandonar", dialog:"Abandonar partida", outcome:"Brancas vencem — abandono", view:"Ver tabuleiro", export:"Exportar partida encerrada", notation:"Notação PGN"},
  {locale:"de", lang:"de", language:"Sprache", game:"Partie", turn:"Schwarz am Zug", pawn:"Weißer Bauer", resume:"Partie fortsetzen", settings:"Einstellungen", app:"Anwendung", resign:"Aufgeben", dialog:"Partie aufgeben", outcome:"Weiß gewinnt — Aufgabe", view:"Brett ansehen", export:"Beendete Partie exportieren", notation:"PGN-Notation"},
] as const;

for (const l of additionalLocales) {
  test(`${l.locale}: mobile language switch, position, outcome, saved locale and PGN`,async({browser})=>{
    const context=await browser.newContext({viewport:{width:320,height:740},isMobile:true,hasTouch:true,deviceScaleFactor:2});
    try {
      const page=await context.newPage();
      await playLocal(page);
      await sq(page,"e2").tap();await sq(page,"e4").tap();
      await page.getByRole("navigation").getByRole("button",{name:"Réglages"}).tap();
      await page.getByRole("button",{name:"Application",exact:true}).tap();
      await page.getByRole("combobox",{name:"Langue",exact:true}).selectOption(l.locale);
      await expect(page.locator("html")).toHaveAttribute("lang",l.lang);
      await expect(page.getByRole("combobox",{name:l.language,exact:true})).toHaveValue(l.locale);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
      await page.getByRole("navigation").getByRole("button",{name:l.game,exact:true}).tap();
      await page.locator(".history-current button").tap();
      await expect(sq(page,"e4").locator(".piece-slot")).toHaveCount(1);
      await expect(sq(page,"e4")).toHaveAttribute("aria-label",new RegExp(l.pawn));
      await expect(page.getByText(l.turn,{exact:true})).toBeVisible();
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
      await page.reload();
      await expect(page.locator("html")).toHaveAttribute("lang",l.lang);
      await page.getByRole("button",{name:new RegExp(l.resume)}).tap();
      await expect(sq(page,"e4").locator(".piece-slot")).toHaveCount(1);
      await page.getByRole("button",{name:l.resign,exact:true}).tap();
      await page.getByRole("dialog",{name:l.dialog}).getByRole("button",{name:l.resign,exact:true}).tap();
      await expect(page.getByText(l.outcome,{exact:true})).toBeVisible();
      await page.getByRole("button",{name:l.view,exact:true}).tap();
      await page.getByRole("button",{name:l.export,exact:true}).tap();
      await expect(page.getByRole("textbox",{name:l.notation})).toHaveValue(/\[Result "1-0"\]/);
    } finally {await context.close();}
  });
}
