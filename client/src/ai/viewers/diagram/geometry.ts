import type { Axis, Point } from './layout'

/** A node box by its centre. */
export interface Box { x: number; y: number; w: number; h: number }
/** `d` is the curve, `head` the arrowhead, `along` a point at 0..1 of the way, `hull` every control point (for bounds). */
export interface EdgeGeom { d: string; head: string; along: (t: number) => Point; hull: Point[] }

type Seg = [Point, Point, Point, Point]
const f = (n: number) => Math.round(n * 10) / 10
const add = (p: Point, v: Point, k: number): Point => ({ x: p.x + v.x * k, y: p.y + v.y * k })
const unit = (v: Point): Point => { const l = Math.hypot(v.x, v.y) || 1; return { x: v.x / l, y: v.y / l } }

/** Where the ray from the box centre towards `p` leaves the box. */
export function boxExit(b: Box, p: Point): Point {
  const dx = p.x - b.x, dy = p.y - b.y
  if (!dx && !dy) return { x: b.x, y: b.y }
  const t = Math.min(dx ? b.w / 2 / Math.abs(dx) : Infinity, dy ? b.h / 2 / Math.abs(dy) : Infinity)
  return { x: b.x + dx * t, y: b.y + dy * t }
}

/**
 * Midpoint of the side of `b` that faces `p`, with its outward normal. Layered layouts keep to their main
 * axis whenever the two ends are apart along it; otherwise the dominant direction (scaled by `bias`) wins.
 */
function side(b: Box, p: Point, axis: Axis): [Point, Point] {
  const dx = p.x - b.x, dy = p.y - b.y
  const horizontal = axis === 'h' ? Math.abs(dx) > b.w / 2 + 12 || Math.abs(dx) >= Math.abs(dy)
    : axis === 'v' ? !(Math.abs(dy) > b.h / 2 + 12 || Math.abs(dy) >= Math.abs(dx))
    : Math.abs(dx) >= Math.abs(dy)
  if (horizontal) { const s = dx < 0 ? -1 : 1; return [{ x: b.x + s * b.w / 2, y: b.y }, { x: s, y: 0 }] }
  const s = dy < 0 ? -1 : 1
  return [{ x: b.x, y: b.y + s * b.h / 2 }, { x: 0, y: s }]
}

const at = ([a, b, c, d]: Seg, t: number): Point => {
  const u = 1 - t
  return { x: u * u * u * a.x + 3 * u * u * t * b.x + 3 * u * t * t * c.x + t * t * t * d.x, y: u * u * u * a.y + 3 * u * u * t * b.y + 3 * u * t * t * c.y + t * t * t * d.y }
}

function build(segs: Seg[]): EdgeGeom {
  const first = segs[0]!, last = segs[segs.length - 1]!
  const tip = last[3]
  // Aim the head along the curve's final tangent (falls back to the chord when handles collapse).
  const dir = unit({ x: tip.x - last[2].x || tip.x - first[0].x, y: tip.y - last[2].y || tip.y - first[0].y })
  const n = { x: -dir.y, y: dir.x }
  const base = add(tip, dir, -8)
  const l = add(base, n, 4.6), r = add(base, n, -4.6)
  return {
    d: `M${f(first[0].x)} ${f(first[0].y)}` + segs.map(([, b, c, e]) => `C${f(b.x)} ${f(b.y)} ${f(c.x)} ${f(c.y)} ${f(e.x)} ${f(e.y)}`).join(''),
    head: `M${f(l.x)} ${f(l.y)}L${f(tip.x)} ${f(tip.y)}L${f(r.x)} ${f(r.y)}`,
    along: t => { const i = Math.min(segs.length - 1, Math.floor(t * segs.length)); return at(segs[i]!, t * segs.length - i) },
    hull: segs.flat(),
  }
}

/** A loop off the top-right corner for an edge from a node to itself. */
export function selfLoop(b: Box): EdgeGeom {
  const s = { x: b.x + b.w / 2 - 18, y: b.y - b.h / 2 }, e = { x: b.x + b.w / 2, y: b.y - b.h / 2 + 12 }
  return build([[s, { x: s.x, y: s.y - 38 }, { x: e.x + 38, y: e.y }, e]])
}

/**
 * Smooth edge from `a` to `b`. Flow/tree edges leave and enter through the facing sides with handles
 * along that side's normal and pass through `via` waypoints; back-edges arc around the outside;
 * radial spokes bend along the rings around `hub`.
 */
export function edgeGeometry(a: Box, b: Box, opt: { axis: Axis; via?: Point[]; back?: boolean; hub?: Point | undefined; shift?: number | undefined }): EdgeGeom {
  const via = opt.via ?? []
  if (opt.shift) {
    const by = opt.axis === 'h' ? { x: 0, y: opt.shift } : { x: opt.shift, y: 0 }
    a = { ...a, ...add(a, by, 1) }
    b = { ...b, ...add(b, by, 1) }
  }
  if (opt.axis === 'radial' && via[0]) {
    const c = via[0], s = boxExit(a, c), e = boxExit(b, c)
    return build([[s, add(s, { x: c.x - s.x, y: c.y - s.y }, 2 / 3), add(e, { x: c.x - e.x, y: c.y - e.y }, 2 / 3), e]])
  }
  if (opt.back && opt.axis !== 'radial') {
    if (opt.axis === 'h') {
      const top = Math.min(a.y - a.h / 2, b.y - b.h / 2) - 38 - Math.abs(a.x - b.x) * 0.08
      const s = { x: a.x, y: a.y - a.h / 2 }, e = { x: b.x, y: b.y - b.h / 2 }
      return build([[s, { x: s.x, y: top }, { x: e.x, y: top }, e]])
    }
    const right = Math.max(a.x + a.w / 2, b.x + b.w / 2) + 38 + Math.abs(a.y - b.y) * 0.08
    const s = { x: a.x + a.w / 2, y: a.y }, e = { x: b.x + b.w / 2, y: b.y }
    return build([[s, { x: right, y: s.y }, { x: right, y: e.y }, e]])
  }
  if (opt.axis === 'radial' && opt.hub) {
    const hub = opt.hub
    const ra = Math.hypot(a.x - hub.x, a.y - hub.y), rb = Math.hypot(b.x - hub.x, b.y - hub.y)
    const rm = (ra + rb) / 2
    const ua = ra > 1 ? unit({ x: a.x - hub.x, y: a.y - hub.y }) : unit({ x: b.x - hub.x, y: b.y - hub.y })
    const ub = rb > 1 ? unit({ x: b.x - hub.x, y: b.y - hub.y }) : ua
    const c1 = add(hub, ua, rm), c2 = add(hub, ub, rm)
    const s = boxExit(a, ra > 1 ? c1 : b), e = boxExit(b, c2)
    return build([[s, { x: (s.x + c1.x * 2) / 3, y: (s.y + c1.y * 2) / 3 }, { x: (e.x + c2.x * 2) / 3, y: (e.y + c2.y * 2) / 3 }, e]])
  }
  const [s, ns] = side(a, via[0] ?? b, opt.axis)
  const [e, ne] = side(b, via[via.length - 1] ?? a, opt.axis)
  const pts = [s, ...via, e]
  // Waypoints keep the main-axis tangent so chained segments join smoothly.
  const main = opt.axis === 'v' ? { x: 0, y: 1 } : { x: 1, y: 0 }
  const tangentAt = (i: number, towards: Point): Point => {
    if (i === 0) return ns
    if (i === pts.length - 1) return { x: -ne.x, y: -ne.y }
    const p = pts[i]!, sign = (towards.x - p.x) * main.x + (towards.y - p.y) * main.y < 0 ? -1 : 1
    return { x: main.x * sign, y: main.y * sign }
  }
  const segs: Seg[] = []
  for (let i = 0; i < pts.length - 1; i++) {
    const p = pts[i]!, q = pts[i + 1]!
    const tp = tangentAt(i, q), tq = tangentAt(i + 1, i + 1 === pts.length - 1 ? p : pts[i + 2]!)
    const reach = (t: Point) => Math.max(26, Math.abs((q.x - p.x) * t.x + (q.y - p.y) * t.y) * 0.5)
    segs.push([p, add(p, tp, reach(tp)), add(q, tq, -reach(tq)), q])
  }
  return build(segs)
}

/** Where each edge's label (`widths`, 0 for none) sits: the middle, or further along when a node or another label is there. */
export function placeLabels(geoms: EdgeGeom[], widths: number[], nodes: Box[], apart: (edge: number) => boolean): Point[] {
  const taken: Box[] = [...nodes]
  return geoms.map((g, i) => {
    const w = widths[i]!
    const free = (p: Point) => !taken.some(b => Math.abs(b.x - p.x) < (b.w + w) / 2 && Math.abs(b.y - p.y) < (b.h + 21) / 2)
    const spots = (apart(i) ? [0.27, 0.73, 0.5] : [0.5, 0.35, 0.65, 0.22, 0.78]).map(g.along)
    const p = (w && spots.find(free)) || spots[0]!
    if (w) taken.push({ ...p, w, h: 21 })
    return p
  })
}
