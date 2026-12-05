/** Pure helpers for the December snowfall. No DOM, so they can be tested with a seeded random. */

export interface Flake {
  /** Horizontal start, in CSS pixels. */
  x: number
  /** Vertical position, in CSS pixels. Starts above the top edge so flakes arrive staggered. */
  y: number
  radius: number
  /** Fall speed, CSS pixels per second. */
  speed: number
  /** Sideways sway: amplitude in pixels, frequency in radians per second, phase offset. */
  sway: number
  swayRate: number
  phase: number
}

/** A small deterministic random in [0, 1). */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Modest on phones, capped on wide screens. */
export function flakeCount(width: number): number {
  return Math.max(20, Math.min(70, Math.round(width / 7)))
}

export function makeFlakes(count: number, width: number, height: number, random: () => number): Flake[] {
  return Array.from({ length: count }, () => ({
    x: random() * width,
    y: -random() * height * 0.6,
    radius: 1.5 + random() * 2.5,
    speed: 70 + random() * 90,
    sway: 6 + random() * 14,
    swayRate: 0.8 + random() * 1.4,
    phase: random() * Math.PI * 2,
  }))
}

/** Where a flake is `seconds` after the start. */
export function flakePosition(flake: Flake, seconds: number): { x: number; y: number } {
  return { x: flake.x + Math.sin(seconds * flake.swayRate + flake.phase) * flake.sway, y: flake.y + seconds * flake.speed }
}

/** Fully visible, then a linear fade over the last `fade` seconds of `total`. */
export function snowAlpha(elapsed: number, total: number, fade: number): number {
  if (elapsed <= total - fade) return 1
  if (elapsed >= total) return 0
  return (total - elapsed) / fade
}
