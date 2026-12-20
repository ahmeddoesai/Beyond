import { describe, expect, it } from 'vitest'
import { formatTick, formatValue, monotonePath, niceTicks, numericLabels, pieSlices, valueDomain } from './scale'

describe('niceTicks', () => {
  it('covers the range with round steps', () => {
    expect(niceTicks(0, 97)).toEqual({ min: 0, max: 100, step: 20, ticks: [0, 20, 40, 60, 80, 100] })
    expect(niceTicks(-3, 7, 5).ticks).toContain(0)
    expect(niceTicks(0, 1, 4).step).toBe(0.25)
  })
  it('has no floating point noise', () => {
    for (const t of niceTicks(0.1, 0.7, 6).ticks) expect(String(t).length).toBeLessThan(6)
    expect(niceTicks(0, 0.3, 3).ticks).toEqual([0, 0.1, 0.2, 0.3])
  })
  it('handles flat, reversed and huge ranges', () => {
    expect(niceTicks(5, 5).ticks.length).toBeGreaterThan(1)
    expect(niceTicks(0, 0).ticks).toContain(0)
    expect(niceTicks(10, 0)).toEqual(niceTicks(0, 10))
    const big = niceTicks(-1e9, 1e9)
    expect(big.min).toBeLessThanOrEqual(-1e9)
    expect(big.ticks.length).toBeLessThan(12)
    expect(niceTicks(NaN, 3).ticks.length).toBeGreaterThan(1)
  })
})

describe('valueDomain', () => {
  it('bars include zero, lines only when the data sits near it', () => {
    expect(valueDomain([40, 50], 'bar')).toEqual([0, 50])
    expect(valueDomain([40, 50], 'line')).toEqual([40, 50])
    expect(valueDomain([5, 50], 'line')).toEqual([0, 50])
    expect(valueDomain([-5, -50], 'bar')).toEqual([-50, 0])
    expect(valueDomain([], 'line')).toEqual([0, 1])
  })
})

describe('pieSlices', () => {
  it('splits a full turn clockwise from the top', () => {
    const s = pieSlices([1, 1, 2])
    expect(s.map(x => x.frac)).toEqual([0.25, 0.25, 0.5])
    expect(s[0]!.start).toBe(0)
    expect(s[1]!.start).toBeCloseTo(Math.PI / 2)
    expect(s[2]!.end).toBeCloseTo(Math.PI * 2)
  })
  it('treats negative and missing values as empty slices', () => {
    const s = pieSlices([-4, 3, NaN, 1])
    expect(s.map(x => x.frac)).toEqual([0, 0.75, 0, 0.25])
    expect(pieSlices([0, 0]).every(x => x.frac === 0 && x.end === 0)).toBe(true)
  })
})

describe('monotonePath', () => {
  it('never overshoots between monotone points', () => {
    const pts = [{ x: 0, y: 100 }, { x: 10, y: 90 }, { x: 20, y: 10 }, { x: 30, y: 0 }, { x: 40, y: 0 }]
    const ys = [...monotonePath(pts).matchAll(/C([^C]+)/g)].flatMap(m => m[1]!.trim().split(/\s+/).filter((_, i) => i % 2).map(Number))
    for (const y of ys) { expect(y).toBeLessThanOrEqual(100); expect(y).toBeGreaterThanOrEqual(0) }
  })
  it('degrades to lines for one or two points', () => {
    expect(monotonePath([{ x: 1, y: 2 }])).toBe('M1 2')
    expect(monotonePath([{ x: 1, y: 2 }, { x: 3, y: 4 }])).toBe('M1 2L3 4')
  })
})

describe('labels and numbers', () => {
  it('detects numeric x labels for scatter plots', () => {
    expect(numericLabels(['1', '2.5', '-3', '1e3'])).toEqual([1, 2.5, -3, 1000])
    expect(numericLabels(['1', 'two'])).toBeNull()
  })
  it('formats ticks and values', () => {
    expect(formatTick(2500, 500, 5000)).toBe('2,500')
    expect(formatTick(20000, 10000, 80000)).toBe('20K')
    expect(formatTick(0.25, 0.25, 1)).toBe('0.25')
    expect(formatTick(0.5, 0.5, 2)).toBe('0.5')
    expect(formatValue(1234.567)).toBe('1,234.57')
    expect(formatValue(NaN)).toBe('—')
  })
})
