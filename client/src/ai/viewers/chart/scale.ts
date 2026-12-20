import type { Artifact } from '@beyond/shared'

export type ChartData = Extract<Artifact, { kind: 'chart' }>['data']
export type Point = { x: number; y: number }
export interface Ticks { min: number; max: number; step: number; ticks: number[] }

const clean = (v: number) => parseFloat(v.toPrecision(12))

/** Round axis ticks (steps of 1, 2, 2.5 or 5 × 10ⁿ) covering [lo, hi] with about `count` intervals. */
export function niceTicks(lo: number, hi: number, count = 5): Ticks {
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) { lo = 0; hi = 1 }
  if (lo > hi) [lo, hi] = [hi, lo]
  if (lo === hi) { const pad = Math.abs(lo) * 0.1 || 1; lo -= pad; hi += pad }
  const raw = (hi - lo) / Math.max(1, Math.round(count))
  const mag = 10 ** Math.floor(Math.log10(raw))
  const norm = raw / mag
  const step = clean((norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag)
  const min = clean(Math.floor(clean(lo / step)) * step), max = clean(Math.ceil(clean(hi / step)) * step)
  const ticks: number[] = []
  for (let i = 0; i <= Math.round((max - min) / step); i++) ticks.push(clean(min + i * step))
  return { min, max, step, ticks }
}

/** Domain for a value axis: bars always include zero; lines and dots include it when the data sits near it. */
export function valueDomain(values: number[], kind: ChartData['chartType']): [number, number] {
  const finite = values.filter(Number.isFinite)
  if (!finite.length) return [0, 1]
  let lo = Math.min(...finite), hi = Math.max(...finite)
  if (kind === 'bar' || (lo > 0 && lo < hi * 0.4) || (hi < 0 && hi > lo * 0.4)) { lo = Math.min(lo, 0); hi = Math.max(hi, 0) }
  return [lo, hi]
}

/** Donut slices clockwise from 12 o'clock, in radians. Negative or missing values count as zero. */
export function pieSlices(values: number[]) {
  const vals = values.map(v => (Number.isFinite(v) && v > 0 ? v : 0))
  const total = vals.reduce((s, v) => s + v, 0)
  let at = 0
  return vals.map(value => {
    const frac = total ? value / total : 0
    const start = at
    at += frac * Math.PI * 2
    return { value, frac, start, end: at }
  })
}

/** Labels as numbers when every one of them is numeric (true scatter x-axis), else null. */
export function numericLabels(labels: string[]): number[] | null {
  const nums = labels.map(l => (/^\s*[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?\s*$/i.test(l) ? Number(l) : NaN))
  return nums.every(Number.isFinite) ? nums : null
}

/** Smooth path through points sorted by x that never overshoots between them (monotone cubic, Steffen). */
export function monotonePath(pts: Point[]): string {
  const f = (n: number) => Math.round(n * 10) / 10
  if (pts.length < 3) return pts.map((p, i) => `${i ? 'L' : 'M'}${f(p.x)} ${f(p.y)}`).join('')
  const n = pts.length
  const h = pts.slice(1).map((p, i) => p.x - pts[i]!.x || 1e-9)
  const s = pts.slice(1).map((p, i) => (p.y - pts[i]!.y) / h[i]!)
  const t: number[] = []
  for (let i = 1; i < n - 1; i++) {
    const s0 = s[i - 1]!, s1 = s[i]!, p = (s0 * h[i]! + s1 * h[i - 1]!) / (h[i - 1]! + h[i]!)
    t[i] = (Math.sign(s0) + Math.sign(s1)) * Math.min(Math.abs(s0), Math.abs(s1), 0.5 * Math.abs(p)) || 0
  }
  t[0] = (3 * s[0]! - t[1]!) / 2
  t[n - 1] = (3 * s[n - 2]! - t[n - 2]!) / 2
  let d = `M${f(pts[0]!.x)} ${f(pts[0]!.y)}`
  for (let i = 0; i < n - 1; i++) {
    const a = pts[i]!, b = pts[i + 1]!, k = h[i]! / 3
    d += `C${f(a.x + k)} ${f(a.y + t[i]! * k)} ${f(b.x - k)} ${f(b.y - t[i + 1]! * k)} ${f(b.x)} ${f(b.y)}`
  }
  return d
}

const decimalsOf = (step: number) => Math.max(0, Math.min(6, -Math.floor(Math.log10(step) + 1e-9) + (clean(step / 10 ** Math.floor(Math.log10(step))) % 1 ? 1 : 0)))

/** Tick text: full numbers below 10,000, compact (12K, 3.4M) on axes that reach it. */
export function formatTick(v: number, step: number, maxAbs: number): string {
  if (maxAbs >= 10_000) return new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(v)
  return new Intl.NumberFormat('en', { maximumFractionDigits: decimalsOf(step) }).format(v)
}

/** Values in tooltips and the table: grouped, at most 2 decimals, compact past a billion. */
export function formatValue(v: number): string {
  if (!Number.isFinite(v)) return '—'
  if (Math.abs(v) >= 1e9) return new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 2 }).format(v)
  return new Intl.NumberFormat('en', { maximumFractionDigits: 2 }).format(v)
}
