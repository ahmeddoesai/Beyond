import type { DetectedHand, Request, Result } from './hand.worker'
import { HandTracker, type HandFrame, type HandSettings, type Point, type Swipe } from './hand'
import { Glide, OneEuro } from './filters'
import { handsStore, type HandState, type HandsStatus, type Side } from './store'

export type Quality = 'high' | 'medium' | 'low'

export interface EngineSettings extends HandSettings {
  twoHands: boolean
  /** 0.5..1: 1 puts the pointer on your fingertip; less stretches movement so screen edges are easier to reach. */
  reach: number
  swipe: boolean
  quality: Quality
}

export interface EngineView {
  cursor(side: Side): HTMLElement | null
  skeleton(): HTMLCanvasElement | null
}

const POINTER_ID: Record<Side, number> = { right: 70001, left: 70002 }
// Detection width per quality. The model crops and scales the hand itself, so modest frames lose
// little accuracy and keep each detection quick; the width then adapts to this device's speed.
const START_WIDTH: Record<Quality, number> = { high: 640, medium: 512, low: 384 }
const MAX_WIDTH: Record<Quality, number> = { high: 960, medium: 800, low: 512 }
const WIDTHS = [384, 512, 640, 800, 960]
const LOST_MS = 250

const DRAG = '[data-drag-handle], [data-grab], .bw-edge, [data-hand-pointer]'
const CLICK = [
  'button', 'a[href]', 'summary', 'label', 'select', 'textarea', '[data-gesture]',
  '[role="button"]', '[role="switch"]', '[role="tab"]', '[role="option"]', '[role="menuitem"]', '[role="checkbox"]', '[role="radio"]',
  'input:not([type="range"]):not([type="hidden"])',
].join(', ')
const HOVER = `${DRAG}, ${CLICK}, input[type="range"]`
// Aim assist: a pinch near a button (within this many px) still lands on it, since a hand can't
// hold a cursor as still as a mouse.
const ASSIST = 30
const RING = [[0, -1], [1, 0], [0, 1], [-1, 0], [.7, .7], [-.7, .7], [.7, -.7], [-.7, -.7]] as const

/** The closest button-like element within `ASSIST` px of `p`, when nothing is right under it. */
export function nearTarget(p: Point, at: (p: Point) => Element | null = elementAt): HTMLElement | null {
  const direct = at(p)
  if (!direct || direct.closest(HOVER) || direct.closest('[data-no-hand]')) return null
  for (const r of [ASSIST / 2, ASSIST]) {
    for (const [dx, dy] of RING) {
      const el = at({ x: p.x + dx * r, y: p.y + dy * r })?.closest<HTMLElement>(CLICK)
      // Not inside a list: a pinch there scrolls it.
      if (el && !el.closest('[data-no-hand]')) return scrollable(direct) ? null : el
    }
  }
  return null
}

function within(el: HTMLElement, p: Point, margin: number) {
  const r = el.getBoundingClientRect()
  return p.x >= r.left - margin && p.x <= r.right + margin && p.y >= r.top - margin && p.y <= r.bottom + margin
}

type Kind = 'drag' | 'click' | 'slider' | 'scroll' | 'none'
interface Grip { kind: Kind; el: HTMLElement | null; last: Point }

// Map a landmark (0..1 of the unmirrored camera frame) onto the screen like the mirrored,
// object-fit: cover passthrough video, then stretch from the centre by 1/reach.
export function toScreen(
  [nx, ny]: readonly [number, number], frame: { w: number; h: number }, view: { w: number; h: number }, reach = 1,
): Point {
  const scale = Math.max(view.w / frame.w, view.h / frame.h)
  const x = view.w / 2 + (0.5 - nx) * frame.w * scale
  const y = view.h / 2 + (ny - 0.5) * frame.h * scale
  const k = 1 / Math.min(1, Math.max(0.5, reach))
  return { x: view.w / 2 + (x - view.w / 2) * k, y: view.h / 2 + (y - view.h / 2) * k }
}

// Match nearby wrists before relying on labels, which can flip when fingers overlap.
export function assignSides(hands: DetectedHand[], previous: Partial<Record<Side, Point>>): Partial<Record<Side, DetectedHand>> {
  const flip = (h: DetectedHand): Side => h.label === 'Left' ? 'right' : 'left'
  if (hands.length === 0) return {}
  function nearby(hand: DetectedHand) {
    const [x, y] = hand.points[0]
    const gap = (p?: Point) => p ? Math.hypot(p.x - x, p.y - y) : Infinity
    const l = gap(previous.left), r = gap(previous.right)
    if (Math.min(l,r) > 0.2 || Math.abs(l-r) < 0.035) return null
    return l < r ? 'left' : 'right'
  }
  const [a, b] = hands
  const first = nearby(a)
  if (!b) return { [first ?? flip(a)]: a }
  const second = nearby(b)
  if (first !== second) {
    return first === 'right' || second === 'left' ? { right: a, left: b } : { right: b, left: a }
  }
  if (a.label !== b.label) return { [flip(a)]: a, [flip(b)]: b } as Partial<Record<Side, DetectedHand>>
  const [right, left] = a.points[0][0] < b.points[0][0] ? [a, b] : [b, a]
  return { right, left }
}

function clampToView(p: Point): Point {
  return { x: Math.min(innerWidth - 1, Math.max(0, p.x)), y: Math.min(innerHeight - 1, Math.max(0, p.y)) }
}

function elementAt(p: Point): Element | null {
  return document.elementFromPoint(p.x, p.y)
}

function scrollable(el: Element | null): HTMLElement | null {
  for (let node = el?.closest<HTMLElement>('*') ?? null; node && node !== document.body; node = node.parentElement) {
    const style = getComputedStyle(node)
    if (/(auto|scroll)/.test(style.overflowY + style.overflowX) &&
      (node.scrollHeight > node.clientHeight + 2 || node.scrollWidth > node.clientWidth + 2)) return node
  }
  return null
}

function classify(el: Element | null): Grip {
  const base = { last: { x: 0, y: 0 } }
  if (!el || el.closest('[data-no-hand]')) return { kind: 'none', el: null, ...base }
  const range = el.closest<HTMLElement>('input[type="range"]')
  if (range) return { kind: 'slider', el: range, ...base }
  const drag = el.closest<HTMLElement>(DRAG)
  if (drag) return { kind: 'drag', el: drag, ...base }
  const click = el.closest<HTMLElement>(CLICK)
  if (click) return { kind: 'click', el: click, ...base }
  const scroll = scrollable(el)
  return scroll ? { kind: 'scroll', el: scroll, ...base } : { kind: 'none', el: null, ...base }
}

function send(el: HTMLElement, type: string, side: Side, p: Point) {
  const held = type === 'pointerdown' || type === 'pointermove'
  el.dispatchEvent(new PointerEvent(type, {
    pointerId: POINTER_ID[side], pointerType: 'hand', isPrimary: side === 'right', bubbles: true, cancelable: true, composed: true,
    clientX: p.x, clientY: p.y, buttons: held ? 1 : 0, button: type === 'pointermove' ? -1 : 0,
  }))
}

// Sliders don't move for synthetic events: set the value React-style and announce it.
function slide(input: HTMLInputElement, x: number) {
  const box = input.getBoundingClientRect()
  let ratio = Math.min(1, Math.max(0, (x - box.left) / box.width))
  if (getComputedStyle(input).direction === 'rtl') ratio = 1 - ratio
  const min = Number(input.min || 0), max = Number(input.max || 100)
  const step = input.step === 'any' ? 0 : Number(input.step || 1)
  let value = min + ratio * (max - min)
  if (step > 0) value = min + Math.round((value - min) / step) * step
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  setter?.call(input, String(value))
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

function setFlag(el: HTMLElement | null, name: string, on: boolean) {
  if (!el) return
  if (on) el.setAttribute(name, '')
  else el.removeAttribute(name)
}

const BONES = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]] as const

function drawSkeleton(canvas: HTMLCanvasElement, hands: HandState[]) {
  const ratio = Math.min(devicePixelRatio || 1, 2, Math.sqrt(4_000_000 / (innerWidth * innerHeight)))
  const w = Math.round(innerWidth * ratio), h = Math.round(innerHeight * ratio)
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h }
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.setTransform(w / innerWidth, 0, 0, h / innerHeight, 0, 0)
  ctx.clearRect(0, 0, innerWidth, innerHeight)
  ctx.lineCap = 'round'
  for (const hand of hands) {
    const p = hand.points
    const tint = hand.pressed ? '#90f7e1' : hand.side === 'left' ? '#a8dfff' : '#ffbf93'
    const outline = '#0b122080'
    ctx.beginPath()
    for (const [a, b] of BONES) { ctx.moveTo(p[a].x, p[a].y); ctx.lineTo(p[b].x, p[b].y) }
    // A dark outline keeps the joints and fine lines visible against bright backgrounds.
    ctx.strokeStyle = outline
    ctx.lineWidth = 4
    ctx.stroke()
    ctx.strokeStyle = tint
    ctx.lineWidth = 2
    ctx.stroke()
    ctx.beginPath()
    p.forEach(({ x, y }, i) => {
      const r = i % 4 === 0 ? 4.5 : 2.75
      ctx.moveTo(x + r, y)
      ctx.arc(x, y, r, 0, Math.PI * 2)
    })
    ctx.fillStyle = hand.pressed ? tint : '#fff'
    ctx.fill()
    ctx.strokeStyle = outline
    ctx.lineWidth = 1.25
    ctx.stroke()
  }
}

/**
 * Track up to two hands from `video` and drive the page with them: each hand gets a cursor,
 * hovers what it points at, pinches to press, drags handles and canvases, scrolls lists and moves
 * sliders. Two hands pinching one window resize it. Open-hand sweeps become `beyond:swipe` events.
 * Returns a stop function.
 */
export function startHands(video: HTMLVideoElement, settings: () => EngineSettings, view: EngineView): () => void {
  const worker = new Worker(new URL('./hand.worker.ts', import.meta.url), { type: 'module' })
  const size = () => ({ w: innerWidth, h: innerHeight })
  let config = settings()
  const trackers: Record<Side, HandTracker> = {
    right: new HandTracker(config, size()), left: new HandTracker(config, size()),
  }
  const tipFilters: Record<Side, [OneEuro, OneEuro]> = {
    right: [new OneEuro(2.4, 0.02), new OneEuro(2.4, 0.02)], left: [new OneEuro(2.4, 0.02), new OneEuro(2.4, 0.02)],
  }
  const glides: Record<Side, Glide> = { right: new Glide(), left: new Glide() }
  const tipGlides: Record<Side, Glide> = { right: new Glide(), left: new Glide() }
  const grips: Partial<Record<Side, Grip>> = {}
  const hovered: Partial<Record<Side, HTMLElement | null>> = {}
  const lastWrist: Partial<Record<Side, Point>> = {}
  const shown: Record<Side, Point & { pinch: number; target: Point & { pinch: number }; visible: boolean; held: boolean; over: boolean }> = {
    right: { x: 0, y: 0, pinch: 0, target: { x: 0, y: 0, pinch: 0 }, visible: false, held: false, over: false },
    left: { x: 0, y: 0, pinch: 0, target: { x: 0, y: 0, pinch: 0 }, visible: false, held: false, over: false },
  }
  let pair: { el: HTMLElement; d0: number; m0: Point } | null = null
  let stopped = false, busy = false, sentAt = 0, latency = 22, animation = 0
  let width = START_WIDTH[config.quality], widthFor = config.quality
  let ignoreThrough = -1
  const visible = () => !document.hidden && document.hasFocus() && !video.paused
  let state: HandsStatus = 'loading'
  const setStatus = (status: HandsStatus) => { if (state !== status) { state = status; handsStore.set({ status }) } }
  handsStore.set({ status: 'loading', hands: [] })
  const startup = window.setTimeout(() => fail(), 30000)

  function reconfigure() {
    const next = settings()
    if (JSON.stringify(next) === JSON.stringify(config)) return
    if (next.twoHands !== config.twoHands) worker.postMessage({ hands: next.twoHands ? 2 : 1 } satisfies Request)
    config = next
    for (const side of ['right', 'left'] as const) trackers[side].configure(config, size())
  }

  function release(side: Side, frame: Point, cancelled: boolean) {
    const grip = grips[side]
    delete grips[side]
    if (pair) endPair()
    if (!grip?.el) return
    if (grip.kind === 'drag') send(grip.el, cancelled ? 'pointercancel' : 'pointerup', side, frame)
    if (grip.kind === 'click') {
      setFlag(grip.el, 'data-hand-press', false)
      if (!cancelled && grip.el.isConnected && within(grip.el, frame, ASSIST)) {
        if (grip.el.matches('input, textarea, select')) grip.el.focus()
        grip.el.click()
        ripple(side)
      }
    }
    if (grip.kind === 'slider') grip.el.dispatchEvent(new Event('change', { bubbles: true }))
  }

  // A ring of light where a pinch clicked. Compositor-only; skipped for reduced motion or a slow device.
  function ripple(side: Side) {
    const ring = view.cursor(side)?.querySelector<HTMLElement>('.hand-ripple')
    if (!ring || matchMedia('(prefers-reduced-motion: reduce)').matches || config.quality === 'low') return
    ring.animate([{ transform: 'scale(.5)', opacity: .9 }, { transform: 'scale(2.4)', opacity: 0 }], { duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)' })
  }

  function windowOf(el: Element | null) { return el?.closest<HTMLElement>('[data-window-id]') ?? null }

  function endPair() {
    if (!pair) return
    pair.el.dispatchEvent(new CustomEvent('beyond:window-gesture', { detail: { phase: 'end' } }))
    pair = null
  }

  function press(side: Side, p: Point) {
    const other: Side = side === 'right' ? 'left' : 'right'
    const target = elementAt(p)
    const otherGrip = grips[other]
    const win = windowOf(target)
    // A second hand pinching the same window turns both into a two-handed resize.
    // ...unless both hands are on a drawing surface: then each hand draws its own stroke.
    if (win && otherGrip && !target?.closest('[data-hand-pointer]') && windowOf(otherGrip.el ?? elementAt(otherGrip.last)) === win &&
      otherGrip.kind !== 'slider' && win.dataset.maximized !== 'true') {
      if (otherGrip.kind === 'drag' && otherGrip.el) send(otherGrip.el, 'pointercancel', other, otherGrip.last)
      if (otherGrip.kind === 'click') setFlag(otherGrip.el, 'data-hand-press', false)
      grips[other] = { kind: 'none', el: null, last: otherGrip.last }
      grips[side] = { kind: 'none', el: null, last: p }
      const q = otherGrip.last
      pair = { el: win, d0: Math.max(40, Math.hypot(p.x - q.x, p.y - q.y)), m0: { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 } }
      win.dispatchEvent(new CustomEvent('beyond:window-gesture', { detail: { phase: 'start' } }))
      return
    }
    const assisted = hovered[side]
    const grip = classify(target)
    if (grip.kind === 'none' && !target?.closest('[data-no-hand]') &&
      assisted?.matches(CLICK) && !assisted.closest('[data-no-hand]') && within(assisted, p, ASSIST)) {
      grip.kind = 'click'
      grip.el = assisted
    }
    grip.last = p
    grips[side] = grip
    if (!grip.el) return
    if (grip.kind === 'drag') send(grip.el, 'pointerdown', side, p)
    if (grip.kind === 'click') setFlag(grip.el, 'data-hand-press', true)
    if (grip.kind === 'slider') slide(grip.el as HTMLInputElement, p.x)
  }

  function move(side: Side, p: Point) {
    const grip = grips[side]
    if (!grip) return
    if (grip.el && grip.kind === 'drag') send(grip.el, 'pointermove', side, p)
    if (grip.el && grip.kind === 'slider') slide(grip.el as HTMLInputElement, p.x)
    if (grip.el && grip.kind === 'scroll') grip.el.scrollBy({ left: grip.last.x - p.x, top: grip.last.y - p.y })
    grip.last = p
  }

  function hover(side: Side, p: Point | null) {
    const previous = hovered[side] ?? null
    // While pinched, keep the highlight on what the pinch started on.
    const hit = p && elementAt(p)
    const next = !p || hit?.closest('[data-no-hand]') ? null : grips[side] ? previous : hit?.closest<HTMLElement>(HOVER) ?? nearTarget(p)
    if (next === previous) return
    hovered[side] = next
    if (previous && !Object.values(hovered).includes(previous)) setFlag(previous, 'data-hand-hover', false)
    if (next) setFlag(next, 'data-hand-hover', true)
  }

  function handle(side: Side, f: HandFrame) {
    const p = clampToView(f)
    if (f.phase === 'down') press(side, p)
    // Held moves are sent from the display loop, at the predicted point, so drags glide.
    else if (f.phase === 'up' || f.phase === 'cancel') release(side, p, f.phase === 'cancel')
    if (f.swipe && config.swipe) window.dispatchEvent(new CustomEvent<{ direction: Swipe; side: Side }>('beyond:swipe', { detail: { direction: f.swipe, side } }))
    hover(side, f.phase === 'cancel' ? null : p)
  }

  function lose(side: Side) {
    const f = trackers[side].lose()
    if (f) handle(side, f)
    hover(side, null)
    delete lastWrist[side]
    tipFilters[side].forEach(filter => filter.reset())
    glides[side].reset()
    tipGlides[side].reset()
    shown[side].visible = false
    const cursor = view.cursor(side)
    if (cursor) cursor.hidden = true
  }

  function clearHands() {
    for (const side of ['right', 'left'] as const) if (shown[side].visible) lose(side)
    if (handsStore.get().hands.length) {
      handsStore.set({ hands: [] })
      const canvas = view.skeleton()
      if (canvas) drawSkeleton(canvas, [])
    }
  }

  function interrupt() {
    ignoreThrough = performance.now()
    clearHands()
  }

  function results(data: Extract<Result, { type: 'hands' }>) {
    reconfigure()
    const screen = size()
    const frame = { w: data.width, h: data.height }
    const sides = assignSides(config.twoHands ? data.hands : data.hands.slice(0, 1), lastWrist)
    const states: HandState[] = []
    for (const side of ['right', 'left'] as const) {
      const hand = sides[side]
      if (!hand) {
        if (shown[side].visible) lose(side)
        continue
      }
      const wrist = lastWrist[side]
      const [x,y] = hand.points[0]
      if (wrist && Math.hypot(wrist.x - x, wrist.y - y) > 0.25) lose(side)
      lastWrist[side] = { x, y }
      const reached = hand.points.map(point => toScreen(point, frame, screen, config.reach))
      const f = trackers[side].update(reached, data.time)
      handle(side, f)
      // Undo cursor gain on the smoothed joints so the overlay stays on the video.
      const onPicture = config.reach === 1 ? f.points : f.points.map(({x,y}) => ({
        x: screen.w / 2 + (x - screen.w / 2) * config.reach,
        y: screen.h / 2 + (y - screen.h / 2) * config.reach,
      }))
      const [tx, ty] = tipFilters[side]
      const tip = { x: tx.filter(reached[8].x, data.time), y: ty.filter(reached[8].y, data.time) }
      states.push({ side, x: f.x, y: f.y, tip, pinch: f.pinch, pressed: f.pressed, open: f.open, points: onPicture, time: data.time })
      const s = shown[side]
      s.visible = true
      s.target = { x: f.x, y: f.y, pinch: f.pinch }
      glides[side].sample(f.x, f.y, data.time)
      tipGlides[side].sample(tip.x, tip.y, data.time)
      s.held = f.pressed
      s.over = !!hovered[side]
    }
    if (pair) {
      const [r, l] = [states.find(h => h.side === 'right'), states.find(h => h.side === 'left')]
      if (r?.pressed && l?.pressed) {
        const d = Math.hypot(r.x - l.x, r.y - l.y)
        pair.el.dispatchEvent(new CustomEvent('beyond:window-gesture', {
          detail: { phase: 'move', scale: d / pair.d0, dx: (r.x + l.x) / 2 - pair.m0.x, dy: (r.y + l.y) / 2 - pair.m0.y },
        }))
      }
    }
    handsStore.set({ hands: states })
    const canvas = view.skeleton()
    if (canvas) drawSkeleton(canvas, states)
  }

  // Every display frame, between camera samples: cursors, held drags and the positions games read
  // all follow the predicted point. Only values that changed are written, to spare style work.
  function paint(now: number) {
    const live = handsStore.get().hands
    for (const side of ['right', 'left'] as const) {
      const s = shown[side]
      const predicted = s.visible ? glides[side].at(now) : null
      const at = predicted && clampToView(predicted)
      const moved = !!at && (at.x !== s.x || at.y !== s.y)
      if (at && moved) {
        if (grips[side]) move(side, at)
        s.x = at.x
        s.y = at.y
      }
      const state = live.find(h => h.side === side)
      if (state && at) {
        state.x = at.x
        state.y = at.y
        state.tip = tipGlides[side].at(now) ?? state.tip
      }
      const el = view.cursor(side)
      if (!el) continue
      if (moved) el.style.transform = `translate3d(${s.x}px, ${s.y}px, 0)`
      if (s.pinch !== s.target.pinch) { s.pinch = s.target.pinch; el.style.setProperty('--pinch', s.pinch.toFixed(3)) }
      const look = s.held ? 'held' : s.over ? 'target' : 'free'
      if (el.dataset.state !== look) el.dataset.state = look
      if (el.hidden === s.visible) el.hidden = !s.visible
    }
  }

  // Every display frame: draw cursors, drop hands that vanished, pause when the tab can't be seen.
  function tick(now: number) {
    if (stopped) return
    animation = requestAnimationFrame(tick)
    if (!visible()) { setStatus('paused'); interrupt(); return }
    if (state === 'paused') setStatus('ready')
    const last = handsStore.get().hands[0]
    if (last && now - last.time > LOST_MS) clearHands()
    paint(now)
  }

  // Detect on the camera's own clock: each new camera frame goes to the worker as soon as it
  // arrives, one at a time, so tracking runs at the camera's rate with the least delay.
  const hasFrameCallback = 'requestVideoFrameCallback' in HTMLVideoElement.prototype
  function nextFrame() {
    if (stopped) return
    if (hasFrameCallback) video.requestVideoFrameCallback(capture)
    else window.setTimeout(capture, 33)
  }
  async function capture() {
    if (stopped) return
    nextFrame()
    if (busy || !visible() || video.readyState < 2 || !video.videoWidth) return
    if (widthFor !== config.quality) { width = START_WIDTH[config.quality]; widthFor = config.quality }
    busy = true
    sentAt = performance.now()
    try {
      const w = Math.min(video.videoWidth, width)
      const h = Math.round(w * video.videoHeight / video.videoWidth)
      const image = await createImageBitmap(video, { resizeWidth: w, resizeHeight: h, resizeQuality: 'medium' })
      if (stopped || !visible() || sentAt <= ignoreThrough) { image.close(); busy = false; return }
      worker.postMessage({ frame: image, time: sentAt } satisfies Request, [image])
    } catch {
      busy = false
    }
  }

  // Keep detection under ~30 ms: shrink the frame on a slow device, grow it again when there's room.
  function adapt(ms: number) {
    latency += (ms - latency) * 0.1
    const i = WIDTHS.indexOf(width)
    const cap = WIDTHS.indexOf(MAX_WIDTH[config.quality])
    if (latency > 30 && i > 0) { width = WIDTHS[i - 1]; latency = 22 }
    else if (latency < 14 && i >= 0 && i < cap) { width = WIDTHS[i + 1]; latency = 22 }
  }

  function fail() {
    if (stopped) return
    stop()
    handsStore.set({ status: 'error', hands: [] })
  }

  function stop() {
    if (stopped) return
    stopped = true
    clearTimeout(startup)
    cancelAnimationFrame(animation)
    window.removeEventListener('blur', interrupt)
    clearHands()
    worker.terminate()
    handsStore.set({ status: 'off', hands: [] })
  }

  window.addEventListener('blur', interrupt)
  worker.onerror = fail
  worker.onmessageerror = fail
  worker.onmessage = ({ data }: MessageEvent<Result>) => {
    if (stopped) return
    if (data.type === 'error') { busy = false; return fail() }
    if (data.type === 'ready') {
      clearTimeout(startup)
      handsStore.set({ gpu: data.gpu })
      setStatus('ready')
      if (!config.twoHands) worker.postMessage({ hands: 1 } satisfies Request)
      animation = requestAnimationFrame(tick)
      nextFrame()
      return
    }
    busy = false
    const elapsed = performance.now() - sentAt
    adapt(elapsed)
    if (data.time <= ignoreThrough || !visible() || elapsed > LOST_MS) return clearHands()
    const last = handsStore.get().hands[0]
    if (last && data.time - last.time > LOST_MS) clearHands()
    results(data)
  }
  return stop
}
