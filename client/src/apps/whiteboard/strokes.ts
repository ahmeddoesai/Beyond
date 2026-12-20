export type Tool = 'pen' | 'highlighter' | 'eraser' | 'line' | 'rect' | 'ellipse' | 'arrow'
export type Kind = Exclude<Tool, 'eraser'>

export const KINDS: readonly Kind[] = ['pen', 'highlighter', 'line', 'rect', 'ellipse', 'arrow']
export const isShape = (kind: Kind) => kind !== 'pen' && kind !== 'highlighter'

/** A finished mark in canvas CSS pixels. Freehand: x,y pairs. Shapes: start and end corner. */
export interface Stroke {
  readonly kind: Kind
  /** Index into COLORS. */
  readonly color: number
  /** 0 thin, 1 medium, 2 bold. */
  readonly size: number
  /** Drawn by the left hand, which renders with a slightly shifted hue. */
  readonly left: boolean
  readonly points: readonly number[]
}

/** 'accent' follows the shell's --accent. */
export const COLORS = ['accent', '#f5f7fb', '#ff6b6b', '#ffb547', '#7ee08a', '#56c8ff', '#a98bff', '#ff7eb9'] as const
export const SIZES = [0, 1, 2] as const
const PEN = [2.5, 5, 10]
const MARKER = [14, 26, 42]
const ERASER = [10, 18, 32]

export const widthOf = (kind: Kind, size: number) => (kind === 'highlighter' ? MARKER : PEN)[size] ?? 5
export const eraserRadius = (size: number) => ERASER[size] ?? 18
export const round = (n: number) => Math.round(n * 10) / 10
/** Points per freehand stroke; a pen held down for minutes just stops growing. */
export const MAX_POINTS = 20_000

/** Ramer–Douglas–Peucker on flat x,y pairs, rounded to 0.1 px. Iterative, so long strokes can't overflow the stack. */
export function simplify(points: readonly number[], tolerance = 0.45): number[] {
  const n = points.length >> 1
  if (n <= 2) return points.map(round)
  const keep = new Uint8Array(n)
  keep[0] = keep[n - 1] = 1
  const stack: [number, number][] = [[0, n - 1]]
  while (stack.length) {
    const [a, b] = stack.pop()!
    let worst = 0, index = -1
    for (let i = a + 1; i < b; i++) {
      const d = toSegment(points[i * 2]!, points[i * 2 + 1]!, points[a * 2]!, points[a * 2 + 1]!, points[b * 2]!, points[b * 2 + 1]!)
      if (d > worst) { worst = d; index = i }
    }
    if (index >= 0 && worst > tolerance) {
      keep[index] = 1
      stack.push([a, index], [index, b])
    }
  }
  const out: number[] = []
  for (let i = 0; i < n; i++) if (keep[i]) out.push(round(points[i * 2]!), round(points[i * 2 + 1]!))
  return out
}

/** Distance from point p to segment ab. */
export function toSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax, dy = by - ay
  const len = dx * dx + dy * dy
  const t = len ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len)) : 0
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
}

/**
 * Quadratic segments through midpoints, flat as [x0,y0, cx,cy, x1,y1] per segment: each bends through an input point
 * and joins its neighbours at their shared midpoint, so the curve is smooth without overshooting the hand.
 */
export function curve(points: readonly number[]): number[] {
  const n = points.length >> 1
  const p = (i: number, k: 0 | 1) => points[i * 2 + k]!
  if (n < 2) return n ? [p(0, 0), p(0, 1), p(0, 0), p(0, 1), p(0, 0), p(0, 1)] : []
  if (n === 2) return [p(0, 0), p(0, 1), (p(0, 0) + p(1, 0)) / 2, (p(0, 1) + p(1, 1)) / 2, p(1, 0), p(1, 1)]
  const out: number[] = []
  let sx = p(0, 0), sy = p(0, 1)
  for (let i = 1; i < n - 1; i++) {
    const last = i === n - 2
    const ex = last ? p(n - 1, 0) : (p(i, 0) + p(i + 1, 0)) / 2
    const ey = last ? p(n - 1, 1) : (p(i, 1) + p(i + 1, 1)) / 2
    out.push(sx, sy, p(i, 0), p(i, 1), ex, ey)
    sx = ex; sy = ey
  }
  return out
}

/** The midpoint curve sampled into a polyline with vertices about `step` px apart, for tapering. */
export function flatten(points: readonly number[], step = 2): number[] {
  const segs = curve(points)
  if (!segs.length) return []
  const out = [segs[0]!, segs[1]!]
  for (let o = 0; o < segs.length; o += 6) {
    const [x0, y0, cx, cy, x1, y1] = segs.slice(o, o + 6) as [number, number, number, number, number, number]
    const pieces = Math.max(1, Math.ceil((Math.hypot(cx - x0, cy - y0) + Math.hypot(x1 - cx, y1 - cy)) / step))
    for (let i = 1; i <= pieces; i++) {
      const t = i / pieces, u = 1 - t
      out.push(u * u * x0 + 2 * u * t * cx + t * t * x1, u * u * y0 + 2 * u * t * cy + t * t * y1)
    }
  }
  return out
}

/**
 * One width factor per polyline piece: the ends thin out like a brush lifting off, without pressure data.
 * Quantized to sixteenths so a renderer can batch equal neighbours into one path without visible steps.
 */
export function taper(line: readonly number[], width: number): number[] {
  const lengths: number[] = []
  let total = 0
  for (let i = 2; i < line.length; i += 2) {
    const length = Math.hypot(line[i]! - line[i - 2]!, line[i + 1]! - line[i - 1]!)
    lengths.push(length)
    total += length
  }
  const span = Math.min(14 + width * 2, total / 2) || 1
  const out: number[] = []
  let at = 0
  for (const length of lengths) {
    const middle = at + length / 2
    at += length
    const f = 0.35 + 0.65 * Math.min(1, middle / span, (total - middle) / span)
    out.push(Math.round(f * 16) / 16)
  }
  return out
}

export interface Box { minX: number; minY: number; maxX: number; maxY: number }

/** The geometry a stroke covers, as one polyline (rectangles and ellipses closed). */
export function outline(stroke: Stroke): number[] {
  const p = stroke.points
  if (!isShape(stroke.kind) || p.length < 4) return [...p]
  const [x0, y0, x1, y1] = p as [number, number, number, number]
  if (stroke.kind === 'rect') return [x0, y0, x1, y0, x1, y1, x0, y1, x0, y0]
  if (stroke.kind !== 'ellipse') return [x0, y0, x1, y1]
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rx = Math.abs(x1 - x0) / 2, ry = Math.abs(y1 - y0) / 2
  const out: number[] = []
  for (let i = 0; i <= 48; i++) {
    const a = (i / 48) * Math.PI * 2
    out.push(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry)
  }
  return out
}

const boxes = new WeakMap<Stroke, Box>()

/** Bounds including the line width (and arrowhead). Cached per immutable stroke. */
export function bounds(stroke: Stroke): Box {
  const cached = boxes.get(stroke)
  if (cached) return cached
  const p = stroke.points
  const pad = widthOf(stroke.kind, stroke.size) / 2 + (stroke.kind === 'arrow' ? 8 + widthOf(stroke.kind, stroke.size) * 3 : 0)
  const box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }
  for (let i = 0; i < p.length; i += 2) {
    box.minX = Math.min(box.minX, p[i]!); box.maxX = Math.max(box.maxX, p[i]!)
    box.minY = Math.min(box.minY, p[i + 1]!); box.maxY = Math.max(box.maxY, p[i + 1]!)
  }
  const out = { minX: box.minX - pad, minY: box.minY - pad, maxX: box.maxX + pad, maxY: box.maxY + pad }
  boxes.set(stroke, out)
  return out
}

/** Whether an eraser of radius r at (x, y) touches the stroke's ink. */
export function hits(stroke: Stroke, x: number, y: number, r: number): boolean {
  const b = bounds(stroke)
  if (x < b.minX - r || x > b.maxX + r || y < b.minY - r || y > b.maxY + r) return false
  const reach = r + widthOf(stroke.kind, stroke.size) / 2
  const line = outline(stroke)
  if (line.length === 2) return Math.hypot(x - line[0]!, y - line[1]!) <= reach
  for (let i = 0; i + 3 < line.length; i += 2) {
    if (toSegment(x, y, line[i]!, line[i + 1]!, line[i + 2]!, line[i + 3]!) <= reach) return true
  }
  return false
}

/** Points along a move at most `step` apart, so a fast hand can't skip over a thin stroke. */
export function sweep(x0: number, y0: number, x1: number, y1: number, step: number): number[] {
  const count = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / Math.max(1, step)))
  const out: number[] = []
  for (let i = 1; i <= count; i++) out.push(x0 + ((x1 - x0) * i) / count, y0 + ((y1 - y0) * i) / count)
  return out
}

/** Union of all stroke bounds, or null for an empty board. */
export function extent(strokes: readonly Stroke[]): Box | null {
  if (!strokes.length) return null
  const out = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }
  for (const s of strokes) {
    const b = bounds(s)
    out.minX = Math.min(out.minX, b.minX); out.minY = Math.min(out.minY, b.minY)
    out.maxX = Math.max(out.maxX, b.maxX); out.maxY = Math.max(out.maxY, b.maxY)
  }
  return out
}
