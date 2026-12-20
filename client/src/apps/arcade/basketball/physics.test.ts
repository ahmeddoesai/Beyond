import { describe, expect, it } from 'vitest'
import {
  advance, assistThrow, boardX, collideCircle, collideSegment, estimateThrow, GRAVITY, hoopCrossing, RIM_HALF, streakMultiplier,
  type Body, type Sample,
} from './physics'

const ball = (x: number, y: number, vx = 0, vy = 0): Body => ({ x, y, vx, vy, r: 3.3 })

describe('estimateThrow', () => {
  it('measures steady movement over the last 100 ms', () => {
    const samples: Sample[] = []
    for (let t = 0; t <= 400; t += 8) samples.push({ t, x: 10 + t * 0.15, y: 80 - t * 0.1 })
    const v = estimateThrow(samples, 400)
    expect(v.x).toBeCloseTo(150, 5)
    expect(v.y).toBeCloseTo(-100, 5)
  })

  it('smooths the 30 Hz staircase of hand tracking', () => {
    const samples: Sample[] = []
    for (let t = 0; t <= 300; t += 1000 / 120) {
      const frame = Math.floor(t / 33) * 33
      samples.push({ t, x: frame * 0.12, y: 0 })
    }
    expect(estimateThrow(samples, 300).x).toBeGreaterThan(100)
    expect(estimateThrow(samples, 300).x).toBeLessThan(140)
  })

  it('ignores older movement, caps the speed and handles too few samples', () => {
    const samples: Sample[] = [{ t: 0, x: 100, y: 0 }, { t: 100, x: 0, y: 0 }, { t: 200, x: 0, y: 0 }, { t: 300, x: 0, y: 0 }]
    expect(estimateThrow(samples, 300).x).toBeCloseTo(0, 5)
    const fast = [{ t: 0, x: 0, y: 0 }, { t: 50, x: 0, y: -100 }, { t: 100, x: 0, y: -200 }]
    expect(Math.hypot(estimateThrow(fast, 100, 100, 240).x, estimateThrow(fast, 100, 100, 240).y)).toBeCloseTo(240, 5)
    expect(estimateThrow([], 0)).toEqual({ x: 0, y: 0 })
    expect(estimateThrow([{ t: 5, x: 1, y: 1 }], 5)).toEqual({ x: 0, y: 0 })
  })
})

describe('collisions', () => {
  it('bounces off a rim knot with restitution and pushes the ball out', () => {
    const b = ball(0, -3.5, 0, 100)
    const impact = collideCircle(b, { x: 0, y: 0 }, 0.75, 0.5)
    expect(impact).toBeCloseTo(100)
    expect(b.vy).toBeCloseTo(-50)
    expect(Math.hypot(b.x, b.y)).toBeCloseTo(4.05)
    const miss = ball(10, 10, 5, 5)
    expect(collideCircle(miss, { x: 0, y: 0 }, 0.75, 0.5)).toBe(0)
    expect(miss).toEqual(ball(10, 10, 5, 5))
  })

  it('bounces off the backboard face and its corner', () => {
    const face = ball(97, 50, 120, 0)
    expect(collideSegment(face, { x: 100, y: 30 }, { x: 100, y: 60 }, 0.6)).toBeCloseTo(120)
    expect(face.vx).toBeCloseTo(-72)
    expect(face.x).toBeCloseTo(96.7)
    const corner = ball(100, 63, 0, -80)
    collideSegment(corner, { x: 100, y: 30 }, { x: 100, y: 60 }, 0.6)
    expect(corner.vy).toBeGreaterThan(0)
  })

  it('reports which way the ball crosses the hoop', () => {
    expect(hoopCrossing(49, 51, 100, 50, 95, 105)).toBe('down')
    expect(hoopCrossing(51, 49, 100, 50, 95, 105)).toBe('up')
    expect(hoopCrossing(49, 51, 90, 50, 95, 105)).toBeNull()
    expect(hoopCrossing(40, 45, 100, 50, 95, 105)).toBeNull()
  })
})

describe('flight', () => {
  const hoop = { x: 127, y: 44 }
  const fly = (b: Body, seconds: number) => {
    const events = []
    for (let t = 0; t < seconds; t += 1 / 120) events.push(advance(b, hoop, 150, 1 / 120))
    return events
  }

  it('drops a well-aimed lob through the hoop without touching the rim', () => {
    const T = 1.3, start = { x: 20, y: 70 }
    const b = ball(start.x, start.y, (hoop.x - start.x) / T, (hoop.y - start.y - 0.5 * GRAVITY * T * T) / T)
    const events = fly(b, 1.6)
    expect(events.some(e => e.crossing === 'down')).toBe(true)
    expect(events.every(e => e.rim === 0 && e.board === 0)).toBe(true)
  })

  it('banks off the board and rattles the rim', () => {
    const b = ball(boardX(hoop) - 10, hoop.y - 8, 90, 0)
    expect(fly(b, 0.2).some(e => e.board > 0)).toBe(true)
    expect(b.vx).toBeLessThan(0)
    const rattle = ball(hoop.x + RIM_HALF, hoop.y - 8, 0, 0)
    expect(fly(rattle, 0.3).some(e => e.rim > 0)).toBe(true)
  })

  it('pulls a near miss into the hoop but leaves wild throws alone', () => {
    const from = { x: 25, y: 85 }, vx = 70
    const T = (hoop.x - from.x) / vx
    const ideal = (hoop.y - 0.6 - from.y - 0.5 * GRAVITY * T * T) / T
    const near = { x: vx, y: ideal * 0.95 }
    const raw = ball(from.x, from.y, near.x, near.y)
    expect(fly(raw, 2).some(e => e.crossing === 'down')).toBe(false)
    const helped = assistThrow(near, from, { x: hoop.x, y: hoop.y - 0.6 })
    const b = ball(from.x, from.y, helped.x, helped.y)
    expect(fly(b, 2).some(e => e.crossing === 'down')).toBe(true)
    const wild = { x: vx, y: ideal * 0.5 }
    expect(assistThrow(wild, from, hoop)).toBe(wild)
    const backwards = { x: -40, y: -100 }
    expect(assistThrow(backwards, from, hoop)).toBe(backwards)
  })

  it('comes to rest on the floor', () => {
    const b = ball(50, 20, 30, 0)
    fly(b, 6)
    expect(b.vy).toBe(0)
    expect(Math.abs(b.vx)).toBeLessThan(1)
  })
})

it('raises the streak multiplier every two baskets, up to ×4', () => {
  expect([0, 1, 2, 3, 4, 6, 20].map(streakMultiplier)).toEqual([1, 1, 2, 2, 3, 4, 4])
})
