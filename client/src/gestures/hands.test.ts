import { describe, expect, it, vi } from 'vitest'
import { HandOverlay, type Hand } from './hands'
import { MAX_GAP_MS } from './pinch'

function hand(x: number, side = 'Right'): Hand {
  const points = Array.from({ length: 21 }, (_, i) => ({ x, y: .6, z: -i / 1000 }))
  points[4].x += .08
  points[4].y = .3
  points[5].x += .05
  points[8].y = .3
  points[9].y = .5
  points[17].x -= .05
  return { points, side }
}

function setup(w = 1000, h = 500) {
  const ctx = {
    save: vi.fn(), restore: vi.fn(), scale: vi.fn(), clearRect: vi.fn(),
    beginPath: vi.fn(), closePath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(),
    fill: vi.fn(), stroke: vi.fn(), arc: vi.fn(),
  }
  const canvas = { width: 0, height: 0, clientWidth: w, clientHeight: h, getContext: () => ctx }
  return { overlay: new HandOverlay(canvas as unknown as HTMLCanvasElement), canvas, ctx }
}

describe('hand tracking overlay', () => {
  it('mirrors both skeletons and follows the same wrist when detector order changes', () => {
    const { overlay, ctx } = setup()
    const left = hand(.3, 'Left')
    const right = hand(.7)
    const result = overlay.update([left, right], 0, 1000, 500)
    expect(result).toMatchObject({ count: 2, changed: false })
    expect(result.sample?.x).toBeCloseTo(700)
    expect(result.sample?.y).toBeCloseTo(150)
    expect(result.sample?.gap).toBeCloseTo(.8)
    expect(ctx.arc).toHaveBeenCalledTimes((21 + 5) * 2)
    expect(ctx.arc.mock.calls[0][0]).toBeCloseTo(300)
    expect(ctx.arc.mock.calls[26][0]).toBeCloseTo(700)
    const next = overlay.update([right, hand(.305, 'Left')], 40, 1000, 500)
    expect(next.changed).toBe(false)
    expect(next.sample?.x).toBeCloseTo(695)
    const filteredX = ctx.arc.mock.calls[78][0]
    expect(filteredX).toBeGreaterThan(695)
    expect(filteredX).toBeLessThan(700)
  })

  it('tracks wrists without side labels and rejects an ambiguous crossing', () => {
    const { overlay } = setup()
    overlay.update([hand(.42, ''), hand(.58, '')], 0, 1000, 500)
    const next = overlay.update([hand(.57, ''), hand(.43, '')], 50, 1000, 500)
    expect(next.changed).toBe(false)
    expect(next.sample?.x).toBeCloseTo(570)
    const crossed = overlay.update([hand(.5, ''), hand(.501, '')], 100, 1000, 500)
    expect(crossed.changed).toBe(true)
  })

  it('signals a change when the primary disappears, the second remains, or the feed stalls', () => {
    const { overlay } = setup()
    const a = hand(.3)
    const b = hand(.7, 'Left')
    overlay.update([a, b], 1, 1000, 500)
    expect(overlay.update([a], 41, 1000, 500).changed).toBe(false)
    overlay.update([a, b], 81, 1000, 500)
    expect(overlay.update([b], 121, 1000, 500).changed).toBe(true)
    expect(overlay.update([b], 122 + MAX_GAP_MS, 1000, 500).changed).toBe(true)
    expect(overlay.update([], 160 + MAX_GAP_MS, 1000, 500)).toEqual({ changed: true, sample: null, count: 0 })
    expect(overlay.update([], 200 + MAX_GAP_MS, 1000, 500).changed).toBe(false)
  })

  it('never inherits a pinch after a jump or a change of handedness', () => {
    const { overlay } = setup()
    overlay.update([hand(.1)], 0, 1000, 500)
    expect(overlay.update([hand(.8)], 40, 1000, 500).changed).toBe(true)
    expect(overlay.update([hand(.8, 'Left')], 80, 1000, 500).changed).toBe(true)
    overlay.clear()
    expect(overlay.update([hand(.1)], 120, 1000, 500).changed).toBe(false)
  })

  it('handles a center crop, suppresses offscreen tips and promotes a visible hand safely', () => {
    const { overlay, ctx } = setup(400, 900)
    const point = overlay.update([hand(.4)], 0, 1600, 900)
    expect(point.sample?.x).toBeCloseTo(360)
    expect(point.sample?.y).toBeCloseTo(270)
    expect(ctx.arc.mock.calls[8][0]).toBeCloseTo(360)
    const clipped = hand(.4)
    clipped.points[8].x = .3
    expect(overlay.update([clipped], 40, 1600, 900)).toMatchObject({ count: 1, sample: null })
    const next = overlay.update([clipped, hand(.55, 'Left')], 80, 1600, 900)
    expect(next.changed).toBe(true)
    expect(next.sample?.x).toBeCloseTo(120)
  })

  it('clears stale strokes on invalid frames and bounds high-resolution backing memory', () => {
    const { overlay, ctx, canvas } = setup(7680, 4320)
    overlay.update([hand(.5)], 0, 1280, 720)
    expect(canvas.width * canvas.height).toBeLessThan(4_010_000)
    const bad = hand(.4)
    bad.points[9].z = NaN
    const empty = overlay.update([bad, { points: [], side: '' }], 40, 1280, 720)
    expect(empty).toEqual({ changed: true, sample: null, count: 0 })
    expect(ctx.clearRect).toHaveBeenLastCalledWith(0, 0, canvas.width, canvas.height)
    expect(overlay.update([hand(.5)], 80, 0, 720).count).toBe(0)
  })
})
