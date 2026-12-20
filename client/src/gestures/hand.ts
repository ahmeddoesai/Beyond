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
  /** A flat, open palm (all four fingers extended). */
  open: boolean
  swipe: Swipe | null
}

// MediaPipe hand landmarks.
const WRIST = 0, THUMB_TIP = 4, INDEX_MCP = 5, INDEX_TIP = 8, MIDDLE_MCP = 9, PINKY_MCP = 17
const FINGERS = [[6, 8], [10, 12], [14, 16], [18, 20]] as const // [middle joint, tip]

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

/** Palm width in the same units as the points, robust to the hand turning sideways. */
export function palmSize(p: readonly Point[]) {
  return Math.max(dist(p[INDEX_MCP], p[PINKY_MCP]), 0.8 * dist(p[WRIST], p[MIDDLE_MCP]))
}
/** Thumb-to-index distance in palm widths, so it doesn't change with distance to the camera. */
export function pinchGap(p: readonly Point[]) { return dist(p[THUMB_TIP], p[INDEX_TIP]) / palmSize(p) }
export function isOpen(p: readonly Point[]) {
  return FINGERS.every(([joint, tip]) => dist(p[WRIST], p[tip]) > 1.12 * dist(p[WRIST], p[joint]))
}
export function thresholds(sensitivity: number) {
  const down = 0.2 + 0.16 * clamp01(sensitivity)
  return { down, up: down + 0.14 }
}

const SWIPE_WINDOW_MS = 240
const SWIPE_COOLDOWN_MS = 800

export class HandTracker {
  private fx = new OneEuro()
  private fy = new OneEuro()
  private pressed = false
  private armed = false
  private below = 0
  private above = 0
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
    for (const f of [this.fx, this.fy]) { f.minCutoff = minCutoff; f.beta = beta }
  }

  get isPressed() { return this.pressed }

  /** `points` are the 21 landmarks already in screen pixels; `time` in ms. */
  update(points: readonly Point[], time: number): HandFrame {
    const gap = pinchGap(points)
    const { down, up } = thresholds(this.settings.sensitivity)
    const pinch = clamp01((0.62 - gap) / (0.62 - down))
    // Aim where thumb and index meet: that point barely moves as the pinch closes.
    const raw = { x: (points[THUMB_TIP].x + points[INDEX_TIP].x) / 2, y: (points[THUMB_TIP].y + points[INDEX_TIP].y) / 2 }
    let target = raw
    // Through the pinch onset, follow the hand slowly so the press lands where you aimed.
    if (!this.pressed && pinch > 0.4 && this.last) {
      target = { x: this.last.x + (raw.x - this.last.x) * 0.3, y: this.last.y + (raw.y - this.last.y) * 0.3 }
    }
    const x = this.fx.filter(target.x, time)
    const y = this.fy.filter(target.y, time)
    this.last = { x, y }

    // Two frames on the far side of a threshold, with a gap between the thresholds,
    // so a trembling hand neither double-clicks nor drops a drag.
    if (gap > up) { this.armed = true; this.above++; this.below = 0 }
    else if (gap < down) { this.below++; this.above = 0 }
    else { this.below = 0; this.above = 0 }

    let phase: Phase = this.pressed ? 'move' : 'hover'
    if (!this.pressed && this.armed && this.below >= 2) { this.pressed = true; phase = 'down' }
    else if (this.pressed && this.above >= 2) { this.pressed = false; phase = 'up' }

    const open = isOpen(points)
    const swipe = this.swipe(raw, time, open && !this.pressed)
    return { x, y, phase, pinch, pressed: this.pressed, open, swipe }
  }

  /** The hand left the picture. Returns a cancel frame if it was mid-pinch, so nothing stays held. */
  lose(): HandFrame | null {
    const held = this.pressed && this.last ? { ...this.last } : null
    this.fx.reset(); this.fy.reset()
    this.pressed = this.armed = false
    this.below = this.above = 0
    this.last = null
    this.trail = []
    return held && { ...held, phase: 'cancel', pinch: 0, pressed: false, open: false, swipe: null }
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
