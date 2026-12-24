import { readdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
const files = (await readdir("dist", { recursive: true, withFileTypes: true }))
  .filter((d) => d.isFile())
  .map((d) => d.parentPath.replace(/^dist\/?/, "") + "/" + d.name)
  .map((x) => x.replace(/^\//, ""))
  .sort();
const h = createHash("sha256");
for (const f of files) h.update(await readFile("dist/" + f));
await writeFile(
  "dist/sw.js",
  `const CACHE='square-chess-${h.digest("hex").slice(0, 12)}';const FILES=${JSON.stringify(["./", ...files.map((f) => "./" + f)])};self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting())));self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('square-chess-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||!e.request.url.startsWith(self.registration.scope))return;e.respondWith(fetch(e.request).then(r=>{if(r.ok){const copy=r.clone();caches.open(CACHE).then(c=>c.put(e.request,copy));}return r;}).catch(async()=>await caches.match(e.request)|| (e.request.mode==='navigate'?await caches.match('./index.html'):Response.error())));});`,
);
