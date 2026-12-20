import { describe, expect, it } from 'vitest'
import { extendedFingers, HandTracker, pinchGap, thresholds, type HandFrame, type Point } from './hand'
import { Glide, OneEuro } from './filters'

const screen = { w: 1440, h: 900 }

// A hand of size 100 px (wrist to middle knuckle) around (cx, cy), fingers up,
// with the thumb tip `gap` hand sizes from the index tip.
function hand(cx: number, cy: number, gap: number, open = true): Point[] {
  const s = 100
  const p: Point[] = Array.from({ length: 21 }, () => ({ x: cx, y: cy }))
  p[0] = { x: cx, y: cy + s }
  p[5] = { x: cx - s / 2, y: cy }
  p[9] = { x: cx, y: cy }
  p[13] = { x: cx + s / 4, y: cy }
  p[17] = { x: cx + s / 2, y: cy }
  for (const [joint, tip, fx] of [[6, 8, -s / 2], [10, 12, -s / 6], [14, 16, s / 6], [18, 20, s / 2]]) {
    p[joint] = { x: cx + fx, y: cy - s * 0.6 }
    p[tip] = { x: cx + fx, y: open ? cy - s * 1.1 : cy - s * 0.3 }
  }
  p[4] = { x: p[8].x - gap * s, y: p[8].y }
  return p
}

const settings = { sensitivity: 0.5, smoothing: 0.6 }
function feed(tracker: HandTracker, gaps: number[], start = 0): HandFrame[] {
  return gaps.map((gap, i) => tracker.update(hand(700, 450, gap), start + i * 33))
}
const firstIndex = (frames: HandFrame[], phase: string) => frames.findIndex(f => f.phase === phase)

describe('hand measures', () => {
  it('measures the pinch in hand sizes and counts stretched fingers', () => {
    expect(pinchGap(hand(0, 0, 0.5))).toBeCloseTo(0.5)
    expect(extendedFingers(hand(0, 0, 0.5))).toBe(4)
    expect(extendedFingers(hand(0, 0, 0.5, false))).toBe(0)
  })
})

describe('HandTracker', () => {
  it('never clicks for a hand that arrives already pinched', () => {
    const t = new HandTracker(settings, screen)
    expect(feed(t, Array(8).fill(0.08)).some(f => f.pressed)).toBe(false)
  })

  it('presses within a few frames of closing and releases within a few of opening', () => {
    const t = new HandTracker(settings, screen)
    const frames = feed(t, [0.8, 0.8, 0.8, ...Array(6).fill(0.05), ...Array(6).fill(0.8)])
    const down = firstIndex(frames, 'down'), up = firstIndex(frames, 'up')
    expect(down).toBeGreaterThan(2)
    expect(down).toBeLessThanOrEqual(6)
    expect(up).toBeGreaterThan(8)
    expect(up).toBeLessThanOrEqual(12)
    expect(frames.filter(f => f.phase === 'down')).toHaveLength(1)
  })

  it('holds a drag through a trembling half-open pinch', () => {
    const t = new HandTracker(settings, screen)
    const frames = feed(t, [0.8, 0.8, ...Array(5).fill(0.05), 0.35, 0.1, 0.38, 0.12, 0.36, 0.1])
    const down = firstIndex(frames, 'down')
    expect(down).toBeGreaterThan(0)
    expect(frames.slice(down).every(f => f.pressed)).toBe(true)
  })

  it('lets sensitivity move the pinch threshold', () => {
    expect(thresholds(1).down).toBeGreaterThan(thresholds(0).down)
    const eager = new HandTracker({ ...settings, sensitivity: 1 }, screen)
    const strict = new HandTracker({ ...settings, sensitivity: 0 }, screen)
    expect(feed(eager, [0.8, 0.8, ...Array(8).fill(0.31)]).at(-1)!.pressed).toBe(true)
    expect(feed(strict, [0.8, 0.8, ...Array(8).fill(0.31)]).at(-1)!.pressed).toBe(false)
  })

  it('reports a fast open-hand sweep once, then cools down', () => {
    const t = new HandTracker(settings, screen)
    const swipes = [300, 420, 540, 660, 780, 900, 1020].map((x, i) => t.update(hand(x, 450, 0.8), i * 33).swipe)
    expect(swipes.filter(Boolean)).toEqual(['right'])
    const up = [800, 680, 560, 440, 320].map((y, i) => t.update(hand(700, y, 0.8), 1000 + i * 33).swipe)
    expect(up.filter(Boolean)).toEqual(['up'])
  })

  it('ignores sweeps while pinched or with a closed hand', () => {
    const t = new HandTracker(settings, screen)
    feed(t, [0.8, 0.8, ...Array(6).fill(0.05)])
    const moved = [300, 500, 700, 900, 1100].map((x, i) => t.update(hand(x, 450, 0.05), 300 + i * 33).swipe)
    expect(moved.filter(Boolean)).toEqual([])
    const fist = new HandTracker(settings, screen)
    const curled = [300, 500, 700, 900, 1100].map((x, i) => fist.update(hand(x, 450, 0.8, false), i * 33).swipe)
    expect(curled.filter(Boolean)).toEqual([])
  })

  it('cancels a held pinch when the hand is lost, and starts fresh after', () => {
    const t = new HandTracker(settings, screen)
    feed(t, [0.8, 0.8, ...Array(6).fill(0.05)])
    expect(t.lose()?.phase).toBe('cancel')
    expect(t.lose()).toBeNull()
    expect(feed(t, Array(8).fill(0.05), 1000).some(f => f.pressed)).toBe(false)
  })

  it('steadies a resting hand and still follows a deliberate move', () => {
    const t = new HandTracker(settings, screen)
    const noise = [3, -4, 2, -3, 4, -2, 3, -4, 2, -3, 4, -2, 3, -4, 2, -3]
    const xs = noise.map((n, i) => t.update(hand(700 + n, 450, 0.8), i * 33).x)
    const spread = (v: number[]) => Math.max(...v) - Math.min(...v)
    expect(spread(xs.slice(4))).toBeLessThan(spread(noise) / 2)
    const moved = [0, 1, 2, 3, 4, 5, 6, 7].map(i => t.update(hand(900, 450, 0.8), 600 + i * 33).x)
    expect(moved.at(-1)!).toBeGreaterThan(800) // the pointer sits between thumb and index tips: 810 here
  })
})

describe('OneEuro', () => {
  it('passes the first value and converges on a constant', () => {
    const f = new OneEuro()
    expect(f.filter(10, 0)).toBe(10)
    let v = 0
    for (let i = 1; i < 60; i++) v = f.filter(50, i * 16)
    expect(v).toBeCloseTo(50, 0)
  })
})

describe('Glide', () => {
  it('leads a moving hand between samples and holds a still one', () => {
    const g = new Glide()
    for (let t = 0; t <= 100; t += 33) g.sample(t, 50, t) // 1 px/ms to the right
    g.at(99) // settle the easing on the last sample
    const ahead = g.at(130)!
    expect(ahead.x).toBeGreaterThan(99)
    expect(ahead.x).toBeLessThan(99 + 80)
    const still = new Glide()
    for (let t = 0; t <= 100; t += 33) still.sample(10, 10, t)
    expect(still.at(140)).toEqual({ x: 10, y: 10 })
  })
})
