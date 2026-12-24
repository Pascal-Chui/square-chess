// Visible alpha (>32/255) bounds [left, top, right-exclusive, bottom-exclusive].
// Coordinates are global pixels in each 2172 × 724 atlas. Order: K Q B N R P,
// first white then black. Keep the natural difference in height between pieces.
export const spriteBounds = {
  royal: [
    [66, 28, 341, 337], [419, 62, 678, 337],
    [799, 40, 1012, 337], [1148, 49, 1389, 337],
    [1519, 67, 1738, 337], [1888, 72, 2094, 337],
    [67, 389, 342, 699], [420, 424, 678, 699],
    [799, 401, 1012, 699], [1148, 412, 1389, 699],
    [1520, 430, 1740, 699], [1888, 435, 2096, 699],
  ],
  atelier: [
    [111, 15, 348, 338], [440, 28, 716, 338],
    [803, 15, 1037, 338], [1123, 29, 1386, 338],
    [1484, 56, 1726, 338], [1830, 58, 2056, 338],
    [107, 370, 353, 707], [440, 385, 716, 707],
    [801, 370, 1040, 707], [1123, 388, 1386, 707],
    [1480, 416, 1729, 707], [1826, 419, 2065, 707],
  ],
} as const;
export const tile = 362;
export const spriteTypes = ["k", "q", "b", "n", "r", "p"] as const;

// CSS background-position percentages refer to (container - image), so the
// denominator is the atlas dimension minus one tile. Shift the actual visible
// artwork to the exact centre of the square, with no resampling of the atlas.
export function centeredSprite(bounds: readonly number[]) {
  const [l, t, r, b] = bounds;
  return {
    x: (((l + r) / 2 - tile / 2) / (tile * 5)) * 100,
    y: (((t + b) / 2 - tile / 2) / tile) * 100,
  };
}
