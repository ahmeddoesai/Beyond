import { describe, expect, it } from 'vitest'
import { MAX_GAP_MS, measure, Pinch, project } from './pinch'

const sample = (gap: number, x = 100) => ({ x, y: 50, gap })

describe('hand geometry', () => {
  it('measures the pinch in image pixels, independent of hand size or video aspect', () => {
    const hand = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5 }))
    hand[17] = { x: 0.6, y: 0.5 }
    hand[4] = { x: 0.5, y: 0.55 }
    expect(measure(hand, 1000, 500)?.gap).toBeCloseTo(0.25)
    hand[17] = { x: 0.7, y: 0.5 }
    hand[4] = { x: 0.5, y: 0.6 }
    expect(measure(hand, 1000, 500)?.gap).toBeCloseTo(0.25)
  })

  it('rejects missing landmarks, collapsed palms and invalid image sizes', () => {
    expect(measure(undefined, 1280, 720)).toBeNull()
    expect(measure([], 1280, 720)).toBeNull()
    const hand = Array.from({ length: 21 }, () => ({ x: 0.4, y: 0.5 }))
    expect(measure(hand, 1280, 720)).toBeNull()
    expect(measure(hand, 0, 0)).toBeNull()
  })

  it('mirrors the index tip and removes cropped areas on portrait and landscape screens', () => {
    const point = { x: 0.4, y: 0.25, gap: 0.7 }
    expect(project(point, 1600, 900, 600, 900)).toEqual({ x: 460, y: 225, gap: 0.7 })
    expect(project(point, 900, 1600, 900, 1000)).toEqual({ x: 540, y: 100, gap: 0.7 })
    expect(project({ ...point, x: 0.05 }, 1600, 900, 600, 900)).toBeNull()
    expect(project({ ...point, y: 0.05 }, 900, 1600, 900, 1000)).toBeNull()
  })
})

describe('gesture transitions', () => {
  it('requires an open hand before activation and tolerates noisy pinch distances', () => {
    const pinch = new Pinch()
    const phases = [0.1, 0.1, 0.8, 0.2, 0.4, 0.2, 0.2, 0.2, 0.39, 0.2, 0.51, 0.65]
      .map((gap, i) => pinch.update(sample(gap), i * 40)?.phase)
    expect(phases).toEqual([
      'open', 'open', 'aim', 'aim', 'aim', 'aim', 'aim', 'down', 'move', 'move', 'move', 'up',
    ])
  })

  it('filters jitter, holds aim on pinch and follows during a drag', () => {
    const pinch = new Pinch()
    pinch.update(sample(0.7), 0)
    const aim = pinch.update(sample(0.7, 110), 40)!.x
    expect(aim).toBeGreaterThan(100)
    expect(aim).toBeLessThan(110)
    pinch.update(sample(0.15, 130), 80)
    expect(pinch.update(sample(0.12, 140), 140)).toEqual({ x: aim, y: 50, phase: 'down' })
    const drag = pinch.update(sample(0.12, 210), 200)!
    expect(drag.phase).toBe('move')
    expect(drag.x).toBeGreaterThan(150)
    expect(drag.x).toBeLessThan(210)
  })

  it('cancels on tracking loss or a stalled stream and never re-grabs a closed hand', () => {
    for (const delay of [40, MAX_GAP_MS + 1]) {
      const pinch = new Pinch()
      pinch.update(sample(0.7), 0)
      pinch.update(sample(0.2), 40)
      expect(pinch.update(sample(0.2), 100)?.phase).toBe('down')
      expect(pinch.update(delay === 40 ? null : sample(0.2), 100 + delay)).toBeNull()
      expect(pinch.update(sample(0.2), 150 + delay)?.phase).toBe('open')
      expect(pinch.update(sample(0.2), 240 + delay)?.phase).toBe('open')
    }
  })

  it('requires reopening after a pinch starts during cooldown', () => {
    const pinch = new Pinch()
    const phases = [0.7, 0.2, 0.2, 0.8, 0.2, 0.2, 0.2, 0.2, 0.8, 0.2, 0.2]
      .map((gap, i) => pinch.update(sample(gap), i * 80)?.phase)
    expect(phases).toEqual(['aim', 'aim', 'down', 'up', 'open', 'open', 'open', 'open', 'aim', 'aim', 'down'])
  })
})
