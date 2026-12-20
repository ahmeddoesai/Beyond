import { describe, expect, it } from 'vitest'
import { HOME, clampView, fitDistance, panOffset } from './camera'

describe('scene camera', () => {
  it('frames any radius on the narrower side', () => {
    for (const radius of [1e-3, 1, 1e9]) {
      const wide = fitDistance(radius, 35, 2)
      const tall = fitDistance(radius, 35, 0.5)
      expect(radius / wide).toBeLessThan(Math.sin((35 * Math.PI) / 360))
      expect(tall).toBeGreaterThan(wide)
      expect(Number.isFinite(tall)).toBe(true)
    }
  })

  it('keeps the camera off the poles and near the model', () => {
    const v = clampView({ theta: 9, phi: -1, distance: 1e12, pan: [100, 0, 0] }, 2)
    expect(v.phi).toBeGreaterThan(0)
    expect(v.distance).toBe(32)
    expect(Math.hypot(...v.pan)).toBeCloseTo(5)
  })

  it('pans along the screen: right drag moves the target left in view space', () => {
    const view = { ...HOME, theta: 0, phi: Math.PI / 2, distance: 10 }
    const [x, y, z] = panOffset(view, 100, 0, 500, 35)
    expect(x).toBeLessThan(0)
    expect(Math.abs(y) + Math.abs(z)).toBeLessThan(1e-12)
    expect(panOffset(view, 0, 100, 500, 35)[1]).toBeGreaterThan(0)
  })
})
