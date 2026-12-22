/**
 * Tests for pixel-avatar.ts's pattern generator: stable, mirrored, never empty or solid, varied.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { pixelPattern } from "./pixel-avatar";

const seeds = Array.from({ length: 500 }, (_, i) => `person-${i}`);

test("the same seed always gives the same avatar", () => {
  assert.deepEqual(pixelPattern("kai"), pixelPattern("kai"));
});

test("every pattern is 5×5, mirrored left to right, with a hue in range", () => {
  for (const seed of seeds) {
    const { cells, hue } = pixelPattern(seed);
    assert.equal(cells.length, 25, seed);
    for (let row = 0; row < 5; row++)
      for (let col = 0; col < 2; col++) assert.equal(cells[row * 5 + col], cells[row * 5 + 4 - col], seed);
    assert.ok(Number.isInteger(hue) && hue >= 0 && hue < 360, seed);
  }
});

test("no pattern is near-empty or a solid block", () => {
  for (const seed of [...seeds, "", "a", "Kai", "kai2"]) {
    const { cells } = pixelPattern(seed);
    const source = cells.filter((_, i) => i % 5 < 3).filter(Boolean).length;
    assert.ok(source >= 5 && source <= 11, `${seed}: ${source} of 15 on`);
  }
});

test("similar seeds look different", () => {
  const a = pixelPattern("kai");
  const b = pixelPattern("kai2");
  assert.notDeepEqual(a.cells, b.cells);
  const patterns = new Set(seeds.map((s) => pixelPattern(s).cells.join("")));
  assert.ok(patterns.size > 450, `${patterns.size} distinct of 500`);
});
