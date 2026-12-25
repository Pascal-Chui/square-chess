import { test, expect, type Page } from "@playwright/test";
import { Chess } from "chess.js";

const nav = (page: Page, name: string) =>
  page.getByRole("navigation", { name: "Navigation principale" }).getByRole("button", { name, exact: true });

async function assertPreview(page: Page) {
  const board = new Chess();
  for (const move of ["e4", "d5", "Nc3", "Nf6"]) board.move(move);
  const squares = page.locator(".preview-board [data-preview-square]");
  await expect(squares).toHaveCount(64);
  await expect(page.locator(".preview-board .piece")).toHaveCount(32);
  const expected = Object.fromEntries(board.board().flat().filter(p => p !== null).map(p => {
    const names = { k:"Roi", q:"Dame", r:"Tour", b:"Fou", n:"Cavalier", p:"Pion" };
    // French agreement is now correct for the queen and rook accessible labels.
    const feminine = p.type === "q" || p.type === "r";
    return [p.square, names[p.type] + (p.color === "w" ? (feminine ? " blanche" : " blanc") : (feminine ? " noire" : " noir"))];
  }));
  const actual = await squares.evaluateAll(els => Object.fromEntries(els.flatMap(el => {
    const piece = el.querySelector(".piece");
    return piece ? [[el.getAttribute("data-preview-square"),piece.getAttribute("aria-label")]] : [];
  })));
  expect(actual).toEqual(expected);
}

test("setup navigation has no redundant Home button; previews and immediate settings stay correct on desktop and phone", async ({browser}) => {
  for (const [width,height] of [[1920,959],[390,844]]) {
    const context = await browser.newContext({viewport:{width,height},hasTouch:width<701,isMobile:width<701});
    try {
      const page = await context.newPage();
      await page.goto("./");
      for (const name of ["Un joueur","Deux joueurs","Multijoueur"]) {
        await page.getByRole("button",{name:new RegExp(name)}).click();
        await expect(page.getByRole("heading",{name,exact:true})).toBeVisible();
        await expect(page.getByRole("button",{name:"Accueil",exact:true})).toHaveCount(1);
        await expect(page.locator("main").getByRole("button",{name:"Accueil",exact:true})).toHaveCount(0);
        await assertPreview(page);
        await nav(page,"Accueil").click();
      }
      await nav(page,"Réglages").click();
      await assertPreview(page);
      await page.getByRole("button",{name:"Forêt",exact:true}).click();
      await expect(page.locator(".preview-caption")).toContainText("Forêt");
      await expect(nav(page,"Réglages")).toHaveAttribute("aria-current","page");
      await expect.poll(()=>page.evaluate(()=>localStorage.getItem("square-board-theme"))).toBe("forest");
      await page.getByRole("button",{name:"Jeu",exact:true}).click();
      await page.getByLabel("Nombre maximal de premoves").selectOption("4");
      await expect.poll(()=>page.evaluate(()=>localStorage.getItem("square-premove-limit"))).toBe("4");
      await expect(nav(page,"Réglages")).toHaveAttribute("aria-current","page");
      await expect(page.getByRole("button",{name:"Terminé",exact:true})).toHaveCount(0);
      await page.reload();
      await nav(page,"Réglages").click();
      await expect(page.getByRole("button",{name:"Forêt",exact:true})).toHaveAttribute("aria-pressed","true");
      await page.getByRole("button",{name:"Jeu",exact:true}).click();
      await expect(page.getByLabel("Nombre maximal de premoves")).toHaveValue("4");
    } finally {await context.close();}
  }
});
