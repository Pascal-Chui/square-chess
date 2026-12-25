import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
const config = await readFile(new URL("../vite.config.ts", import.meta.url), "utf8");

test("index.html déclare le français, un titre et une description utiles", () => {
  assert.match(html, /<html lang="fr">/);
  const title = html.match(/<title>([^<]+)<\/title>/)?.[1] ?? "";
  assert.ok(title.length > 30 && title.length <= 70, `titre de ${title.length} caractères`);
  const description = html.match(/name="description"\s+content="([^"]+)"/)?.[1] ?? "";
  assert.ok(description.length >= 100 && description.length <= 160, `description de ${description.length} caractères`);
});

test("index.html porte les balises d'aperçu de lien et l'adresse canonique", () => {
  for (const tag of [
    'rel="canonical" href="%SITE_URL%"',
    'property="og:title"',
    'property="og:description"',
    'property="og:url" content="%SITE_URL%"',
    'property="og:image" content="%SITE_URL%assets/og-image.png"',
    'name="twitter:card" content="summary_large_image"',
    'name="twitter:image" content="%SITE_URL%assets/og-image.png"',
  ]) assert.ok(html.includes(tag), tag);
});

test("la racine React est vide avant démarrage et le secours est réservé à noscript", () => {
  const root = html.match(/<div id="root">([\s\S]*?)<\/div>/)?.[1];
  assert.equal(root?.trim(), "");
  const fallback = html.match(/<noscript>([\s\S]*?)<\/noscript>/)?.[1] ?? "";
  assert.match(fallback, /<h1>Square Chess<\/h1>/);
  assert.match(fallback, /Activez-le dans votre navigateur pour jouer/);
  assert.ok(fallback.replace(/<[^>]+>/g, " ").split(/\s+/).filter(Boolean).length > 60);
  assert.match(html, /html\s*\{\s*background:\s*#101923/);
});

test("l'adresse publique est définie à un seul endroit, avec une barre oblique finale", () => {
  const url = config.match(/export const SITE_URL = "([^"]+)"/)?.[1];
  assert.ok(url && url.startsWith("https://") && url.endsWith("/"), String(url));
  assert.ok(!html.includes("github.io"), "aucune adresse en dur dans index.html");
});
