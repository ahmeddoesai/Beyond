import { describe, expect, it } from 'vitest'
import { begin, push, redo, replace, undo } from './history'
import { decode, encode, MAX_CHARS, MAX_STROKES } from './storage'
import { curve, extent, flatten, hits, simplify, sweep, taper, type Stroke } from './strokes'

const pen = (points: number[], extra: Partial<Stroke> = {}): Stroke => ({ kind: 'pen', color: 0, size: 1, left: false, points, ...extra })

describe('smoothing and simplification', () => {
  it('collapses a straight run but keeps a corner', () => {
    const line = Array.from({ length: 50 }, (_, i) => [i, i * 0.5]).flat()
    expect(simplify(line)).toEqual([0, 0, 49, 24.5])
    const corner = [0, 0, 10, 0, 20, 0, 20, 10, 20, 20]
    expect(simplify(corner)).toEqual([0, 0, 20, 0, 20, 20])
  })

  it('rounds to a tenth of a pixel and survives very long strokes', () => {
    expect(simplify([1.234, 5.678])).toEqual([1.2, 5.7])
    const wave = Array.from({ length: 20000 }, (_, i) => [i / 10, Math.sin(i / 300) * 80]).flat()
    const out = simplify(wave)
    expect(out.length).toBeLessThan(wave.length / 20)
    expect(out.slice(-2)).toEqual([1999.9, Math.round(Math.sin(19999 / 300) * 800) / 10])
  })

  it('curves through midpoints from the first to the last point', () => {
    const segs = curve([0, 0, 10, 0, 10, 10, 20, 10])
    expect(segs).toHaveLength(12)
    expect(segs.slice(0, 2)).toEqual([0, 0])
    expect(segs.slice(2, 6)).toEqual([10, 0, 10, 5])
    expect(segs.slice(-2)).toEqual([20, 10])
    expect(curve([3, 4])).toEqual([3, 4, 3, 4, 3, 4])
  })

  it('flattens into short pieces that start and end on the stroke', () => {
    const line = flatten([0, 0, 100, 0, 100, 100])
    expect(line.slice(0, 2)).toEqual([0, 0])
    expect(line.slice(-2)).toEqual([100, 100])
    for (let i = 2; i < line.length; i += 2) expect(Math.hypot(line[i]! - line[i - 2]!, line[i + 1]! - line[i - 1]!)).toBeLessThanOrEqual(4)
  })

  it('tapers both ends gradually and keeps the middle at full width', () => {
    // Two far-apart points: a long, straight segment still tapers smoothly once flattened.
    const widths = taper(flatten([0, 0, 200, 0]), 5)
    expect(widths).toHaveLength(100)
    expect(widths[0]).toBeLessThan(0.45)
    expect(widths.at(-1)).toBeLessThan(0.45)
    expect(widths[50]).toBe(1)
    expect(widths.every((w, i) => i === 0 || Math.abs(w - widths[i - 1]!) <= 0.0625)).toBe(true)
    expect(widths.every(w => w * 16 === Math.round(w * 16) && w >= 0.3 && w <= 1)).toBe(true)
  })
})

describe('eraser hit-testing', () => {
  it('touches freehand ink within the radius plus half the line width', () => {
    const s = pen([0, 0, 100, 0])
    expect(hits(s, 50, 10, 8)).toBe(true) // 8 + 2.5 reaches 10
    expect(hits(s, 50, 12, 8)).toBe(false)
    expect(hits(s, 130, 0, 8)).toBe(false)
  })

  it('hits outlines of shapes, not their empty insides', () => {
    const rect = pen([0, 0, 100, 100], { kind: 'rect' })
    expect(hits(rect, 100, 50, 4)).toBe(true)
    expect(hits(rect, 50, 50, 4)).toBe(false)
    const ellipse = pen([0, 0, 100, 50], { kind: 'ellipse' })
    expect(hits(ellipse, 50, 0, 4)).toBe(true)
    expect(hits(ellipse, 50, 25, 4)).toBe(false)
  })

  it('hits dots and samples fast moves densely', () => {
    expect(hits(pen([10, 10]), 14, 10, 2)).toBe(true)
    const path = sweep(0, 0, 100, 0, 10)
    expect(path).toHaveLength(20)
    expect(path.slice(-2)).toEqual([100, 0])
  })

  it('measures the extent of a board', () => {
    expect(extent([])).toBeNull()
    expect(extent([pen([0, 0, 10, 20]), pen([-5, 3])])).toEqual({ minX: -7.5, minY: -2.5, maxX: 12.5, maxY: 22.5 })
  })
})

describe('undo history', () => {
  it('undoes, redoes and forgets the redo branch after a new change', () => {
    let h = begin<number[]>([])
    const a = [1], b = [1, 2], c = [1, 3]
    h = push(push(h, a), b)
    h = undo(h)
    expect(h.present).toBe(a)
    h = redo(h)
    expect(h.present).toBe(b)
    h = push(undo(h), c)
    expect(h.future).toEqual([])
    expect(redo(h)).toBe(h)
    expect(undo(undo(undo(h)))).toEqual({ past: [], present: [], future: [a, c] })
  })

  it('caps the number of steps and skips no-op pushes', () => {
    let h = begin(0)
    for (let i = 1; i <= 150; i++) h = push(h, i)
    expect(h.past).toHaveLength(100)
    expect(push(h, h.present)).toBe(h)
    expect(replace(h, 7)).toEqual({ ...h, present: 7 })
  })
})

describe('storage', () => {
  it('round-trips compact vector JSON', () => {
    const strokes: Stroke[] = [pen([1.5, 2, 3, 4], { left: true }), pen([0, 0, 40, 30], { kind: 'arrow', color: 7, size: 2 })]
    const { json, dropped } = encode(strokes)
    expect(dropped).toBe(0)
    expect(json).toBe('{"v":1,"s":[{"k":"pen","c":0,"w":1,"l":1,"p":[1.5,2,3,4]},{"k":"arrow","c":7,"w":2,"p":[0,0,40,30]}]}')
    expect(decode(json)).toEqual(strokes)
  })

  it('treats stored data as untrusted', () => {
    expect(decode(null)).toEqual([])
    expect(decode('{nope')).toEqual([])
    expect(decode('{"v":2,"s":[]}')).toEqual([])
    expect(decode('[1,2]')).toEqual([])
    const bad = [
      { k: 'laser', c: 0, w: 0, p: [0, 0] },
      { k: 'pen', c: 8, w: 0, p: [0, 0] },
      { k: 'pen', c: 0, w: 1.5, p: [0, 0] },
      { k: 'pen', c: 0, w: 0, p: [0] },
      { k: 'pen', c: 0, w: 0, p: [0, '1'] },
      { k: 'pen', c: 0, w: 0, p: [0, 1e9] },
      { k: 'rect', c: 0, w: 0, p: [0, 0] },
      { k: 'pen', c: 0, w: 0, l: true, p: [0, 0] },
      { k: 'pen', c: 1, w: 2, p: [5, 6] },
    ]
    expect(decode(JSON.stringify({ v: 1, s: bad }))).toEqual([pen([5, 6], { color: 1, size: 2 })])
  })

  it('drops the oldest strokes beyond the count and size caps', () => {
    const many = Array.from({ length: MAX_STROKES + 5 }, (_, i) => pen([i, i]))
    const counted = encode(many)
    expect(counted.dropped).toBe(5)
    expect(decode(counted.json)[0]).toEqual(pen([5, 5]))

    const big = Array.from({ length: 40 }, (_, i) => pen(Array.from({ length: 15000 }, () => i + 100.5)))
    const sized = encode(big)
    expect(sized.json.length).toBeLessThanOrEqual(MAX_CHARS)
    expect(sized.dropped).toBeGreaterThan(0)
    const kept = decode(sized.json)
    expect(kept.at(-1)).toEqual(big.at(-1))
    expect(kept).toHaveLength(big.length - sized.dropped)
  })
})
