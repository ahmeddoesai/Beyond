import { describe, expect, it } from 'vitest'
import { MAX_SIDE, cover, crop, fit, place, toView, visible } from './geometry'

const frame = { width: 1280, height: 720 }

describe('cover mapping', () => {
  it('fills a taller view by cropping the sides', () => {
    const view = { width: 500, height: 420 }
    const { scale, dx, dy } = cover(frame, view)
    expect(scale).toBeCloseTo(420 / 720)
    expect(dy).toBe(0)
    expect(dx).toBeLessThan(0)
    const seen = visible(frame, view)
    expect(seen.y).toBe(0)
    expect(seen.h).toBe(1)
    expect(seen.x + seen.w / 2).toBeCloseTo(0.5)
    expect(seen.w * frame.width / (seen.h * frame.height)).toBeCloseTo(500 / 420)
  })

  it('mirrors: an object on the left of the frame appears on the right of the view', () => {
    const view = { width: 1280, height: 720 }
    const box = { x: 0.1, y: 0.2, w: 0.2, h: 0.3 }
    const mirrored = toView(box, frame, view)
    expect(mirrored.x).toBeCloseTo(1280 * 0.7)
    expect(mirrored.y).toBeCloseTo(720 * 0.2)
    expect(mirrored.w).toBeCloseTo(256)
    expect(toView(box, frame, view, false).x).toBeCloseTo(128)
  })

  it('keeps the frame centre at the view centre at any size', () => {
    const view = { width: 300, height: 600 }
    const centre = toView({ x: 0.45, y: 0.45, w: 0.1, h: 0.1 }, frame, view)
    expect(centre.x + centre.w / 2).toBeCloseTo(150)
    expect(centre.y + centre.h / 2).toBeCloseTo(300)
  })
})

describe('crop', () => {
  it('pads and clamps to the frame', () => {
    const area = crop({ x: 0, y: 0.5, w: 0.5, h: 0.5 }, frame)
    expect(area.sx).toBe(0)
    expect(area.sy).toBe(Math.round(720 * (0.5 - 0.075)))
    expect(area.sy + area.sh).toBeLessThanOrEqual(720)
    expect(area.sw).toBe(Math.round(1280 * 0.575))
  })

  it('never exceeds the size limit and keeps the aspect ratio', () => {
    const area = crop({ x: 0, y: 0, w: 1, h: 1 }, frame, 0)
    expect(Math.max(area.width, area.height)).toBe(MAX_SIDE)
    expect(area.width / area.height).toBeCloseTo(1280 / 720, 1)
  })

  it('meets the 16 px minimum for tiny boxes', () => {
    const area = crop({ x: 0.5, y: 0.5, w: 0.001, h: 0.001 }, frame)
    expect(area.width).toBeGreaterThanOrEqual(16)
    expect(area.height).toBeGreaterThanOrEqual(16)
  })
})

describe('place', () => {
  const view = { width: 1100, height: 750 }
  it('goes below a box near the top, above a box near the bottom, docked when neither fits', () => {
    expect(place({ x: 100, y: 80, w: 200, h: 150 }, view, 320).top).toBe(240)
    expect(place({ x: 100, y: 500, w: 200, h: 200 }, view, 320).bottom).toBe(260)
    expect(place({ x: 0, y: 0, w: 1100, h: 750 }, view, 320).bottom).toBe(12)
  })
  it('stays inside the view horizontally', () => {
    expect(place({ x: 1050, y: 80, w: 50, h: 50 }, view, 320).left).toBe(1100 - 320 - 12)
    expect(place({ x: 0, y: 80, w: 20, h: 50 }, view, 320).left).toBe(12)
  })
})

describe('fit', () => {
  const view = { width: 500, height: 420 }
  it('clips to the view', () => {
    expect(fit({ x: -50, y: -10, w: 300, h: 500 }, view)).toEqual({ x: 0, y: 0, w: 250, h: 420 })
  })
  it('grows tiny boxes around their centre to a 44 px target', () => {
    expect(fit({ x: 100, y: 100, w: 20, h: 10 }, view)).toEqual({ x: 88, y: 83, w: 44, h: 44 })
  })
  it('drops boxes outside the view', () => {
    expect(fit({ x: 600, y: 10, w: 50, h: 50 }, view)).toBeNull()
  })
})
