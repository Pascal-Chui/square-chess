import { test, expect, type Locator } from "@playwright/test";

async function expectTextKey(button: Locator) {
  await expect(button).toBeVisible();
  await expect(button.locator("svg")).toHaveCount(0);
  expect(await button.evaluate(el => getComputedStyle(el).boxShadow)).not.toBe("none");
}

test("text actions have physical key relief, compress on press, and preserve game controls", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("./");
  const local = page.getByRole("button", { name: /Deux joueurs/ });
  await expectTextKey(local);
  const box = (await local.boundingBox())!;
  const rest = await local.evaluate(el => getComputedStyle(el).boxShadow);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await expect.poll(() => local.evaluate(el => getComputedStyle(el).transform)).toBe("matrix(1, 0, 0, 1, 0, 2)");
  expect(await local.evaluate(el => getComputedStyle(el).boxShadow)).not.toBe(rest);
  await page.mouse.up();
  await expect(page.getByRole("heading", { name: "Deux joueurs", exact: true })).toBeVisible();
  const libre = page.getByRole("button", { name: /Libre/ });
  await libre.click();
  await expect(libre).toHaveAttribute("aria-pressed", "true");
  const start = page.getByRole("button", { name: /Commencer la partie/ });
  await expectTextKey(start);
  await start.click();
  await page.locator('[data-square="e2"]').click();
  await page.locator('[data-square="e4"]').click();
  await expectTextKey(page.getByRole("button", { name: "Nouvelle partie", exact: true }));
  const resign = page.getByRole("button", { name: "Abandonner", exact: true });
  await expectTextKey(resign);
  await resign.click();
  const dialog = page.getByRole("dialog", { name: "Abandonner la partie" });
  await expect(dialog).toBeVisible();
  await expectTextKey(dialog.getByRole("button", { name: "Abandonner", exact: true }));
  await dialog.getByRole("button", { name: "Continuer", exact: true }).click();
  await expect(page.locator('[data-square="e4"] .piece-slot')).toHaveCount(1);
  // Genuine move-navigation arrows are still available.
  const previous = page.getByRole("button", { name: "Coup précédent" });
  await expect(previous.locator("svg")).toHaveCount(1);
  await previous.click();
  await expect(page.locator('[data-square="e2"] .piece-slot')).toHaveCount(1);
  await page.getByRole("button", { name: "Coup suivant" }).click();
  await expect(page.locator('[data-square="e4"] .piece-slot')).toHaveCount(1);
});

test("phone appearance preview precedes choices, and the buttons remain touch-operable", async ({ browser }) => {
  for (const width of [320, 390]) {
    const context = await browser.newContext({ viewport: { width, height: 844 }, hasTouch: true, isMobile: true });
    try {
      const page = await context.newPage();
      await page.goto("./");
      await page.getByRole("navigation", { name: "Navigation principale" }).getByRole("button", { name: "Réglages" }).tap();
      const preview = page.locator(".appearance-preview");
      const themes = page.locator(".theme-grid");
      await expect(preview).toBeVisible();
      const p = (await preview.boundingBox())!, t = (await themes.boundingBox())!;
      expect(p.y + p.height).toBeLessThan(t.y);
      const forest = page.getByRole("button", { name: "Forêt", exact: true });
      await expectTextKey(forest);
      await forest.tap();
      await expect(forest).toHaveAttribute("aria-pressed", "true");
      await expect(page.locator(".preview-caption")).toContainText("Forêt");
      await expect(page.getByRole("button", { name: "Terminé", exact: true })).toHaveCount(0);
      await page.getByRole("button", { name: "Jeu", exact: true }).tap();
      await expect(page.getByRole("region", { name: "Premoves" })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      await page.getByRole("navigation", { name: "Navigation principale" }).getByRole("button", { name: "Accueil", exact: true }).tap();
      await page.getByRole("button", { name: /Un joueur/ }).tap();
      await expectTextKey(page.getByRole("button", { name: /Commencer la partie/ }));
      await page.getByRole("button", { name: /Libre/ }).tap();
      await page.getByRole("button", { name: /Commencer la partie/ }).tap();
      await expect(page.locator(".board")).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    } finally {
      await context.close();
    }
  }
});
