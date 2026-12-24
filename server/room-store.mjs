import { readFileSync, writeFileSync, renameSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

export function fileStore(file) {
  let rooms = new Map();
  if (file) {
    try { rooms = new Map(JSON.parse(readFileSync(file,"utf8"))); }
    catch (e) { if (e.code !== "ENOENT") throw e; }
    mkdirSync(dirname(file), { recursive: true });
  }
  const save = next => {
    if (file) {
      const tmp = file + ".tmp";
      writeFileSync(tmp,JSON.stringify([...next]),{ mode:0o600 });
      renameSync(tmp,file);
    }
    rooms = next;
  };
  return {
    async get(code) { return rooms.has(code) ? structuredClone(rooms.get(code)) : null; },
    async create(row) {
      if (rooms.has(row.code)) return false;
      const next = new Map(rooms);
      for (const [code,room] of next) if (Date.parse(room.expires_at) <= Date.now()) next.delete(code);
      if (next.size >= 10000) throw new Error("room capacity");
      next.set(row.code,structuredClone(row)); save(next); return true;
    },
    async compareAndSwap(row,version) {
      if (rooms.get(row.code)?.version !== version) return false;
      const next = new Map(rooms); next.set(row.code,structuredClone(row)); save(next); return true;
    },
  };
}
