import { describe, expect, it } from 'vitest'
import { HandTracker, isOpen, pinchGap, thresholds, type Point } from './hand'
import { OneEuro } from './filters'

const screen = { w: 1440, h: 900 }

// A palm 100 px wide centred on (cx, cy), fingers up, thumb `gap` palm widths from the index tip.
function hand(cx: number, cy: number, gap: number, open = true): Point[] {
  const s = 100
  const p: Point[] = Array.from({ length: 21 }, () => ({ x: cx, y: cy }))
  p[0] = { x: cx, y: cy + s }
  p[5] = { x: cx - s / 2, y: cy }
  p[9] = { x: cx, y: cy }
  p[17] = { x: cx + s / 2, y: cy }
  for (const [joint, tip, fx] of [[6, 8, -s / 2], [10, 12, -s / 6], [14, 16, s / 6], [18, 20, s / 2]]) {
    p[joint] = { x: cx + fx, y: cy - s * 0.6 }
    p[tip] = { x: cx + fx, y: open ? cy - s * 1.1 : cy - s * 0.3 }
  }
  p[4] = { x: p[8].x - gap * s, y: p[8].y }
  return p
}

function feed(tracker: HandTracker, gaps: number[], start = 0) {
  return gaps.map((gap, i) => tracker.update(hand(700, 450, gap), start + i * 33))
}

describe('hand measures', () => {
  it('measures the pinch in palm widths and spots an open palm', () => {
    expect(pinchGap(hand(0, 0, 0.5))).toBeCloseTo(0.5)
    expect(isOpen(hand(0, 0, 0.5))).toBe(true)
    expect(isOpen(hand(0, 0, 0.5, false))).toBe(false)
  })
})

describe('HandTracker', () => {
  it('never clicks for a hand that arrives already pinched', () => {
    const t = new HandTracker({ sensitivity: 0.5, smoothing: 0.5 }, screen)
    expect(feed(t, [0.1, 0.1, 0.1, 0.1]).some(f => f.pressed)).toBe(false)
  })

  it('presses after two closed frames and releases after two open ones', () => {
    const t = new HandTracker({ sensitivity: 0.5, smoothing: 0.5 }, screen)
    const phases = feed(t, [0.7, 0.1, 0.1, 0.4, 0.38, 0.7, 0.7, 0.7]).map(f => f.phase)
    expect(phases).toEqual(['hover', 'hover', 'down', 'move', 'move', 'move', 'up', 'hover'])
  })

  it('holds a drag through a trembling half-open pinch', () => {
    const t = new HandTracker({ sensitivity: 0.5, smoothing: 0.5 }, screen)
    const frames = feed(t, [0.7, 0.1, 0.1, 0.42, 0.1, 0.43, 0.1])
    expect(frames.slice(2).every(f => f.pressed)).toBe(true)
  })

  it('lets sensitivity move the pinch threshold', () => {
    expect(thresholds(1).down).toBeGreaterThan(thresholds(0).down)
    const eager = new HandTracker({ sensitivity: 1, smoothing: 0.5 }, screen)
    const strict = new HandTracker({ sensitivity: 0, smoothing: 0.5 }, screen)
    expect(feed(eager, [0.7, 0.3, 0.3]).at(-1)!.pressed).toBe(true)
    expect(feed(strict, [0.7, 0.3, 0.3]).at(-1)!.pressed).toBe(false)
  })

  it('reports a fast open-hand sweep once, then cools down', () => {
    const t = new HandTracker({ sensitivity: 0.5, smoothing: 0.5 }, screen)
    const swipes = [300, 420, 540, 660, 780, 900, 1020].map((x, i) => t.update(hand(x, 450, 0.8), i * 33).swipe)
    expect(swipes.filter(Boolean)).toEqual(['right'])
    const up = [800, 680, 560, 440, 320].map((y, i) => t.update(hand(700, y, 0.8), 1000 + i * 33).swipe)
    expect(up.filter(Boolean)).toEqual(['up'])
  })

  it('ignores sweeps while pinched or with a closed hand', () => {
    const t = new HandTracker({ sensitivity: 0.5, smoothing: 0.5 }, screen)
    feed(t, [0.7, 0.1, 0.1])
    const moved = [300, 500, 700, 900, 1100].map((x, i) => t.update(hand(x, 450, 0.1), 200 + i * 33).swipe)
    expect(moved.filter(Boolean)).toEqual([])
    const fist = new HandTracker({ sensitivity: 0.5, smoothing: 0.5 }, screen)
    const curled = [300, 500, 700, 900, 1100].map((x, i) => fist.update(hand(x, 450, 0.8, false), i * 33).swipe)
    expect(curled.filter(Boolean)).toEqual([])
  })

  it('cancels a held pinch when the hand is lost', () => {
    const t = new HandTracker({ sensitivity: 0.5, smoothing: 0.5 }, screen)
    feed(t, [0.7, 0.1, 0.1])
    expect(t.lose()?.phase).toBe('cancel')
    expect(t.lose()).toBeNull()
    expect(feed(t, [0.1, 0.1, 0.1]).some(f => f.pressed)).toBe(false)
  })

  it('steadies a resting hand', () => {
    const t = new HandTracker({ sensitivity: 0.5, smoothing: 0.7 }, screen)
    const noise = [3, -4, 2, -3, 4, -2, 3, -4, 2, -3, 4, -2, 3, -4, 2, -3]
    const xs = noise.map((n, i) => t.update(hand(700 + n, 450, 0.8), i * 33).x)
    const spread = (v: number[]) => Math.max(...v) - Math.min(...v)
    expect(spread(xs.slice(4))).toBeLessThan(spread(noise) / 3)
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
