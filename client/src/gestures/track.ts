import type { Result } from './hand.worker'
import { Pinch, type Point } from './pinch'
import { HandOverlay } from './hands'
import { runDetector } from './frames'

export type Status = 'loading' | 'search' | 'aim' | 'select' | 'drag' | 'release' | 'moving' | 'resize' | 'resizing' | 'paused' | 'error'

// Stop at the nearest control. An unmarked close button inside a title bar
// must never activate its enclosing drag handle.
function targetAt({ x, y }: Point) {
  const hit = document.elementFromPoint(x, y)
  if (!hit || hit.closest('[inert], [aria-disabled="true"], :disabled, [data-gesture="false"]')) return null
  const control = hit.closest<HTMLElement>('button, a, input, select, textarea, [contenteditable], [data-drag-handle], [data-resize]')
  if (control?.hasAttribute('data-resize')) return {drag:true,element:control}
  if (control?.hasAttribute('data-drag-handle') && !control.closest('[data-maximized="true"]')) {
    return { drag: true, element: control }
  }
  if (control instanceof HTMLButtonElement && control.hasAttribute('data-gesture') &&
    (!control.form || control.type === 'button')) return { drag: false, element: control }
  return null
}

function send(target: HTMLElement, type: string, { x, y }: Point) {
  const held = type === 'pointerdown' || type === 'pointermove'
  target.dispatchEvent(new PointerEvent(type, {
    pointerId: 70001, pointerType: 'hand', isPrimary: true, bubbles: true,
    clientX: x, clientY: y, buttons: held ? 1 : 0, button: type === 'pointermove' ? -1 : 0,
  }))
}

export function track(
  video: HTMLVideoElement, cursor: HTMLElement, canvas: HTMLCanvasElement, status: (value: Status) => void, count: (n:number) => void, onError: () => void,
) {
  const worker = new Worker(new URL('./hand.worker.ts', import.meta.url), { type: 'module' })
  const pinch = new Pinch()
  let held: ReturnType<typeof targetAt> = null
  let last = { x: 0, y: 0 }
  const overlay = new HandOverlay(canvas)
  let highlighted: HTMLElement | null = null
  function highlight(target: HTMLElement | null) {
    if (target === highlighted) return
    if (highlighted) delete highlighted.dataset.pointed
    if (target) target.dataset.pointed = 'true'
    highlighted = target
  }
  function release() {
    pinch.reset()
    if (held?.drag) send(held.element, 'pointercancel', last)
    held = null
    cursor.hidden = true
    highlight(null)
    status('search')
  }
  function reset() {
    release()
    overlay.clear()
    count(0)
  }
  return runDetector<Extract<Result,{ type:'sample' }>>(video,worker,36,data => {
    const result = overlay.update(data.hands,data.time,video.videoWidth,video.videoHeight)
    count(result.count)
    if (result.changed) release()
    const step = pinch.update(result.sample, data.time)
    if (!step || (held && !held.element.isConnected)) return release()
    const hover = targetAt(step)
    highlight(held?.element ?? hover?.element ?? null)
    last = step
    if (step.phase === 'down') {
      held = hover
      if (held?.drag) send(held.element, 'pointerdown', step)
    } else if (step.phase === 'move' && held?.drag) {
      send(held.element, 'pointermove', step)
    } else if (step.phase === 'up' && held) {
      const target = held
      held = null
      if (target.drag) send(target.element, 'pointerup', step)
      else if (target.element === hover?.element) target.element.click()
    }
    cursor.hidden = false
    cursor.style.transform = `translate3d(${step.x}px, ${step.y}px, 0)`
    cursor.dataset.state = held ? 'held' : hover ? 'target' : 'free'
    if (held) status(held.drag ? (held.element.hasAttribute('data-resize') ? 'resizing' : 'moving') : 'release')
    else if (step.phase === 'open') status('search')
    else if (hover) status(hover.drag ? (hover.element.hasAttribute('data-resize') ? 'resize' : 'drag') : 'select')
    else status('aim')
  },reset,onError)
}
