import { test, expect, type Page } from "@playwright/test";
const sq = (page: Page, s: string) => page.locator(`[data-square="${s}"]`);
async function local(page: Page, clock = "Libre") {
  await page.goto("./");
  await page.getByRole("button", { name: /Deux joueurs/ }).click();
  await page.getByRole("button", { name: new RegExp(clock) }).click();
  await page.getByRole("button", { name: /Commencer la partie/ }).click();
  await expect(page.locator(".board .square")).toHaveCount(64);
  await expect(page.locator(".board .piece-slot")).toHaveCount(32);
}
async function drag(page: Page, from: string, to: string) {
  const a = (await sq(page, from).boundingBox())!,
    b = (await sq(page, to).boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 });
  await page.mouse.up();
}
test("home, setup, local taps, invalid tap preserves selection, drag, undo", async ({
  page,
}) => {
  await local(page);
  await sq(page, "e2").click();
  await expect(sq(page, "e2")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".board .hint")).toHaveCount(2);
  await sq(page, "e5").click();
  await expect(sq(page, "e2")).toHaveAttribute("aria-pressed", "true");
  await sq(page, "e4").click();
  await expect(sq(page, "e4").locator(".piece-slot")).toHaveCount(1);
  await drag(page, "e7", "e5");
  await expect(sq(page, "e5").locator(".piece-slot")).toHaveCount(1);
  await expect(page.locator(".move-row")).toContainText("e4");
  await drag(page, "g1", "g4");
  await expect(sq(page, "g1").locator(".piece-slot")).toHaveCount(1);
  await expect(sq(page, "g4").locator(".piece-slot")).toHaveCount(0);
  await drag(page, "g1", "f3");
  await expect(sq(page, "f3").locator(".piece-slot")).toHaveCount(1);
  await page.getByRole("button", { name: /Annuler/ }).click();
  await expect(sq(page, "g1").locator(".piece-slot")).toHaveCount(1);
  await page.getByRole("button", { name: "Retourner l’échiquier" }).click();
  await expect(page.locator(".board .square").first()).toHaveAttribute(
    "data-square",
    "h1",
  );
  await drag(page, "g1", "f3");
  await expect(sq(page, "f3").locator(".piece-slot")).toHaveCount(1);
});
test("theme and pieces persist; menu resumes the existing game", async ({
  page,
}) => {
  await local(page);
  await sq(page, "e2").click();
  await sq(page, "e4").click();
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Apparence" })
    .click();
  await page.getByRole("button", { name: "Forêt" }).click();
  await page.getByRole("button", { name: "Atelier" }).click();
  await page.getByRole("button", { name: "Terminé" }).click();
  await expect(sq(page, "e4").locator(".piece-slot")).toHaveCount(1);
  await expect(sq(page, "a8")).toHaveCSS(
    "background-color",
    "rgb(231, 231, 211)",
  );
  await expect(sq(page, "e4").locator(".piece")).toHaveCSS(
    "background-image",
    /chess-pieces-atelier\.png/,
  );
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Accueil" })
    .click();
  await expect(
    page.getByRole("button", { name: /Reprendre la partie/ }),
  ).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: /Reprendre la partie/ }).click();
  await expect(sq(page, "e4").locator(".piece-slot")).toHaveCount(1);
  await expect(sq(page, "a8")).toHaveCSS(
    "background-color",
    "rgb(231, 231, 211)",
  );
});
test("one player is computer and responds", async ({ page }) => {
  await page.goto("./");
  await page.getByRole("button", { name: /Un joueur/ }).click();
  await page.getByRole("button", { name: "Facile", exact: true }).click();
  await page.getByRole("button", { name: /Libre/ }).click();
  await page.getByRole("button", { name: /Commencer la partie/ }).click();
  await sq(page, "e2").click();
  await sq(page, "e4").click();
  await expect(page.locator(".move-row").first()).toContainText("e4");
  await expect(
    page.locator(".panel-heading").filter({ hasText: "Historique" }),
  ).toContainText("2 coups", { timeout: 15000 });
});
test("touchscreen taps and finger drag; no horizontal overflow", async ({
  browser,
}) => {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 2,
  });
  const page = await ctx.newPage();
  await local(page);
  await sq(page, "d2").tap();
  await sq(page, "d4").tap();
  await expect(sq(page, "d4").locator(".piece-slot")).toHaveCount(1);
  const a = (await sq(page, "d7").boundingBox())!,
    b = (await sq(page, "d5").boundingBox())!;
  const cdp = await ctx.newCDPSession(page);
  const x = a.x + a.width / 2,
    y = a.y + a.height / 2,
    tx = b.x + b.width / 2,
    ty = b.y + b.height / 2;
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x, y }],
  });
  for (let i = 1; i <= 8; i++)
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: x + ((tx - x) * i) / 8, y: y + ((ty - y) * i) / 8 }],
    });
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await expect(sq(page, "d5").locator(".piece-slot")).toHaveCount(1);
  await expect(sq(page, "d7").locator(".piece-slot")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
  await ctx.close();
});
test("invitation URL opens the multiplayer setup", async ({ page }) => {
  await page.goto("./?room=abcdef123456");
  await expect(
    page.getByRole("heading", { name: "Multijoueur", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("textbox", { name: "Code du salon" }),
  ).toHaveValue("abcdef123456");
});
