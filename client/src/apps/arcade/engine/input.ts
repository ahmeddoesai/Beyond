import { useEffect, useRef, type RefObject } from 'react'
import { handsStore, type Side } from '../../../gestures/store'

/** A point steering the game, in CSS pixels relative to the canvas. */
export interface Control {
  /** 'left' / 'right' for hands, 'pointer:<id>' for mouse, pen and touch. */
  id: string
  hand: Side | null
  x: number
  y: number
}

interface Pointer { x: number; y: number; moved: boolean; touch: boolean }

export const toLocal = (p: { x: number; y: number }, box: { left: number; top: number }) => ({ x: p.x - box.left, y: p.y - box.top })

/**
 * Merge every way of steering into one list, read inside the game loop:
 * tracked hands (both, every call, by their index fingertip) and mouse/pen/touch pointers over the
 * canvas (only when they moved since the last read, so a still mouse never fights a hand or a key).
 * `keys` holds the keys held while the game has focus.
 */
export function useControls(canvasRef: RefObject<HTMLCanvasElement | null>, rootRef: RefObject<HTMLElement | null>) {
  const pointers = useRef(new Map<number, Pointer>())
  const keys = useRef(new Set<string>())

  useEffect(() => {
    const canvas = canvasRef.current, root = rootRef.current
    if (!canvas || !root) return
    const map = pointers.current, held = keys.current
    const track = (e: PointerEvent) => {
      // The hand engine forwards pinches as 'hand' pointers; hands are read from the store instead.
      if (e.pointerType === 'hand') return
      const touch = e.pointerType !== 'mouse'
      if (touch && e.type === 'pointermove' && !map.has(e.pointerId)) return
      if (touch && e.type === 'pointerdown') canvas.setPointerCapture(e.pointerId)
      const box = canvas.getBoundingClientRect()
      map.set(e.pointerId, { ...toLocal({ x: e.clientX, y: e.clientY }, box), moved: true, touch })
    }
    const lift = (e: PointerEvent) => { if (map.get(e.pointerId)?.touch) map.delete(e.pointerId) }
    const down = (e: KeyboardEvent) => { held.add(e.key.length === 1 ? e.key.toLowerCase() : e.key) }
    const up = (e: KeyboardEvent) => { held.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key) }
    const clear = () => held.clear()
    canvas.addEventListener('pointerdown', track)
    canvas.addEventListener('pointermove', track)
    canvas.addEventListener('pointerup', lift)
    canvas.addEventListener('pointercancel', lift)
    root.addEventListener('keydown', down)
    root.addEventListener('keyup', up)
    root.addEventListener('focusout', clear)
    window.addEventListener('blur', clear)
    return () => {
      canvas.removeEventListener('pointerdown', track)
      canvas.removeEventListener('pointermove', track)
      canvas.removeEventListener('pointerup', lift)
      canvas.removeEventListener('pointercancel', lift)
      root.removeEventListener('keydown', down)
      root.removeEventListener('keyup', up)
      root.removeEventListener('focusout', clear)
      window.removeEventListener('blur', clear)
    }
  }, [canvasRef, rootRef])

  return {
    keys: keys.current,
    read(): Control[] {
      const canvas = canvasRef.current
      if (!canvas) return []
      const box = canvas.getBoundingClientRect()
      const out: Control[] = handsStore.get().hands.map(h => ({ id: h.side, hand: h.side, ...toLocal(h.tip, box) }))
      for (const [id, p] of pointers.current) {
        if (!p.moved) continue
        p.moved = false
        out.push({ id: `pointer:${id}`, hand: null, x: p.x, y: p.y })
      }
      return out
    },
  }
}

/** Keyboard axis: -1, 0 or 1 from two sets of keys. */
export function axis(keys: Set<string>, minus: readonly string[], plus: readonly string[]): number {
  return (plus.some(k => keys.has(k)) ? 1 : 0) - (minus.some(k => keys.has(k)) ? 1 : 0)
}
