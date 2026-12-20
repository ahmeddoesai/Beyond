import type { Result } from './hand.worker'
import { MAX_GAP_MS, Pinch, project, type Point } from './pinch'

export type Status = 'loading' | 'search' | 'aim' | 'select' | 'drag' | 'release' | 'moving' | 'paused' | 'error'

// Stop at the nearest control. An unmarked close button inside a title bar
// must never activate its enclosing drag handle.
function targetAt({ x, y }: Point) {
  const hit = document.elementFromPoint(x, y)
  if (!hit || hit.closest('[inert], [aria-disabled="true"], :disabled, [data-gesture="false"]')) return null
  const control = hit.closest<HTMLElement>('button, a, input, select, textarea, [contenteditable], [data-drag-handle]')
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
  video: HTMLVideoElement, cursor: HTMLElement, status: (value: Status) => void, onError: () => void,
) {
  const worker = new Worker(new URL('./hand.worker.ts', import.meta.url), { type: 'module' })
  const pinch = new Pinch()
  let held: ReturnType<typeof targetAt> = null
  let last = { x: 0, y: 0 }
  let stopped = false
  let busy = false
  let animation = 0
  let captured = 0
  let previousFrame = -1
  let ignoreBefore = 0
  const startupTimer = window.setTimeout(fail, 30000)

  function reset() {
    ignoreBefore = performance.now()
    pinch.reset()
    if (held?.drag) send(held.element, 'pointercancel', last)
    held = null
    cursor.hidden = true
    if (!stopped) status('search')
  }

  function stop() {
    if (stopped) return
    stopped = true
    reset()
    clearTimeout(startupTimer)
    cancelAnimationFrame(animation)
    worker.terminate()
    window.removeEventListener('blur', reset)
    window.removeEventListener('resize', reset)
    document.removeEventListener('visibilitychange', reset)
    video.removeEventListener('pause', reset)
    video.removeEventListener('emptied', reset)
  }
  function fail() {
    if (stopped) return
    stop()
    onError()
  }

  // Never queue frames. Transfer one bitmap to the local worker and wait for
  // its result. Skip duplicate frames and release stale gestures on a stall.
  async function frame(now: number) {
    if (stopped) return
    animation = requestAnimationFrame(frame)
    if (!cursor.hidden && now - captured > MAX_GAP_MS) reset()
    if (busy || document.hidden || !document.hasFocus() || video.paused || video.readyState < 2 ||
      now - captured < 40 || previousFrame === video.currentTime) return
    previousFrame = video.currentTime
    captured = now
    busy = true
    try {
      const image = await createImageBitmap(video)
      if (stopped || now <= ignoreBefore || document.hidden || !document.hasFocus()) {
        image.close()
        busy = false
        return
      }
      worker.postMessage({ frame: image, time: now }, [image])
    } catch {
      fail()
    }
  }

  worker.onerror = fail
  worker.onmessageerror = fail
  worker.onmessage = ({ data }: MessageEvent<Result>) => {
    if (stopped) return
    if (data.type === 'error') return fail()
    if (data.type === 'ready') {
      clearTimeout(startupTimer)
      status('search')
      animation = requestAnimationFrame(frame)
      return
    }
    busy = false
    if (!document.hasFocus() || document.hidden || data.time <= ignoreBefore ||
      performance.now() - data.time > MAX_GAP_MS) return reset()
    const sample = data.sample && project(
      data.sample, video.videoWidth, video.videoHeight, window.innerWidth, window.innerHeight,
    )
    const step = pinch.update(sample, data.time)
    if (!step || (held && !held.element.isConnected)) return reset()
    const hover = targetAt(step)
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
    if (held) status(held.drag ? 'moving' : 'release')
    else if (step.phase === 'open') status('search')
    else if (hover) status(hover.drag ? 'drag' : 'select')
    else status('aim')
  }
  window.addEventListener('blur', reset)
  window.addEventListener('resize', reset)
  document.addEventListener('visibilitychange', reset)
  video.addEventListener('pause', reset)
  video.addEventListener('emptied', reset)
  return stop
}
