import {test,expect,type Page} from "@playwright/test";
const modeNames=[/Un joueur/,/Deux joueurs/,/Multijoueur/];
const nav=(p:Page)=>p.getByRole("navigation",{name:"Navigation principale"});
async function assertArt(p:Page,mobile:boolean) {
  const art=p.locator(".home-scene img");
  await expect(art).toHaveAttribute("alt","");
  await expect.poll(()=>art.evaluate((image:HTMLImageElement)=>image.complete&&image.naturalWidth>0)).toBe(true);
  expect(await art.evaluate((image:HTMLImageElement)=>image.currentSrc)).toMatch(mobile?/home-scene-mobile\.webp$/:/home-scene\.webp$/);
  await expect(p.locator(".home-scene")).toHaveAttribute("aria-hidden","true");
}
async function assertModes(p:Page,w:number,h:number,fixedNav:boolean) {
  await expect(p.getByRole("heading",{name:"À vous de jouer."})).toBeVisible();
  const n=(await nav(p).boundingBox())!;
  // Desktop reserves the native vertical scrollbar gutter on every screen.
  // The shell must fill all usable width and never overflow horizontally.
  const layout=await p.evaluate(()=>({scroll:document.documentElement.scrollWidth,shell:document.querySelector(".shell")!.getBoundingClientRect().width}));
  expect(layout.scroll).toBeLessThanOrEqual(w);
  expect(w-layout.scroll).toBeLessThanOrEqual(20);
  expect(layout.shell).toBeCloseTo(layout.scroll,0);
  for(const name of modeNames){
    const button=p.getByRole("button",{name});
    await expect(button).toBeVisible();
    const r=(await button.boundingBox())!;
    expect(r.height).toBeGreaterThanOrEqual(44);
    expect(r.x).toBeGreaterThanOrEqual(0);
    expect(r.x+r.width).toBeLessThanOrEqual(w);
    expect(r.y+r.height).toBeLessThanOrEqual(fixedNav?n.y:h);
  }
  await expect(nav(p).getByRole("button",{name:"Accueil",exact:true})).toHaveAttribute("aria-current","page");
}
test("desktop cinematic menu uses real interactive controls and an original decorative asset",async({page})=>{
  await page.setViewportSize({width:1440,height:900});await page.goto("./");
  await assertArt(page,false);await assertModes(page,1440,900,false);
  const bot=page.getByRole("button",{name:/Un joueur/});
  await bot.focus();await page.keyboard.press("Enter");
  await expect(page.getByRole("heading",{name:"Un joueur",exact:true})).toBeVisible();
  await expect(page.locator(".home-scene")).toHaveCount(0);
  await page.goBack();await assertArt(page,false);
  await page.getByRole("button",{name:/Multijoueur/}).click();
  await expect(page.getByRole("button",{name:"Créer un salon privé"})).toBeVisible();
});
test("mobile and tablet layouts use the portrait crop; modes remain reachable and the game resumes intact",async({browser})=>{
  for(const [width,height] of [[320,700],[390,844],[430,932],[768,1024]]){
    const c=await browser.newContext({viewport:{width,height},hasTouch:true,isMobile:width<500});
    try{
      const p=await c.newPage();await p.goto("./");
      await assertArt(p,true);await assertModes(p,width,height,width<=700);
      await p.getByRole("button",{name:/Deux joueurs/}).tap();
      await p.getByRole("button",{name:/Libre/}).tap();
      await p.getByRole("button",{name:/Commencer la partie/}).tap();
      await p.locator('[data-square="e2"]').tap();await p.locator('[data-square="e4"]').tap();
      await nav(p).getByRole("button",{name:"Accueil",exact:true}).tap();
      await assertArt(p,true);
      await expect(p.getByRole("button",{name:/Reprendre la partie/})).toBeVisible();
      await p.getByRole("button",{name:/Reprendre la partie/}).tap();
      await expect(p.locator('[data-square="e4"] .piece-slot')).toHaveCount(1);
      await expect(p.locator(".panel-heading").filter({hasText:"Historique"})).toContainText("1 coup");
    }finally{await c.close();}
  }
});
test("cached home illustration and mode buttons work during an offline session",async({page,context})=>{
  await page.goto("./");await assertArt(page,false);
  await page.evaluate(async()=>{await navigator.serviceWorker.ready;});
  await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);
  const imageUrl=await page.locator(".home-scene img").evaluate((image:HTMLImageElement)=>image.currentSrc);
  // The existing PWA's cold offline reload is not reliable in headless Chromium
  // (also reproduced against unmodified v0.5.3). Verify the new static assets
  // and real in-session navigation independently of that baseline limitation.
  expect(await page.evaluate(async()=>!!await caches.match("./assets/home-scene-mobile.webp"))).toBe(true);
  await context.setOffline(true);
  expect(await page.evaluate(async url=>(await fetch(url)).ok,imageUrl)).toBe(true);
  await page.getByRole("button",{name:/Deux joueurs/}).click();
  await expect(page.getByRole("heading",{name:"Deux joueurs",exact:true})).toBeVisible();
  await nav(page).getByRole("button",{name:"Accueil",exact:true}).click();
  await assertArt(page,false);
  await context.setOffline(false);
});

test("a failed artwork request never blocks the menu",async({browser})=>{
  const c=await browser.newContext({serviceWorkers:"block"});
  try{
    await c.route("**/home-scene*.webp",route=>route.abort());
    const p=await c.newPage();await p.goto("./");
    await expect.poll(()=>p.locator(".home-scene img").evaluate((img:HTMLImageElement)=>img.complete&&img.naturalWidth===0)).toBe(true);
    await p.getByRole("button",{name:/Deux joueurs/}).click();
    await expect(p.getByRole("heading",{name:"Deux joueurs",exact:true})).toBeVisible();
  }finally{await c.close();}
});


test("cold mobile start never flashes fallback copy while the React bundle is delayed",async({browser})=>{
  const c=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,serviceWorkers:"block"});
  let release=()=>{};
  const gate=new Promise<void>(resolve=>{release=resolve;});
  try{
    let intercepted=false;
    await c.route(/\/assets\/index-[^/]+\.js$/,async route=>{
      intercepted=true;
      await gate;
      await route.continue();
    });
    const p=await c.newPage();
    await p.goto("./",{waitUntil:"commit"});
    await expect.poll(()=>intercepted).toBe(true);
    await expect(p.locator("#root")).toBeAttached();
    await expect(p.locator("#root")).toBeEmpty();
    await expect(p.locator(".seo-intro")).toHaveCount(0);
    expect(await p.evaluate(()=>getComputedStyle(document.documentElement).backgroundColor)).toBe("rgb(16, 25, 35)");
    release();
    await expect(p.getByRole("heading",{name:"À vous de jouer."})).toBeVisible();
    await expect(p.getByRole("button",{name:/Deux joueurs/})).toBeVisible();
  }finally{release();await c.close();}
});

test("JavaScript disabled still exposes the accessible fallback and instructions",async({browser})=>{
  const c=await browser.newContext({javaScriptEnabled:false,viewport:{width:390,height:844}});
  try{
    const p=await c.newPage();await p.goto("./");
    await expect(p.getByRole("heading",{name:"Square Chess",exact:true})).toBeVisible();
    await expect(p.getByText(/Activez-le dans votre navigateur pour jouer/)).toBeVisible();
    await expect(p.locator("#root")).toBeEmpty();
  }finally{await c.close();}
});
