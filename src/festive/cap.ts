/**
 * Pure path builder for the snow cap on the Christmas tile. Drawn in real pixel units for the measured tile width, so
 * nothing is stretched: the top edge of the tile is y = EDGE, a thin rim rises above it and the body hangs below it
 * with irregular lobes of different widths and depths (the longest on the right, away from the title).
 */

export const CAP_HEIGHT = 22
export const CAP_EDGE = 4

/** [centre as a fraction of the width, lobe width in px, bottom y in px]. Left to right, uneven on purpose. The longest
 * icicles are on the right, away from the title, and every bottom stays at least 2px above the title. */
const LOBES: Array<[number, number, number]> = [
  [0.09, 10, 13],
  [0.21, 6, 17],
  [0.33, 13, 12.5],
  [0.47, 7, 15],
  [0.6, 9, 19],
  [0.74, 14, 13.5],
  [0.86, 4, 21],
  [0.95, 6, 15.5],
]

const round = (n: number) => Math.round(n * 100) / 100

/** Rim mounds along the top edge: [start fraction, end fraction, height in px above the edge]. Uneven, bigger near the corners. */
const MOUNDS: Array<[number, number, number]> = [
  [0.0, 0.14, 3.2],
  [0.14, 0.27, 1.8],
  [0.27, 0.47, 2.8],
  [0.47, 0.6, 1.5],
  [0.6, 0.78, 3],
  [0.78, 0.9, 1.8],
  [0.9, 1.0, 3.3],
]

export function snowCapPaths(width: number): { fill: string; rim: string; lower: string } {
  const w = Math.max(width, 80)
  const base = 3.5
  const at = (f: number) => round(2 + f * (w - 4))
  // Rim: lumpy mounds resting on the top edge, overhanging the ends a little.
  let rim = `M2,9 C0,6 2,${base + 0.1} ${at(0)},${base}`
  for (const [a, b, h] of MOUNDS) {
    const x0 = at(a)
    const x1 = at(b)
    const k = round(base - h * 1.33)
    rim += ` C${round(x0 + (x1 - x0) * 0.12)},${k} ${round(x1 - (x1 - x0) * 0.12)},${k} ${x1},${base}`
  }
  rim += ` C${round(w - 1)},${base + 0.5} ${round(w)},6 ${round(w - 2)},9`

  // Body: continuous uneven lower edge, right to left, each lobe a rounded U of its own width and depth.
  let lower = ''
  let x = w - 2
  let y = 9
  for (let i = LOBES.length - 1; i >= 0; i--) {
    const [f, lw, bottom] = LOBES[i]
    const cx = f * w
    const right = cx + lw / 2
    const left = cx - lw / 2
    const edge = 9.5 + (i % 3) * 0.8
    lower += ` Q${round((x + right) / 2)},${round(edge + 1.2)} ${round(right)},${edge}`
    lower += ` C${round(right)},${bottom} ${round(cx + lw * 0.2)},${bottom} ${round(cx)},${bottom}`
    lower += ` C${round(cx - lw * 0.2)},${bottom} ${round(left)},${bottom} ${round(left)},${edge}`
    x = left
    y = edge
  }
  lower += ` Q${round(x / 2 + 2)},${round(y + 1)} 2,9`
  return { fill: rim + lower + ' Z', rim, lower: `M${round(w - 2)},9` + lower }
}

/** Mounds on the + button's rim: [start angle, end angle, height in px], angles in degrees clockwise from 12 o'clock. */
const BUTTON_MOUNDS: Array<[number, number, number]> = [
  [-60, -44, 3],
  [-44, -30, 1.6],
  [-30, -8, 2.6],
  [-8, 6, 1.4],
  [6, 30, 3.2],
  [30, 46, 1.8],
  [46, 60, 3.4],
]

const BUTTON_LOWER =
  ' Q49.5,16.5 47,14 Q46,13 45,13.2 V15 a1.5,1.5 0 0 1 -3,0 V13 Q39,11.5 36.5,13 V16.5 a2,2 0 0 1 -4,0 V13.2 Q28,11.5 25.5,13 V15.3 a1.5,1.5 0 0 1 -3,0 V13.2 Q18,11.5 14,13.5 V14.8 a1.5,1.5 0 0 1 -3,0 V14 Q7,15.5 5.5,15'

/** Paths for the + button's snow cap in its 56px box: lumpy mounds following the circle, then the uneven lower edge. */
export function buttonCapPaths(): { fill: string; rim: string; lower: string } {
  const base = 26
  const pt = (deg: number, r: number) => {
    const t = (deg * Math.PI) / 180
    return `${round(28 + r * Math.sin(t))},${round(28 - r * Math.cos(t))}`
  }
  let rim = `M${pt(-60, base)}`
  for (const [a, b, h] of BUTTON_MOUNDS) {
    const k = base + h * 1.33
    rim += ` C${pt(a + (b - a) * 0.12, k)} ${pt(b - (b - a) * 0.12, k)} ${pt(b, base)}`
  }
  const lower = `M${pt(60, base)}` + BUTTON_LOWER
  return { fill: rim + BUTTON_LOWER + ' Z', rim, lower }
}
