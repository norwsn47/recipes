import { describe, expect, it } from 'vitest'
import { isFestiveSeason } from '../src/festive/season'
import { CAP_HEIGHT, buttonCapPaths, snowCapPaths } from '../src/festive/cap'
import { flakeCount, flakePosition, makeFlakes, seededRandom, snowAlpha } from '../src/festive/snow'

describe('isFestiveSeason', () => {
  it('covers 1 to 31 December by the local date, and nothing else', () => {
    expect(isFestiveSeason(new Date(2026, 10, 30, 23, 59))).toBe(false)
    expect(isFestiveSeason(new Date(2026, 11, 1, 0, 0))).toBe(true)
    expect(isFestiveSeason(new Date(2026, 11, 25))).toBe(true)
    expect(isFestiveSeason(new Date(2026, 11, 31, 23, 59))).toBe(true)
    expect(isFestiveSeason(new Date(2027, 0, 1, 0, 0))).toBe(false)
    for (const month of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) expect(isFestiveSeason(new Date(2026, month, 15))).toBe(false)
  })
})

describe('snowfall helpers', () => {
  it('seededRandom is repeatable and stays in [0, 1)', () => {
    const a = seededRandom(7)
    const b = seededRandom(7)
    const values = Array.from({ length: 50 }, () => a())
    expect(values).toEqual(Array.from({ length: 50 }, () => b()))
    expect(values.every((v) => v >= 0 && v < 1)).toBe(true)
    expect(seededRandom(8)()).not.toBe(values[0])
  })
  it('keeps the flake count modest and capped', () => {
    expect(flakeCount(390)).toBe(56)
    expect(flakeCount(100)).toBe(20)
    expect(flakeCount(3000)).toBe(70)
  })
  it('makes the requested flakes inside the screen width, starting above the top edge', () => {
    const flakes = makeFlakes(40, 390, 800, seededRandom(1))
    expect(flakes).toHaveLength(40)
    for (const f of flakes) {
      expect(f.x).toBeGreaterThanOrEqual(0)
      expect(f.x).toBeLessThan(390)
      expect(f.y).toBeLessThanOrEqual(0)
      expect(f.radius).toBeGreaterThan(0)
      expect(f.speed).toBeGreaterThan(0)
    }
    expect(makeFlakes(40, 390, 800, seededRandom(1))).toEqual(flakes)
  })
  it('moves flakes downwards over time, swaying within their amplitude', () => {
    const [f] = makeFlakes(1, 390, 800, seededRandom(3))
    const start = flakePosition(f, 0)
    const later = flakePosition(f, 2)
    expect(later.y).toBeGreaterThan(start.y)
    expect(Math.abs(later.x - f.x)).toBeLessThanOrEqual(f.sway)
  })
  it('fades only over the last stretch', () => {
    expect(snowAlpha(0, 6, 1.5)).toBe(1)
    expect(snowAlpha(4.5, 6, 1.5)).toBe(1)
    expect(snowAlpha(5.25, 6, 1.5)).toBeCloseTo(0.5)
    expect(snowAlpha(6, 6, 1.5)).toBe(0)
    expect(snowAlpha(7, 6, 1.5)).toBe(0)
  })
})

describe('snowCapPaths', () => {
  it('builds a closed path that scales with the measured width and stays inside the cap height', () => {
    for (const width of [173, 268, 90]) {
      const { fill, rim } = snowCapPaths(width)
      expect(fill.startsWith('M2,9')).toBe(true)
      expect(fill.endsWith('Z')).toBe(true)
      expect(fill.endsWith('Z')).toBe(true)
      expect(rim.startsWith('M2,9')).toBe(true)
      const nums = (fill.match(/-?\d+(\.\d+)?/g) ?? []).map(Number)
      expect(nums.every((n) => Number.isFinite(n))).toBe(true)
      const ys = fill.split(/[ ,A-Za-z]+/).filter(Boolean).filter((_, i) => i % 2 === 1).map(Number)
      expect(Math.max(...ys)).toBeLessThanOrEqual(CAP_HEIGHT)
    }
    expect(snowCapPaths(173).fill).not.toEqual(snowCapPaths(268).fill)
  })
})

describe('buttonCapPaths', () => {
  it('builds a closed cap within the 56px button box', () => {
    const { fill, rim, lower } = buttonCapPaths()
    expect(fill.endsWith('Z')).toBe(true)
    expect(rim.startsWith('M')).toBe(true)
    expect(lower.startsWith('M')).toBe(true)
    const nums = (fill.match(/-?\d+(\.\d+)?/g) ?? []).map(Number)
    expect(nums.every((n) => Number.isFinite(n) && n > -5 && n < 61)).toBe(true)
  })
})
