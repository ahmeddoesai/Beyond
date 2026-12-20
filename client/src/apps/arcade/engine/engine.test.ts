import { describe, expect, it } from 'vitest'
import { bounceAt, circleCircle, circleRect, clamp, collide, reflect, type Body } from './collide'
import { advance, STEP } from './loop'
import { matchScore } from './score'
import { parseBest, parsePrefs } from './storage'

describe('collision math', () => {
  it('finds overlapping circles and the normal from b to a', () => {
    expect(circleCircle({ x: 0, y: 0, r: 5 }, { x: 20, y: 0, r: 5 })).toBeNull()
    const c = circleCircle({ x: 8, y: 0, r: 5 }, { x: 0, y: 0, r: 5 })
    expect(c).toEqual({ nx: 1, ny: 0, depth: 2 })
    expect(circleCircle({ x: 1, y: 1, r: 2 }, { x: 1, y: 1, r: 2 })?.depth).toBe(4)
  })

  it('pushes a circle out of a rectangle from outside and from inside', () => {
    const box = { x: 0, y: 0, w: 100, h: 20 }
    expect(circleRect({ x: 50, y: 40, r: 10 }, box)).toBeNull()
    const below = circleRect({ x: 50, y: 25, r: 10 }, box)!
    expect([below.nx, below.ny, below.depth]).toEqual([0, 1, 5])
    const corner = circleRect({ x: 103, y: 24, r: 10 }, box)!
    expect(corner.nx).toBeCloseTo(0.6); expect(corner.ny).toBeCloseTo(0.8); expect(corner.depth).toBeCloseTo(5)
    const inside = circleRect({ x: 50, y: 4, r: 3 }, box)!
    expect([inside.nx, inside.ny, inside.depth]).toEqual([0, -1, 7])
  })

  it('reflects only motion into the surface, with restitution', () => {
    expect(reflect({ x: 3, y: -4 }, { x: 0, y: 1 })).toEqual({ x: 3, y: 4 })
    expect(reflect({ x: 3, y: -4 }, { x: 0, y: 1 }, 0.5)).toEqual({ x: 3, y: 2 })
    expect(reflect({ x: 3, y: 4 }, { x: 0, y: 1 })).toEqual({ x: 3, y: 4 })
  })

  it('collides bodies conserving momentum and separating them', () => {
    const a: Body = { x: 0, y: 0, r: 10, vx: 100, vy: 0, m: 1 }
    const b: Body = { x: 18, y: 0, r: 10, vx: 0, vy: 0, m: 1 }
    expect(collide(a, b, 1)).toBeGreaterThan(0)
    expect(a.vx).toBeCloseTo(0); expect(b.vx).toBeCloseTo(100)
    expect(b.x - a.x).toBeCloseTo(20)
    const heavy: Body = { x: 0, y: 0, r: 10, vx: 100, vy: 0, m: 5 }
    const light: Body = { x: 19, y: 0, r: 10, vx: 0, vy: 0, m: 1 }
    collide(heavy, light, 0.9)
    expect(heavy.vx * 5 + light.vx).toBeCloseTo(500)
    expect(light.vx).toBeCloseTo(100 * 1.9 * 5 / 6)
    const wall: Body = { x: 0, y: 0, r: 10, vx: 0, vy: 0, m: Infinity }
    const ball: Body = { x: 15, y: 0, r: 10, vx: -50, vy: 0, m: 1 }
    collide(wall, ball, 1)
    expect([wall.x, ball.x, ball.vx]).toEqual([0, 20, 50])
  })

  it('folds a straight path between two walls', () => {
    expect(bounceAt(10, 10, 2, 100)).toBe(30)
    expect(bounceAt(90, 10, 2, 100)).toBe(90)
    expect(bounceAt(10, -10, 2, 100)).toBe(10)
    expect(bounceAt(50, 100, 3, 100)).toBe(50)
    expect(clamp(5, 0, 3)).toBe(3)
  })
})

describe('fixed timestep', () => {
  it('owes whole steps and carries the rest', () => {
    const r = advance(0, 2.5 * STEP)
    expect(r.steps).toBe(2)
    expect(r.carry).toBeCloseTo(0.5 * STEP)
    expect(advance(r.carry, 0.5 * STEP).steps).toBe(1)
  })
  it('drops long stalls instead of fast-forwarding', () => {
    expect(advance(0, 5).steps).toBe(12)
    expect(advance(0, -1).steps).toBe(0)
  })
})

describe('storage', () => {
  it('keeps only valid best scores', () => {
    expect(parseBest('{"pong":120,"hockey":-1,"x y":3,"a":1.5,"b":"9"}')).toEqual({ pong: 120 })
    expect(parseBest('[1,2]')).toEqual({})
    expect(parseBest('nope')).toEqual({})
    expect(parseBest(null)).toEqual({})
  })
  it('falls back to safe preferences', () => {
    expect(parsePrefs(null)).toEqual({ muted: true, difficulty: 'normal' })
    expect(parsePrefs('{"muted":false,"difficulty":"hard"}')).toEqual({ muted: false, difficulty: 'hard' })
    expect(parsePrefs('{"muted":"no","difficulty":"insane"}')).toEqual({ muted: true, difficulty: 'normal' })
  })
})

describe('match score', () => {
  it('rewards points, touches, winning and difficulty', () => {
    expect(matchScore({ points: 3, against: 7, hits: 10, won: false, difficulty: 'easy' })).toBe(400)
    expect(matchScore({ points: 7, against: 4, hits: 20, won: true, difficulty: 'hard' })).toBe((700 + 200 + 300 + 150) * 2)
  })
})
