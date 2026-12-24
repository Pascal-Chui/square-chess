import { createServer } from "node:http";
import { Readable } from "node:stream";
import { Chess } from "chess.js";
import { createHandler } from "../supabase/functions/square-chess/core.mjs";
import { fileStore } from "./room-store.mjs";

const port = Number(process.env.PORT || 8787);
const store = fileStore(process.env.SQUARE_ROOM_FILE === ":memory:" ? undefined : process.env.SQUARE_ROOM_FILE || "./data/rooms.json");
const handler = createHandler({ Chess, store, onError: e => console.error("Room service:", e.message) });
const server = createServer(async (req,res) => {
  if (req.url === "/health") { res.writeHead(200,{"Content-Type":"application/json"}); res.end('{"ok":true}'); return; }
  if (req.url !== "/api") { res.writeHead(404); res.end(); return; }
  try {
    const request = new Request("http://localhost/api", {
      method: req.method, headers: req.headers,
      ...(req.method === "POST" ? {body:Readable.toWeb(req),duplex:"half"} : {}),
    });
    const response = await handler(request);
    res.writeHead(response.status,Object.fromEntries(response.headers));
    res.end(await response.text());
  } catch { res.writeHead(500); res.end(); }
});
server.requestTimeout = 10000;
server.listen(port, process.env.HOST || "127.0.0.1", () => console.log("Square Chess room API listening on " + port));
