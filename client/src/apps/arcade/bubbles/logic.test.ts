import { describe, expect, it } from 'vitest'
import { bubbleX, COMBO_WINDOW, registerPop, segmentHitsCircle, spawnBubble, spawnInterval, VALUES, type Combo } from './logic'

const fixed = (...values: number[]) => {
  let i = 0
  return () => values[i++ % values.length]!
}

describe('spawning', () => {
  it('chooses kinds by chance, with time bubbles only after the opening seconds', () => {
    expect(spawnBubble(fixed(0.01, 0.5), 150, 20, 1).kind).toBe('gold')
    expect(spawnBubble(fixed(0.07, 0.5), 150, 20, 1).kind).toBe('time')
    expect(spawnBubble(fixed(0.07, 0.5), 150, 2, 1).kind).toBe('tiny')
    expect(spawnBubble(fixed(0.2, 0.5), 150, 20, 1).kind).toBe('tiny')
    expect(spawnBubble(fixed(0.9, 0.5), 150, 20, 1).kind).toBe('normal')
    expect(spawnBubble(fixed(0.1, 0.5), 150, 20, 1, true).kind).toBe('gold')
  })

  it('starts below the field, inside its width, with tiny bubbles smaller and faster', () => {
    for (const roll of [0, 0.5, 0.999]) {
      const b = spawnBubble(fixed(0.9, roll), 60, 10, 1)
      expect(b.x - b.r).toBeGreaterThanOrEqual(0)
      expect(b.x + b.r).toBeLessThanOrEqual(60)
      expect(b.y - b.r).toBeGreaterThan(100)
    }
    const tiny = spawnBubble(fixed(0.2, 0.5), 150, 10, 1), normal = spawnBubble(fixed(0.9, 0.5), 150, 10, 2)
    expect(tiny.r).toBeLessThan(normal.r)
    expect(tiny.rise).toBeGreaterThan(normal.rise)
  })

  it('spawns faster over time and in the frenzy', () => {
    expect(spawnInterval(40, false)).toBeLessThan(spawnInterval(0, false))
    expect(spawnInterval(40, true)).toBeLessThan(spawnInterval(40, false))
    expect(spawnInterval(500, false)).toBe(spawnInterval(45, false))
  })

  it('wobbles around its centre line', () => {
    const b = spawnBubble(fixed(0.9, 0.5), 150, 0, 1)
    for (let t = 0; t < 5; t += 0.1) expect(Math.abs(bubbleX(b, t) - b.x)).toBeLessThanOrEqual(b.wobble + 1e-9)
  })
})

describe('combos', () => {
  it('grows inside the window, lifts the multiplier every four pops and resets after a pause', () => {
    let combo: Combo = { count: 0, last: -10 }
    const multipliers: number[] = []
    for (let i = 0; i < 13; i++) {
      const pop = registerPop(combo, i * 0.5, 'normal')
      combo = pop.combo
      multipliers.push(pop.multiplier)
    }
    expect(multipliers).toEqual([1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4])
    const late = registerPop(combo, combo.last + COMBO_WINDOW + 0.01, 'tiny')
    expect(late.combo.count).toBe(1)
    expect(late.points).toBe(VALUES.tiny)
    expect(registerPop({ count: 40, last: 0 }, 0.2, 'gold').points).toBe(VALUES.gold * 5)
  })

  it('values rarer and smaller bubbles more', () => {
    expect(VALUES.tiny).toBeGreaterThan(VALUES.normal)
    expect(VALUES.gold).toBeGreaterThan(VALUES.tiny)
  })
})

describe('touching', () => {
  it('hits when the fingertip rests on or sweeps through a bubble', () => {
    expect(segmentHitsCircle(10, 10, 10, 10, 12, 10, 3)).toBe(true)
    expect(segmentHitsCircle(0, 0, 40, 0, 20, 2, 3)).toBe(true)
    expect(segmentHitsCircle(0, 0, 40, 0, 20, 5, 3)).toBe(false)
    expect(segmentHitsCircle(0, 0, 10, 0, 20, 0, 3)).toBe(false)
  })
})
