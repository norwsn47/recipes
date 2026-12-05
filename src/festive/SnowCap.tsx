import { useId, useLayoutEffect, useRef, useState } from 'react'
import { CAP_HEIGHT, buttonCapPaths, snowCapPaths } from './cap'

const BUTTON_CAP = buttonCapPaths()

/**
 * Snow caps for the December decorations. Decorative: aria-hidden, no pointer events, drawn as inline SVG
 * (no style attributes, so the CSP is untouched) in our own artwork. White snow straddles the top edge of the shape,
 * with a few rounded drips hanging down over its face and a faint `border` edge on the rim where it meets the white page and a pale `ice` band along the underside.
 */

/**
 * Snow straddling a tile's top edge: most of it over the red, a thin rim above, uneven drips below. The path is drawn
 * in pixels for the measured tile width (no stretching). The parent must be `relative`.
 */
export function TileSnowCap() {
  const ref = useRef<SVGSVGElement>(null)
  const [width, setWidth] = useState(175)
  useLayoutEffect(() => {
    const svg = ref.current
    if (!svg) return
    setWidth(Math.round(svg.getBoundingClientRect().width))
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => setWidth(Math.round(svg.getBoundingClientRect().width)))
    observer.observe(svg)
    return () => observer.disconnect()
  }, [])
  const { fill, rim, lower } = snowCapPaths(width)
  const clip = 'tile-cap-' + useId().replace(/:/g, '')
  return (
    <svg ref={ref} viewBox={`0 0 ${width} ${CAP_HEIGHT + 1}`} aria-hidden="true" focusable="false" className="pointer-events-none absolute -left-px -top-1 z-10 h-[23px] w-[calc(100%+2px)] overflow-visible">
      <defs>
        <clipPath id={clip}>
          <path d={fill} />
        </clipPath>
      </defs>
      <g transform="translate(0 1)">
        <path d={fill} className="fill-background" />
        {/* Ice band just inside the lower edge, clipped to the snow so only the inner half shows. */}
        <path d={lower} fill="none" className="stroke-ice" strokeWidth="5" strokeLinejoin="round" clipPath={`url(#${clip})`} />
        {/* Faint edge on the rim only, where it sits against the white page. */}
        <path d={rim} fill="none" className="stroke-border" strokeWidth="1" vectorEffect="non-scaling-stroke" />
      </g>
    </svg>
  )
}

/** Snow cap on the round + button: lumpy mounds following the circle, varied drips. The parent must be the positioned 56px button. */
export function ButtonSnowCap() {
  const clip = 'button-cap-' + useId().replace(/:/g, '')
  return (
    <svg viewBox="0 0 56 56" aria-hidden="true" focusable="false" className="pointer-events-none absolute inset-0 size-full overflow-visible">
      <defs>
        <clipPath id={clip}>
          <path d={BUTTON_CAP.fill} />
        </clipPath>
      </defs>
      <path d={BUTTON_CAP.fill} className="fill-background" />
      <path d={BUTTON_CAP.lower} fill="none" className="stroke-ice" strokeWidth="4" strokeLinejoin="round" clipPath={`url(#${clip})`} />
      <path d={BUTTON_CAP.rim} fill="none" className="stroke-border" strokeWidth="1" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}
