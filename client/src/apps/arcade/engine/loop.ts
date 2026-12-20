import { useEffect, useRef, type RefObject } from 'react'

/** Physics runs at a fixed 120 Hz whatever the display does, so games play the same at 30, 60 or 144 fps. */
export const STEP = 1 / 120
const MAX_FRAME = 0.1

/** How many fixed steps a frame of `elapsed` seconds owes, carrying the remainder. Long stalls are dropped, not replayed. */
export function advance(carry: number, elapsed: number, step = STEP): { steps: number; carry: number } {
  const total = carry + Math.min(MAX_FRAME, Math.max(0, elapsed))
  const steps = Math.floor(total / step + 1e-9)
  return { steps, carry: total - steps * step }
}

export interface Loop {
  /** One fixed step of `STEP` seconds. Only called while `running`. */
  step(dt: number): void
  /** Draw in CSS pixels; called every display frame. */
  draw(ctx: CanvasRenderingContext2D, width: number, height: number, dt: number): void
  /** The page was hidden: pause the game. */
  hidden(): void
}

/**
 * Drive a canvas: sizes it to its box at the device pixel ratio (dropping to 1x when frames run
 * long), steps physics at a fixed rate while `running`, draws every frame and reports when the
 * page is hidden. Handlers may change on every render.
 */
export function useGameLoop(canvasRef: RefObject<HTMLCanvasElement | null>, running: boolean, loop: Loop) {
  const handlers = useRef(loop)
  const active = useRef(running)
  useEffect(() => { handlers.current = loop; active.current = running })

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    let frame = 0, last = 0, carry = 0, slow = 0, ratio = Math.min(2, devicePixelRatio || 1)
    let width = 0, height = 0
    const fit = () => {
      const box = canvas.getBoundingClientRect()
      width = box.width; height = box.height
      canvas.width = Math.max(1, Math.round(width * ratio))
      canvas.height = Math.max(1, Math.round(height * ratio))
    }
    const observer = new ResizeObserver(fit)
    observer.observe(canvas)
    fit()
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick)
      const elapsed = last ? (now - last) / 1000 : 0
      last = now
      // Adaptive quality: about a second spent in slow (<40 fps) frames drops the canvas to 1x
      // pixels. Stalls over half a second (tab switches) don't count.
      if (elapsed < 0.5) slow = Math.max(0, slow + (elapsed > 1 / 40 ? elapsed : -elapsed / 2))
      if (slow > 1 && ratio > 1) { ratio = 1; fit() }
      const owed = advance(carry, elapsed)
      carry = owed.carry
      if (active.current) for (let i = 0; i < owed.steps; i++) handlers.current.step(STEP)
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
      handlers.current.draw(ctx, width, height, Math.min(MAX_FRAME, elapsed))
    }
    const visibility = () => {
      last = 0
      if (document.hidden) handlers.current.hidden()
    }
    document.addEventListener('visibilitychange', visibility)
    frame = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [canvasRef])
}
