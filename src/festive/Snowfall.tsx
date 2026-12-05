import { useEffect, useRef, useState } from 'react'
import { isFestiveSeason } from './season'
import { flakeCount, flakePosition, makeFlakes, seededRandom, snowAlpha } from './snow'

const TOTAL_SECONDS = 6
const FADE_SECONDS = 1.5
const MAX_PIXEL_RATIO = 2

/**
 * A few seconds of snowfall over the app each time it loads in December, then it melts away. Decorative: the
 * canvas is aria-hidden and ignores pointer events; a tap anywhere ends it early via a window listener. Skipped
 * entirely for visitors who prefer reduced motion. The canvas is removed and the frame loop stopped when it ends.
 */
export function Snowfall({ now }: { now?: Date }) {
  const [active, setActive] = useState(() => {
    if (!isFestiveSeason(now ?? new Date())) return false
    return !(typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  })
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const context = active ? canvas?.getContext('2d') : null
    if (!active || !canvas || !context) return

    const ratio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO)
    const width = window.innerWidth
    const height = window.innerHeight
    canvas.width = Math.round(width * ratio)
    canvas.height = Math.round(height * ratio)
    const flakes = makeFlakes(flakeCount(width), width, height, seededRandom(Date.now()))

    let frame = 0
    let start: number | null = null
    const stop = () => setActive(false)
    const draw = (time: number) => {
      start ??= time
      const elapsed = (time - start) / 1000
      if (elapsed >= TOTAL_SECONDS) return stop()
      context.setTransform(ratio, 0, 0, ratio, 0, 0)
      context.clearRect(0, 0, width, height)
      context.globalAlpha = snowAlpha(elapsed, TOTAL_SECONDS, FADE_SECONDS)
      for (const flake of flakes) {
        const { x, y } = flakePosition(flake, elapsed)
        if (y < -flake.radius || y > height + flake.radius) continue
        context.beginPath()
        context.arc(x, y, flake.radius, 0, Math.PI * 2)
        // A soft grey rim keeps the white flakes visible over the white page.
        context.fillStyle = '#ffffff'
        context.fill()
        context.lineWidth = 1
        context.strokeStyle = '#9fb3c8'
        context.stroke()
      }
      frame = requestAnimationFrame(draw)
    }
    frame = requestAnimationFrame(draw)
    window.addEventListener('pointerdown', stop, { once: true })
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('pointerdown', stop)
    }
  }, [active])

  if (!active) return null
  return <canvas ref={canvasRef} aria-hidden="true" className="pointer-events-none fixed inset-0 z-50 size-full" />
}
