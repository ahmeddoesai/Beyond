export interface Vec { x: number; y: number }
export interface Circle extends Vec { r: number }
export interface Rect { x: number; y: number; w: number; h: number }
/** Unit normal pointing from the obstacle towards the circle, and how far they overlap. */
export interface Contact { nx: number; ny: number; depth: number }
/** A moving disc. Use `m: Infinity` for something that never gives way. */
export interface Body extends Circle { vx: number; vy: number; m: number }

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

export function circleCircle(a: Circle, b: Circle): Contact | null {
  const dx = a.x - b.x, dy = a.y - b.y, d = Math.hypot(dx, dy), depth = a.r + b.r - d
  if (depth <= 0) return null
  return d > 1e-9 ? { nx: dx / d, ny: dy / d, depth } : { nx: 0, ny: -1, depth }
}

export function circleRect(c: Circle, r: Rect): Contact | null {
  const px = clamp(c.x, r.x, r.x + r.w), py = clamp(c.y, r.y, r.y + r.h)
  const dx = c.x - px, dy = c.y - py, d = Math.hypot(dx, dy)
  if (d > 1e-9) return d < c.r ? { nx: dx / d, ny: dy / d, depth: c.r - d } : null
  // The centre is inside the rectangle: leave through the nearest side.
  const sides: Contact[] = [
    { nx: -1, ny: 0, depth: c.x - r.x + c.r },
    { nx: 1, ny: 0, depth: r.x + r.w - c.x + c.r },
    { nx: 0, ny: -1, depth: c.y - r.y + c.r },
    { nx: 0, ny: 1, depth: r.y + r.h - c.y + c.r },
  ]
  return sides.reduce((a, b) => b.depth < a.depth ? b : a)
}

/** Velocity after bouncing off a surface with unit normal n; unchanged if already moving away. */
export function reflect(v: Vec, n: Vec, restitution = 1): Vec {
  const dot = v.x * n.x + v.y * n.y
  if (dot >= 0) return { x: v.x, y: v.y }
  return { x: v.x - (1 + restitution) * dot * n.x, y: v.y - (1 + restitution) * dot * n.y }
}

/** Separate two discs in inverse proportion to their mass and exchange an impulse. Returns its size (0: no hit). */
export function collide(a: Body, b: Body, restitution: number): number {
  const c = circleCircle(a, b)
  const ia = 1 / a.m, ib = 1 / b.m, total = ia + ib
  if (!c || total === 0) return 0
  a.x += c.nx * c.depth * ia / total; a.y += c.ny * c.depth * ia / total
  b.x -= c.nx * c.depth * ib / total; b.y -= c.ny * c.depth * ib / total
  const vn = (a.vx - b.vx) * c.nx + (a.vy - b.vy) * c.ny
  if (vn >= 0) return 0
  const j = -(1 + restitution) * vn / total
  a.vx += j * ia * c.nx; a.vy += j * ia * c.ny
  b.vx -= j * ib * c.nx; b.vy -= j * ib * c.ny
  return j
}

/** Where a ball travelling in a straight line reaches `along`, folding bounces off the walls at 0 and `span`. */
export function bounceAt(from: number, velocity: number, time: number, span: number): number {
  if (span <= 0) return 0
  const p = ((from + velocity * time) % (2 * span) + 2 * span) % (2 * span)
  return p > span ? 2 * span - p : p
}
