// Ship only Stockfish 19's small, single-threaded WebAssembly build, unmodified.
// This needs neither cross-origin isolation nor a remote chess service.
import { mkdir, copyFile, writeFile } from "node:fs/promises";
const root = new URL("../node_modules/stockfish/", import.meta.url);
const out = new URL("../public/engine/", import.meta.url);
await mkdir(out, { recursive: true });
for (const file of ["stockfish-19-lite-single.js", "stockfish-19-lite-single.wasm"])
  await copyFile(new URL("bin/" + file, root), new URL(file, out));
await copyFile(new URL("Copying.txt", root), new URL("Copying.txt", out));
await writeFile(new URL("SOURCE.txt", out), `Stockfish 19 Lite WASM — Stockfish developers / Stockfish.js (Nathan Rugg).
Unmodified engine, stockfish npm package version 19.0.2.
License: GNU GPL version 3. See Copying.txt beside the engine.

Complete corresponding source, authors, build instructions and release:
https://github.com/nmrugg/stockfish.js/tree/v19.0.2
https://github.com/nmrugg/stockfish.js/archive/refs/tags/v19.0.2.tar.gz
https://github.com/nmrugg/stockfish.js/releases/tag/v19.0.2

Square Chess communicates with this independent worker using the UCI protocol.
`);
