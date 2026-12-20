import type { Difficulty } from './storage'

const MULTIPLIER: Record<Difficulty, number> = { easy: 1, normal: 1.5, hard: 2 }

/** Points for a match against the computer: 100 a point, 10 a touch, a win bonus growing with the margin, scaled by difficulty. */
export function matchScore(r: { points: number; against: number; hits: number; won: boolean; difficulty: Difficulty }): number {
  const bonus = r.won ? 300 + 50 * Math.max(0, r.points - r.against) : 0
  return Math.round((r.points * 100 + r.hits * 10 + bonus) * MULTIPLIER[r.difficulty])
}
