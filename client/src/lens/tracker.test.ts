import { describe, expect, it } from 'vitest'
import { LINGER_MS, confirmed, iou, updateTracks, type Detection, type Track } from './tracker'

const cup = (x: number, score = 0.8, label = 'cup'): Detection => ({ label, score, box: { x, y: 0.2, w: 0.2, h: 0.3 } })

function run(frames: Detection[][], step = 100) {
  let ids = 0
  let tracks: Track[] = []
  frames.forEach((found, i) => { tracks = updateTracks(tracks, found, i * step, () => ++ids) })
  return tracks
}

describe('iou', () => {
  it('is 1 for identical, 0 for disjoint and symmetric otherwise', () => {
    const a = { x: 0, y: 0, w: 1, h: 1 }
    expect(iou(a, a)).toBe(1)
    expect(iou(a, { x: 2, y: 2, w: 1, h: 1 })).toBe(0)
    const b = { x: 0.5, y: 0, w: 1, h: 1 }
    expect(iou(a, b)).toBeCloseTo(1 / 3)
    expect(iou(b, a)).toBeCloseTo(iou(a, b))
  })
})

describe('updateTracks', () => {
  it('keeps one stable id and damps jitter', () => {
    const tracks = run([[cup(0.3)], [cup(0.31)], [cup(0.3)], [cup(0.31)]])
    expect(tracks).toHaveLength(1)
    expect(tracks[0]!.id).toBe(1)
    expect(tracks[0]!.hits).toBe(4)
    // Moves less than the raw 1% jitter.
    expect(Math.abs(tracks[0]!.box.x - 0.31)).toBeGreaterThan(0.003)
  })

  it('follows large moves quickly', () => {
    const [track] = run([[cup(0.3)], [cup(0.4)]])
    expect(track!.box.x).toBeGreaterThan(0.37)
  })

  it('separates objects and matches each to its nearest detection', () => {
    const tracks = run([[cup(0.1), cup(0.6)], [cup(0.62), cup(0.12)]])
    expect(tracks.map(t => t.id).sort()).toEqual([1, 2])
    expect(tracks.find(t => t.id === 1)!.box.x).toBeLessThan(0.2)
  })

  it('keeps a missed track briefly, then drops it', () => {
    let ids = 0
    let tracks = updateTracks([], [cup(0.3)], 0, () => ++ids)
    tracks = updateTracks(tracks, [], LINGER_MS - 1, () => ++ids)
    expect(tracks).toHaveLength(1)
    tracks = updateTracks(tracks, [], LINGER_MS, () => ++ids)
    expect(tracks).toHaveLength(0)
  })

  it('does not flip labels on a slightly better guess, but does on a clearly better one', () => {
    expect(run([[cup(0.3, 0.7)], [cup(0.3, 0.75, 'vase')]])[0]!.label).toBe('cup')
    const flipped = run([[cup(0.3, 0.5)], [cup(0.3, 0.9, 'vase')]])
    expect(flipped).toHaveLength(1)
    expect(flipped[0]!.label).toBe('vase')
  })

  it('hides a weak one-frame detection until confirmed', () => {
    const [weak] = run([[cup(0.3, 0.5)]])
    expect(confirmed(weak!)).toBe(false)
    expect(confirmed(run([[cup(0.3, 0.5)], [cup(0.3, 0.5)]])[0]!)).toBe(true)
    expect(confirmed(run([[cup(0.3, 0.9)]])[0]!)).toBe(true)
  })
})
