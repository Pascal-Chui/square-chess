import { test, expect, type Page } from "@playwright/test";

const nav = (p: Page, name: string) => p.getByRole("navigation", { name: "Navigation principale" }).getByRole("button", { name, exact: true });
const rect = (p: Page, selector: string) => p.locator(selector).evaluate(el => {
  const r = el.getBoundingClientRect();
  return { x: r.x, y: r.y, width: r.width, height: r.height };
});
type Rect = Awaited<ReturnType<typeof rect>>;

function sameRect(actual: Rect, expected: Rect) {
  for (const key of ["x", "y", "width", "height"] as const) {
    expect(actual[key], key).toBeCloseTo(expected[key], 0);
  }
}

async function frame(p: Page) {
  return Promise.all([".app-frame > header", ".brand", ".header-nav", ...[1,2,3].map(i => ".header-nav button:nth-of-type(" + i + ")")].map(s => rect(p,s)));
}
async function assertFrame(p: Page, expected: Rect[], left: number, content: string) {
  const actual = await frame(p);
  actual.forEach((r,i) => sameRect(r,expected[i]));
  expect((await rect(p,content)).x).toBeCloseTo(left,0);
  const dimensions = await p.evaluate(() => ({ scroll: document.documentElement.scrollWidth, viewport: innerWidth, shell: document.querySelector(".shell")!.getBoundingClientRect().width }));
  expect(dimensions.scroll).toBeLessThanOrEqual(dimensions.viewport);
  expect(dimensions.shell).toBeCloseTo(dimensions.scroll,0);
}

async function checkSettings(p: Page, expected: Rect[], left: number) {
  await nav(p,"Réglages").click();
  await assertFrame(p,expected,left,".settings-heading");
  const heading=await rect(p,".settings-heading"), tabs=await rect(p,".settings-tabs");
  for(const tab of ["Jeu","Application","Apparence","Jeu"]){
    await p.getByRole("button",{name:tab,exact:true}).click();
    await expect(p.getByRole("button",{name:tab,exact:true})).toHaveAttribute("aria-pressed","true");
    await assertFrame(p,expected,left,".settings-heading");
    sameRect(await rect(p,".settings-heading"),heading);
    sameRect(await rect(p,".settings-tabs"),tabs);
    await expect(p.getByRole("button",{name:"Terminé",exact:true})).toHaveCount(0);
  }
}

test("the home chrome and left guide remain exactly aligned on desktop and portrait tablet",async({browser})=>{
  test.setTimeout(60000);
  for(const [width,height] of [[1920,959],[1440,900],[1024,768],[768,1024]]){
    const p=await browser.newPage({viewport:{width,height},hasTouch:width===768});
    try{
      await p.goto("./");
      const home=await frame(p), left=(await rect(p,".home-options")).x;
      await p.getByRole("button",{name:/Deux joueurs/}).click();
      await assertFrame(p,home,left,".setup-card");
      await p.getByRole("button",{name:/Libre/}).click();
      await p.getByRole("button",{name:/Commencer la partie/}).click();
      await assertFrame(p,home,left,".game-area");
      await p.locator('[data-square="e2"]').click();
      await p.locator('[data-square="e4"]').click();
      await checkSettings(p,home,left);
      await nav(p,"Partie").click();
      await p.locator(".history-current button").click();
      await assertFrame(p,home,left,".game-area");
      await expect(p.locator('[data-square="e4"] .piece-slot')).toHaveCount(1);
      await nav(p,"Accueil").click();
      await assertFrame(p,home,left,".home-options");
      await p.getByRole("button",{name:/Multijoueur/}).click();
      await assertFrame(p,home,left,".setup-card");
    }finally{await p.close();}
  }
});

test("phone chrome stays fixed for every screen and when scrolling to game actions",async({browser})=>{
  test.setTimeout(60000);
  for(const [width,height] of [[320,700],[390,844],[430,932],[600,900]]){
    const c=await browser.newContext({viewport:{width,height},hasTouch:true,isMobile:true});
    try{
      const p=await c.newPage();
      await p.goto("./");
      const home=await frame(p), left=(await rect(p,".home-options")).x;
      await p.getByRole("button",{name:/Deux joueurs/}).tap();
      await assertFrame(p,home,left,".setup-card");
      await p.getByRole("button",{name:/Libre/}).tap();
      await p.getByRole("button",{name:/Commencer la partie/}).tap();
      await assertFrame(p,home,left,".game-area");
      expect((await rect(p,".board")).width).toBeGreaterThanOrEqual(width-12);
      await p.getByRole("button",{name:"Actions",exact:true}).tap();
      await expect(p.getByRole("region",{name:"Actions de partie"})).toBeInViewport();
      const afterScroll=await frame(p);
      afterScroll.forEach((r,i)=>sameRect(r,home[i]));
      await checkSettings(p,home,left);
      await nav(p,"Partie").tap();
      await p.locator(".history-current button").tap();
      await assertFrame(p,home,left,".game-area");
    }finally{await c.close();}
  }
});
