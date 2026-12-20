import { euroFor, OneEuro } from './filters'

export interface Point { x: number; y: number }
export type Swipe = 'left' | 'right' | 'up' | 'down'
/** hover: tracked, not pinched. down/move/up: a pinch. cancel: the hand was lost mid-pinch. */
export type Phase = 'hover' | 'down' | 'move' | 'up' | 'cancel'

export interface HandSettings {
  /** 0..1. Higher registers a pinch with the fingers further apart. */
  sensitivity: number
  /** 0..1. Higher is steadier, lower follows faster. */
  smoothing: number
}

export interface HandFrame extends Point {
  phase: Phase
  /** 0 open .. 1 fully closed, for drawing the cursor. */
  pinch: number
  pressed: boolean
  /** An open hand (at least three fingers stretched out), not pinching. */
  open: boolean
  swipe: Swipe | null
  /** The 21 landmarks after smoothing, in the same units as the input. */
  points: Point[]
}

// MediaPipe hand landmarks.
const WRIST = 0, THUMB_TIP = 4, INDEX_TIP = 8, MIDDLE_MCP = 9
const FINGERS = [[6, 8], [10, 12], [14, 16], [18, 20]] as const // [middle joint, tip]

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

/** Hand size: wrist to middle knuckle. Stays put while the fingers move, so the pinch reads the same near or far. */
export function handSize(p: readonly Point[]) { return dist(p[WRIST], p[MIDDLE_MCP]) || 1 }
/** Thumb-to-index distance in hand sizes. */
export function pinchGap(p: readonly Point[]) { return dist(p[THUMB_TIP], p[INDEX_TIP]) / handSize(p) }
export function extendedFingers(p: readonly Point[]) {
  return FINGERS.filter(([joint, tip]) => dist(p[WRIST], p[tip]) > 1.15 * dist(p[WRIST], p[joint])).length
}
/** Pinch closes below `down` and opens above `up`; the gap between them stops flicker. */
export function thresholds(sensitivity: number) {
  const down = 0.24 + 0.12 * clamp01(sensitivity)
  return { down, up: down + 0.18 }
}

const SWIPE_WINDOW_MS = 240
const SWIPE_COOLDOWN_MS = 800

/**
 * One hand over time. Every landmark is smoothed (One Euro) before anything is read from it,
 * so the pinch, the pointer and the open-hand test all see the same steady hand.
 */
export class HandTracker {
  private filters: OneEuro[] = []
  private pressed = false
  private armed = false
  private last: Point | null = null
  private trail: { x: number; y: number; t: number }[] = []
  private nextSwipe = 0

  constructor(private settings: HandSettings, private screen: { w: number; h: number }) {
    this.configure(settings, screen)
  }

  configure(settings: HandSettings, screen = this.screen) {
    this.settings = settings
    this.screen = screen
    const { minCutoff, beta } = euroFor(settings.smoothing)
    for (const f of this.filters) { f.minCutoff = minCutoff; f.beta = beta }
  }

  get isPressed() { return this.pressed }

  private smooth(points: readonly Point[], time: number): Point[] {
    if (this.filters.length !== points.length * 2) {
      const { minCutoff, beta } = euroFor(this.settings.smoothing)
      this.filters = Array.from({ length: points.length * 2 }, () => new OneEuro(minCutoff, beta))
    }
    return points.map((q, i) => ({ x: this.filters[2 * i].filter(q.x, time), y: this.filters[2 * i + 1].filter(q.y, time) }))
  }

  /** `points` are the 21 landmarks in screen pixels; `time` in ms. */
  update(points: readonly Point[], time: number): HandFrame {
    const p = this.smooth(points, time)
    const gap = pinchGap(p)
    const { down, up } = thresholds(this.settings.sensitivity)
    const pinch = clamp01((up + 0.22 - gap) / (up + 0.22 - down))

    // The pointer is where thumb and index meet: that point barely moves as the pinch closes.
    // Through the last part of the closing, hold it steadier so the press lands where you aimed.
    const mid = { x: (p[THUMB_TIP].x + p[INDEX_TIP].x) / 2, y: (p[THUMB_TIP].y + p[INDEX_TIP].y) / 2 }
    const hold = !this.pressed && this.last && gap < up ? 0.35 : 1
    const at = this.last ? { x: this.last.x + (mid.x - this.last.x) * hold, y: this.last.y + (mid.y - this.last.y) * hold } : mid
    this.last = at

    if (gap > up) this.armed = true
    let phase: Phase = this.pressed ? 'move' : 'hover'
    if (!this.pressed && this.armed && gap < down) { this.pressed = true; phase = 'down' }
    else if (this.pressed && gap > up) { this.pressed = false; phase = 'up' }

    const open = !this.pressed && extendedFingers(p) >= 3
    // Swipes read the raw palm: smoothing would blunt a quick sweep.
    const swipe = this.swipe(points[MIDDLE_MCP], time, open)
    return { ...at, phase, pinch, pressed: this.pressed, open, swipe, points: p }
  }

  /** The hand left the picture. Returns a cancel frame if it was mid-pinch, so nothing stays held. */
  lose(): HandFrame | null {
    const held = this.pressed && this.last ? { ...this.last } : null
    for (const f of this.filters) f.reset()
    this.pressed = this.armed = false
    this.last = null
    this.trail = []
    return held && { ...held, phase: 'cancel', pinch: 0, pressed: false, open: false, swipe: null, points: [] }
  }

  // A quick sweep of an open hand: far enough, straight enough, within a short window.
  private swipe(p: Point, t: number, eligible: boolean): Swipe | null {
    if (!eligible) { this.trail = []; return null }
    this.trail.push({ ...p, t })
    while (this.trail.length && t - this.trail[0].t > SWIPE_WINDOW_MS) this.trail.shift()
    if (t < this.nextSwipe || this.trail.length < 3) return null
    const first = this.trail[0]
    const dx = p.x - first.x, dy = p.y - first.y
    let swipe: Swipe | null = null
    if (Math.abs(dx) > 0.16 * this.screen.w && Math.abs(dx) > 1.8 * Math.abs(dy)) swipe = dx > 0 ? 'right' : 'left'
    else if (Math.abs(dy) > 0.2 * this.screen.h && Math.abs(dy) > 1.8 * Math.abs(dx)) swipe = dy > 0 ? 'down' : 'up'
    if (swipe) { this.nextSwipe = t + SWIPE_COOLDOWN_MS; this.trail = [] }
    return swipe
  }
}
