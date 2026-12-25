import { test, expect, type Locator, type Page } from "@playwright/test";

const square = (page: Page, name: string) => page.locator('[data-square="' + name + '"]');
const nav = (page: Page, name: string) => page.getByRole("navigation", { name: "Navigation principale" }).getByRole("button", { name, exact: true });

async function expectMatte(button: Locator) {
  const style = await button.evaluate(el => {
    const css = getComputedStyle(el);
    return { image: css.backgroundImage, durations: css.transitionDuration.split(",").map(v => parseFloat(v)), touchAction: css.touchAction };
  });
  expect(style.image).toBe("none");
  expect(style.durations.every(v => v === 0)).toBe(true);
  expect(style.touchAction).toBe("manipulation");
}

async function local(page: Page) {
  await page.goto("./");
  await page.getByRole("button", { name: /Deux joueurs/ }).click();
  await page.getByRole("button", { name: /Libre/ }).click();
  await page.getByRole("button", { name: /Commencer la partie/ }).click();
}

test("flat selected states update immediately without colour or shadow transitions", async ({ page }) => {
  await page.goto("./");
  await expectMatte(nav(page, "Accueil"));
  await page.getByRole("button", { name: /Un joueur/ }).click();
  for (const level of ["Expert", "Facile", "Découverte", "Avancé"]) {
    const button = page.getByRole("button", { name: level, exact: true });
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "true");
    await expectMatte(button);
    expect(await button.evaluate(el => getComputedStyle(el).borderColor)).toBe("rgb(210, 187, 137)");
  }
  await expectMatte(page.getByRole("button", { name: /Commencer la partie/ }));
  await nav(page, "Réglages").click();
  await expectMatte(nav(page, "Réglages"));
  await page.getByRole("button", { name: "Forêt", exact: true }).click();
  await expectMatte(page.getByRole("button", { name: "Forêt", exact: true }));
  await page.getByRole("button", { name: "Jeu", exact: true }).click();
  await expectMatte(page.getByRole("button", { name: "Jeu", exact: true }));
  const toggle = page.getByLabel("Animation des coups");
  await toggle.uncheck();
  expect(await toggle.evaluate(el => getComputedStyle(el, "::after").transitionDuration)).toBe("0s");
  await toggle.check();
});

test("piece slides use 55 ms, untouched pieces are not rebuilt, and resuming does not replay a move", async ({ page }) => {
  await local(page);
  const unchanged = await square(page, "a1").locator(".piece-slot").elementHandle();
  await square(page, "e2").click();
  await expect(square(page, "e2")).toHaveAttribute("aria-pressed", "true");
  await square(page, "e4").click();
  const destination = square(page, "e4").locator(".piece-arrival");
  await expect(destination).toHaveCount(1);
  expect(await destination.evaluate(el => getComputedStyle(el).animationDuration)).toBe("0.055s");
  expect(await unchanged!.evaluate(el => el.isConnected)).toBe(true);
  await nav(page, "Accueil").click();
  await page.getByRole("button", { name: /Reprendre la partie/ }).click();
  await expect(square(page, "e4").locator(".piece-slot")).toHaveCount(1);
  await expect(page.locator(".piece-arrival")).toHaveCount(0);
  await square(page, "e7").click();
  await square(page, "e5").click();
  await expect(square(page, "e5").locator(".piece-arrival")).toHaveCount(1);
});

test("a fast release without an intermediate pointermove still validates the drop", async ({ page }) => {
  await local(page);
  const cdp = await page.context().newCDPSession(page);
  async function quickDrop(from: string, to: string) {
    const a = (await square(page, from).boundingBox())!;
    const b = (await square(page, to).boundingBox())!;
    const start = { x: a.x + a.width / 2, y: a.y + a.height / 2 };
    const end = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", ...start, button: "left", buttons: 1, clickCount: 1 });
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", ...end, button: "left", buttons: 0, clickCount: 1 });
  }
  try {
    await quickDrop("e2", "e5"); // illegal: not even a very quick gesture bypasses validation
    await expect(square(page, "e2").locator(".piece-slot")).toHaveCount(1);
    await expect(square(page, "e5").locator(".piece-slot")).toHaveCount(0);
    await quickDrop("e2", "e4"); // legal
    await expect(square(page, "e4").locator(".piece-slot")).toHaveCount(1);
    await expect(page.locator(".piece-arrival")).toHaveCount(0);
    await expect(page.locator(".panel-heading").filter({ hasText: "Historique" })).toContainText("1 coup");
  } finally { await cdp.detach(); }
});

test("mobile quick navigation scrolls directly; selected controls remain matte on touch", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  try {
    const page = await context.newPage();
    await page.goto("./");
    await page.getByRole("button", { name: /Deux joueurs/ }).tap();
    const choice = page.getByRole("button", { name: /Libre/ });
    await choice.tap();
    await expectMatte(choice);
    await page.getByRole("button", { name: /Commencer la partie/ }).tap();
    await square(page, "e2").tap();
    await expect(square(page, "e2")).toHaveAttribute("aria-pressed", "true");
    await square(page, "e4").tap();
    await expect(square(page, "e4").locator(".piece-slot")).toHaveCount(1);
    await page.getByRole("button", { name: "Actions", exact: true }).tap();
    // At the first frame after the click, the target is already visible.
    const visible = await page.locator("#game-actions").evaluate(el => new Promise<boolean>(resolve => requestAnimationFrame(() => {
      const rect = el.getBoundingClientRect();
      resolve(rect.top < window.innerHeight && rect.bottom > 0);
    })));
    expect(visible).toBe(true);
    await expect(page.getByRole("button", { name: "Abandonner", exact: true })).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  } finally { await context.close(); }
});
