// A fixed, hand-placed scatter (percent of the box) so the dusting never moves or re-renders differently.
const DUST: Array<[number, number, number]> = [
  [52, 14, 1.6], [58, 60, 1.2], [63, 28, 2], [68, 78, 1.4], [72, 18, 1.2], [77, 50, 1.8], [82, 84, 1.2],
  [86, 26, 1.6], [90, 62, 2], [94, 12, 1.2], [97, 44, 1.4], [60, 88, 1.2], [75, 70, 1.2], [88, 90, 1.4],
]

/** A thin red-and-white candy-cane stripe. Decorative. */
export function CandyStripe() {
  return (
    <svg aria-hidden="true" focusable="false" className="pointer-events-none block h-2 w-full overflow-hidden rounded-full">
      <defs>
        <pattern id="candy-stripe" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="12" height="12" className="fill-background" />
          <rect width="6" height="12" className="fill-festive" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#candy-stripe)" />
    </svg>
  )
}

/**
 * A light dusting of static snow over the right-hand side of the Christmas page header, away from the heading.
 * Parent must be `relative`. Flakes are drawn in a soft grey-brown so they show on the white page.
 */
export function HeaderDusting() {
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" focusable="false" className="pointer-events-none absolute inset-y-0 right-24 h-full w-2/5">
      {DUST.map(([x, y, r]) => (
        <ellipse key={`${x}-${y}`} cx={x * 2 - 100} cy={y} rx={r * 0.8} ry={r * 2.4} className="fill-border" />
      ))}
    </svg>
  )
}
