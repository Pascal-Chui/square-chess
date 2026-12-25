import { test, expect, type Page } from "@playwright/test";
const square = (page:Page,s:string)=>page.locator('[data-square="'+s+'"]');
async function move(page:Page,from:string,to:string) {
  await square(page,from).click(); await square(page,to).click();
  await expect(square(page,to).locator(".piece-slot")).toHaveCount(1);
}
async function room(page:Page, mins = "3 min") {
  await page.goto("./");
  await page.getByRole("button",{name:/Multijoueur/}).click();
  await page.getByRole("button",{name:new RegExp(mins)}).click();
  await page.getByRole("button",{name:"Créer un salon privé"}).click();
  await expect(page.locator(".online-card").getByText("En attente d’un ami",{exact:true})).toBeVisible();
  return (await page.locator(".room-code").innerText()).trim();
}
async function joinRoom(page:Page, code:string) {
  await page.goto("./?room="+code);
  await page.getByRole("button",{name:"Rejoindre",exact:true}).click();
  await expect(page.getByText("Partie synchronisée",{exact:true})).toBeVisible();
}
const seconds = async(page:Page,index:number)=>{
  const text=await page.locator(".player .clock").nth(index).innerText();
  const [m,s]=text.split(":").map(Number);return m*60+s;
};
test("two independent browsers synchronize, continue with a closed tab, then reconnect to the same seat",async({browser})=>{
  const h=await browser.newContext(), guest=await browser.newContext();
  let a=await h.newPage(); const b=await guest.newPage();
  const code=await room(a);
  expect(code).toMatch(/^s-[a-f0-9]{20}$/);
  await joinRoom(b,code);
  await expect(a.getByText("Partie synchronisée",{exact:true})).toBeVisible();
  await expect(a.getByRole("button",{name:"Évaluation Stockfish"})).toHaveCount(0);
  await expect(b.locator(".board .square").first()).toHaveAttribute("data-square","h1");
  await move(a,"e2","e4");
  await expect(square(b,"e4").locator(".piece-slot")).toHaveCount(1);
  await b.getByRole("button",{name:"Réglages",exact:true}).click();
  const before=await seconds(a,0);
  await expect.poll(()=>seconds(a,0),{timeout:5000}).toBeLessThan(before);
  await b.getByRole("navigation",{name:"Navigation principale"}).getByRole("button",{name:"Partie",exact:true}).click();
  await b.locator(".history-current button").click();
  await move(b,"e7","e5");
  await expect(square(a,"e5").locator(".piece-slot")).toHaveCount(1);
  const timeBefore=await seconds(b,0);
  await a.close();
  // White is still on the move, so the server clock must keep advancing.
  await expect.poll(()=>seconds(b,0),{timeout:5000}).toBeLessThan(timeBefore);
  a=await h.newPage();
  await a.goto("./");
  await a.getByRole("button",{name:/Reprendre la partie/}).click();
  await expect(a.getByText("Partie synchronisée",{exact:true})).toBeVisible();
  await expect(square(a,"e4").locator(".piece-slot")).toHaveCount(1);
  await expect(square(a,"e5").locator(".piece-slot")).toHaveCount(1);
  expect(await seconds(a,1)).toBeLessThan(timeBefore);
  await move(a,"g1","f3");
  await expect(square(b,"f3").locator(".piece-slot")).toHaveCount(1);
  await b.getByRole("button",{name:"Abandonner",exact:true}).click();
  await b.getByRole("dialog").getByRole("button",{name:"Abandonner",exact:true}).click();
  await expect(a.getByText("Les Blancs gagnent — abandon",{exact:true})).toBeVisible();
  await h.close(); await guest.close();
});
test("draw negotiation and full-room rejection in separate browser sessions",async({browser})=>{
  const h=await browser.newContext(),guest=await browser.newContext(),stranger=await browser.newContext();
  const a=await h.newPage(),b=await guest.newPage(),c=await stranger.newPage();
  const code=await room(a,"Libre");
  await joinRoom(b,code);
  await expect(a.getByText("Partie synchronisée",{exact:true})).toBeVisible();
  await c.goto("./?room="+code);
  await c.getByRole("button",{name:"Rejoindre",exact:true}).click();
  await expect(c.getByText("Ce salon n’est plus disponible.",{exact:true}).first()).toBeVisible();
  await a.getByRole("button",{name:"Proposer la nulle",exact:true}).click();
  await expect(b.getByText("Votre ami propose la nulle.")).toBeVisible();
  await b.getByRole("button",{name:"Refuser",exact:true}).click();
  await expect(a.getByRole("button",{name:"Proposer la nulle",exact:true})).toBeEnabled();
  await b.getByRole("button",{name:"Proposer la nulle",exact:true}).click();
  await expect(a.getByText("Votre ami propose la nulle.")).toBeVisible();
  await a.getByRole("button",{name:"Accepter",exact:true}).click();
  await expect(b.getByText("Partie nulle — accord mutuel",{exact:true})).toBeVisible();
  await h.close(); await guest.close(); await stranger.close();
});
test("temporary network loss automatically resynchronizes the intervening legal move",async({browser})=>{
  const h=await browser.newContext(),guest=await browser.newContext();
  const a=await h.newPage(),b=await guest.newPage();
  const code=await room(a,"Libre"); await joinRoom(b,code);
  await expect(a.getByText("Partie synchronisée",{exact:true})).toBeVisible();
  await guest.route("http://127.0.0.1:8787/api",route=>route.abort("internetdisconnected"));
  await expect(b.getByText("Connexion interrompue · reconnexion automatique",{exact:true}).first()).toBeVisible({timeout:5000});
  await move(a,"d2","d4");
  await guest.unroute("http://127.0.0.1:8787/api");
  await expect(b.getByText("Partie synchronisée",{exact:true})).toBeVisible({timeout:10000});
  await expect(square(b,"d4").locator(".piece-slot")).toHaveCount(1);
  await move(b,"d7","d5");
  await expect(square(a,"d5").locator(".piece-slot")).toHaveCount(1);
  await h.close(); await guest.close();
});
test("closing a finished online room restores the existing local game",async({browser})=>{
  const h=await browser.newContext(),guest=await browser.newContext();
  const a=await h.newPage(),b=await guest.newPage();
  await a.goto("./");
  await a.getByRole("button",{name:/Deux joueurs/}).click();
  await a.getByRole("button",{name:/Libre/}).click();
  await a.getByRole("button",{name:/Commencer la partie/}).click();
  await move(a,"e2","e4");
  const code=await room(a,"Libre"); await joinRoom(b,code);
  await expect(a.getByText("Partie synchronisée",{exact:true})).toBeVisible();
  await b.getByRole("button",{name:"Abandonner",exact:true}).click();
  await b.getByRole("dialog").getByRole("button",{name:"Abandonner",exact:true}).click();
  await expect(a.getByText("Les Blancs gagnent — abandon",{exact:true})).toBeVisible();
  await a.getByRole("button",{name:"Quitter le salon"}).click();
  await a.getByRole("button",{name:/Reprendre la partie/}).click();
  await expect(a.getByRole("heading",{name:"Deux joueurs"})).toBeVisible();
  await expect(square(a,"e4").locator(".piece-slot")).toHaveCount(1);
  await h.close(); await guest.close();
});
