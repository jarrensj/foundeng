import type { CSSProperties } from "react";

const SIDE = 5;
const HALF = Math.ceil(SIDE / 2);

export type PixelPattern = {
  /** SIDE × SIDE cells, row by row, mirrored left to right. */
  cells: boolean[];
  /** OKLCH hue in degrees, 0–359. */
  hue: number;
};

/**
 * 32-bit FNV-1a with a murmur3 finalizer, so similar seeds ("kai", "kai2") look unrelated.
 * @param s text to hash
 * @returns an unsigned 32-bit hash
 */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return mix(h);
}

function mix(h: number): number {
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/**
 * The pattern and color for a seed. The same seed always gives the same avatar.
 * @param seed a stable id for the person
 * @returns mirrored on/off cells, with 5 to 11 of the 15 source cells on, and a hue
 */
export function pixelPattern(seed: string): PixelPattern {
  const h = hash(seed);
  const hue = h % 360;
  // Re-mix until the shape is neither near-empty nor a solid block. Deterministic, and usually the first try.
  let bits = mix(h ^ 0x9e3779b9);
  for (let i = 0; i < 16 && !inRange(popcount(bits & 0x7fff)); i++) bits = mix(bits + i + 1);
  const cells: boolean[] = [];
  for (let row = 0; row < SIDE; row++)
    for (let col = 0; col < SIDE; col++) {
      const src = Math.min(col, SIDE - 1 - col);
      cells.push(((bits >>> (row * HALF + src)) & 1) === 1);
    }
  return { cells, hue };
}

const inRange = (n: number) => n >= 5 && n <= 11;

function popcount(n: number): number {
  let c = 0;
  for (; n; n &= n - 1) c++;
  return c;
}

/**
 * A generated pixel avatar for people with no photo. Decorative: the name is always shown beside it.
 * @param seed a stable id for the person, such as the candidate id
 * @param className size classes, e.g. "size-10"
 */
export function PixelAvatar({ seed, className }: { seed: string; className: string }) {
  const { cells, hue } = pixelPattern(seed);
  const d = cells.map((on, i) => (on ? `M${i % SIDE} ${Math.floor(i / SIDE)}h1v1h-1z` : "")).join("");
  return (
    <svg
      aria-hidden
      viewBox="-1.5 -1.5 8 8"
      shapeRendering="crispEdges"
      style={{ "--avatar-hue": hue } as CSSProperties}
      className={`${className} shrink-0 rounded-full bg-[oklch(0.94_0.04_var(--avatar-hue))] text-[oklch(0.55_0.14_var(--avatar-hue))] dark:bg-[oklch(0.28_0.05_var(--avatar-hue))] dark:text-[oklch(0.76_0.13_var(--avatar-hue))]`}
    >
      <path fill="currentColor" d={d} />
    </svg>
  );
}
