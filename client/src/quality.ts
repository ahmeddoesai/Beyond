import { useEffect, useState } from 'react'
import type { PerfMode } from './preferences'
import type { Quality } from './gestures/engine'

const order: Quality[] = ['high', 'medium', 'low']

/**
 * Adaptive performance: watch the frame time and step glass, motion and tracking down when the
 * device struggles for a few seconds, and back up when it has been smooth for a while.
 */
export function useQuality(mode: PerfMode, active: boolean): Quality {
  const [auto, setAuto] = useState<Quality>('high')
  useEffect(() => {
    if (mode !== 'auto' || !active) return
    let frame = 0, last = 0, average = 16.7, slowSince = 0, smoothSince = 0, backoff = 0
    let level = order.indexOf(auto)
    const loop = (time: number) => {
      frame = requestAnimationFrame(loop)
      const dt = time - last
      last = time
      if (document.hidden || dt <= 0 || dt > 250) return
      average += (dt - average) * 0.05
      // Aim for 60 fps: below ~52 for 1.5 s steps down. Stepping back up waits longer each time
      // it had to come down again, so a device on the edge doesn't keep stuttering.
      if (average > 19) {
        smoothSince = 0
        slowSince ||= time
        if (time - slowSince > 1500 && level < 2) { setAuto(order[++level]); slowSince = 0; average = 16.7; backoff++ }
      } else if (average < 17.6) {
        slowSince = 0
        smoothSince ||= time
        if (time - smoothSince > 20000 * 2 ** Math.min(backoff, 4) && level > 0) { setAuto(order[--level]); smoothSince = 0 }
      } else {
        slowSince = smoothSince = 0
      }
    }
    frame = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frame)
    // `auto` seeds the level once; later changes come from this loop.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, active])
  return mode === 'auto' ? auto : mode === 'high' ? 'high' : mode === 'balanced' ? 'medium' : 'low'
}
