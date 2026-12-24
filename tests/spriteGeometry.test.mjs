import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PNG } from "pngjs";
import { spriteBounds, centeredSprite, tile } from "../src/spriteGeometry.ts";

for (const [name, file] of [
  ["royal", "chess-pieces.png"],
  ["atelier", "chess-pieces-atelier.png"],
]) {
  test(`${name}: every visible piece is centered, within the square, no neighbour leaks`, () => {
    const png = PNG.sync.read(readFileSync(new URL("../public/assets/" + file, import.meta.url)));
    assert.equal(png.width, 6 * tile);
    assert.equal(png.height, 2 * tile);
    const bounds = spriteBounds[name];
    for (let i = 0; i < 12; i++) {
      const sx = (i % 6) * tile, sy = Math.floor(i / 6) * tile;
      let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
      for (let y = sy; y < sy + tile; y++)
        for (let x = sx; x < sx + tile; x++) {
          if (png.data[(y * png.width + x) * 4 + 3] <= 32) continue;
          l = Math.min(l, x); t = Math.min(t, y);
          r = Math.max(r, x + 1); b = Math.max(b, y + 1);
        }
      assert.deepEqual([l, t, r, b], bounds[i]);
      const { x, y } = centeredSprite(bounds[i]);
      const originX = x / 100 * (png.width - tile);
      const originY = y / 100 * (png.height - tile);
      assert.ok(Math.abs((l + r) / 2 - originX - tile / 2) < 1e-6);
      assert.ok(Math.abs((t + b) / 2 - originY - tile / 2) < 1e-6);
      assert.ok(l - originX >= 10 && t - originY >= 10);
      assert.ok(originX + tile - r >= 10 && originY + tile - b >= 10);
      for (let j = 0; j < 12; j++) {
        if (i === j) continue;
        const [nl, nt, nr, nb] = bounds[j];
        assert.ok(nr <= originX || nl >= originX + tile || nb <= originY || nt >= originY + tile,
          `${name} piece ${i} overlaps adjacent sprite ${j}`);
      }
    }
  });
}
