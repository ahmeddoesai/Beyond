// Air Basketball physics, in world units: the court is 100 units tall and as wide as its aspect allows.

export interface Vec { x: number; y: number }
export interface Body { x: number; y: number; vx: number; vy: number; r: number }
/** A pointer position over time; `t` in milliseconds. */
export interface Sample { t: number; x: number; y: number }
export type Crossing = 'down' | 'up' | null

export const GRAVITY = 165
export const FLOOR = 93
export const RIM_HALF = 7.4
/** Radius of the collider at each end of the rim. */
export const RIM_KNOT = 0.75
export const BOARD_TOP = 17
export const BOARD_BOTTOM = 3
const BOARD_GAP = 1.4

export const boardX = (hoop: Vec) => hoop.x + RIM_HALF + BOARD_GAP

/**
 * Throw velocity (units/s) as the least-squares slope of the samples from the last `windowMs`,
 * which smooths the 30 Hz staircase hand tracking produces. Capped at `max`.
 */
export function estimateThrow(samples: readonly Sample[], now: number, windowMs = 100, max = Infinity): Vec {
  let recent = samples.filter(s => s.t >= now - windowMs && s.t <= now)
  if (recent.length < 2) recent = samples.filter(s => s.t <= now).slice(-2)
  if (recent.length < 2) return { x: 0, y: 0 }
  const n = recent.length
  let mt = 0, mx = 0, my = 0
  for (const s of recent) { mt += s.t / n; mx += s.x / n; my += s.y / n }
  let tt = 0, tx = 0, ty = 0
  for (const s of recent) {
    const dt = s.t - mt
    tt += dt * dt; tx += dt * (s.x - mx); ty += dt * (s.y - my)
  }
  if (tt === 0) return { x: 0, y: 0 }
  let x = tx / tt * 1000, y = ty / tt * 1000
  const speed = Math.hypot(x, y)
  if (speed > max) { x *= max / speed; y *= max / speed }
  return { x, y }
}

/** Push the ball out of a fixed circle and bounce it. Returns the impact speed, 0 without contact. */
export function collideCircle(b: Body, c: Vec, radius: number, restitution: number): number {
  const dx = b.x - c.x, dy = b.y - c.y, reach = b.r + radius
  const d2 = dx * dx + dy * dy
  if (d2 >= reach * reach) return 0
  const d = Math.sqrt(d2)
  const nx = d > 1e-9 ? dx / d : 0, ny = d > 1e-9 ? dy / d : -1
  b.x = c.x + nx * reach
  b.y = c.y + ny * reach
  const vn = b.vx * nx + b.vy * ny
  if (vn >= 0) return 1e-6
  b.vx -= (1 + restitution) * vn * nx
  b.vy -= (1 + restitution) * vn * ny
  return -vn
}

/** The same against a segment, such as the backboard: collide with its closest point. */
export function collideSegment(b: Body, a: Vec, c: Vec, restitution: number): number {
  const ex = c.x - a.x, ey = c.y - a.y
  const len2 = ex * ex + ey * ey
  const k = len2 === 0 ? 0 : Math.min(1, Math.max(0, ((b.x - a.x) * ex + (b.y - a.y) * ey) / len2))
  return collideCircle(b, { x: a.x + k * ex, y: a.y + k * ey }, 0, restitution)
}

/** Did the ball's centre cross the rim line between the rim's inner edges, and which way? */
export function hoopCrossing(prevY: number, y: number, x: number, rimY: number, left: number, right: number): Crossing {
  if (x <= left || x >= right) return null
  if (prevY < rimY && y >= rimY) return 'down'
  if (prevY >= rimY && y < rimY) return 'up'
  return null
}

/**
 * Hands are noisier than a mouse, so a throw that is already close gets pulled toward the arc
 * that drops through `target` at the same horizontal speed. Wild throws are left alone.
 */
export function assistThrow(v: Vec, from: Vec, target: Vec, strength = 0.85, tolerance = 0.2): Vec {
  const T = v.x > 0 ? (target.x - from.x) / v.x : 0
  if (T < 0.2 || T > 2.5) return v
  const ideal = (target.y - from.y - 0.5 * GRAVITY * T * T) / T
  if (Math.abs(v.y - ideal) > tolerance * Math.max(40, Math.abs(ideal))) return v
  return { x: v.x, y: v.y + (ideal - v.y) * strength }
}

/** Points multiplier for the next basket after `streak` baskets in a row. */
export const streakMultiplier = (streak: number) => Math.min(4, 1 + Math.floor(streak / 2))

export interface StepEvents { rim: number; board: number; floor: number; crossing: Crossing }

/** One fixed step of flight: gravity, rim, backboard, floor and walls. */
export function advance(b: Body, hoop: Vec, worldW: number, dt: number): StepEvents {
  const prevY = b.y
  b.vy += GRAVITY * dt
  b.x += b.vx * dt
  b.y += b.vy * dt
  const rim = Math.max(
    collideCircle(b, { x: hoop.x - RIM_HALF, y: hoop.y }, RIM_KNOT, 0.5),
    collideCircle(b, { x: hoop.x + RIM_HALF, y: hoop.y }, RIM_KNOT, 0.5),
  )
  const bx = boardX(hoop)
  const board = collideSegment(b, { x: bx, y: hoop.y - BOARD_TOP }, { x: bx, y: hoop.y + BOARD_BOTTOM }, 0.62)
  let floor = 0
  if (b.y + b.r >= FLOOR) {
    b.y = FLOOR - b.r
    if (b.vy > 12) { floor = b.vy; b.vy *= -0.58; b.vx *= 0.88 }
    else { b.vy = 0; b.vx *= Math.exp(-dt * 2.2) }
  }
  if (b.x - b.r < 0) { b.x = b.r; b.vx = Math.abs(b.vx) * 0.6 }
  if (b.x + b.r > worldW) { b.x = worldW - b.r; b.vx = -Math.abs(b.vx) * 0.6 }
  const crossing = hoopCrossing(prevY, b.y, b.x, hoop.y, hoop.x - RIM_HALF + RIM_KNOT, hoop.x + RIM_HALF - RIM_KNOT)
  return { rim, board, floor, crossing }
}
