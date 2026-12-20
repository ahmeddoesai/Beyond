// Bubble Pop rules, in world units: the field is 100 units tall and as wide as its aspect allows.

export type Kind = 'normal' | 'tiny' | 'gold' | 'time'

export interface Bubble {
  id: number
  kind: Kind
  /** Centre line the bubble wobbles around. */
  x: number
  y: number
  r: number
  /** Rise speed, units/s. */
  rise: number
  wobble: number
  freq: number
  phase: number
  hue: number
  born: number
}

export interface Combo { count: number; last: number }

export const ROUND = 45
/** Seconds between pops that still continue a combo. */
export const COMBO_WINDOW = 1.1
export const TIME_BONUS = 3
export const VALUES: Record<Kind, number> = { normal: 10, tiny: 25, gold: 50, time: 10 }

const lerp = (a: number, b: number, t: number) => a + (b - a) * Math.min(1, Math.max(0, t))

/** Seconds until the next bubble: faster as the round goes on, and faster still in the final frenzy. */
export function spawnInterval(elapsed: number, frenzy: boolean): number {
  return lerp(0.45, 0.22, elapsed / ROUND) * (frenzy ? 0.65 : 1)
}

export function spawnBubble(rand: () => number, worldW: number, elapsed: number, id: number, frenzy = false): Bubble {
  const roll = rand()
  const gold = frenzy ? 0.12 : 0.06
  const kind: Kind = roll < gold ? 'gold' : roll < gold + (elapsed > 8 ? 0.035 : 0) ? 'time' : roll < 0.34 ? 'tiny' : 'normal'
  const r = kind === 'tiny' ? 2.4 + rand() * 0.9 : kind === 'normal' ? 4.6 + rand() * 3.2 : 5.6 + rand() * 0.8
  const speed = { normal: 1, tiny: 1.3, gold: 1.25, time: 1.1 }[kind]
  return {
    id, kind, r,
    x: r + rand() * Math.max(0, worldW - r * 2),
    y: 100 + r + 1,
    rise: lerp(12, 24, elapsed / ROUND) * speed * (0.85 + rand() * 0.3),
    wobble: 1 + rand() * 2.6,
    freq: 1.2 + rand() * 1.6,
    phase: rand() * Math.PI * 2,
    hue: 185 + rand() * 130,
    born: elapsed,
  }
}

/** Where the bubble is across the field at `time`. */
export const bubbleX = (b: Bubble, time: number) => b.x + Math.sin(time * b.freq + b.phase) * b.wobble

/** Count a pop: pops within the window grow the combo, which lifts the multiplier every four pops up to ×5. */
export function registerPop(combo: Combo, now: number, kind: Kind) {
  const count = now - combo.last <= COMBO_WINDOW ? combo.count + 1 : 1
  const multiplier = Math.min(5, 1 + Math.floor((count - 1) / 4))
  return { combo: { count, last: now }, multiplier, points: VALUES[kind] * multiplier }
}

/** Does the fingertip's path from a to b touch the circle? Catches fast swipes between camera frames. */
export function segmentHitsCircle(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, r: number): boolean {
  const ex = bx - ax, ey = by - ay
  const len2 = ex * ex + ey * ey
  const k = len2 === 0 ? 0 : Math.min(1, Math.max(0, ((cx - ax) * ex + (cy - ay) * ey) / len2))
  const dx = ax + k * ex - cx, dy = ay + k * ey - cy
  return dx * dx + dy * dy <= r * r
}
