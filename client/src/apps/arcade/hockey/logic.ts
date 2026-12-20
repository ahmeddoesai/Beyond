import { bounceAt, circleCircle, clamp, collide, reflect, type Body } from '../engine/collide'
import type { Difficulty } from '../engine/storage'

/**
 * The table, in world units, seen from above with the computer's goal at the top (y = 0) and
 * yours at the bottom (y = TL), the end nearest you. On wide windows it is drawn turned so your
 * goal is on the right, next to the hand most people use; the physics never changes.
 */
export const TW = 600
export const TL = 1000
export const GOAL = 200
export const PUCK_R = 24
export const MALLET_R = 40
export const TARGET = 7

const WALL_E = 0.88
const HIT_E = 0.9
const PUCK_MASS = 1
const MALLET_MASS = 6
const MAX_PUCK = 2300
const FRICTION = 0.3
/** A hand can't teleport the mallet: tracking jumps become fast but finite swings. */
export const PLAYER_SPEED = 3200
const SERVE_DELAY = 1
const GUARD_Y = 96
const POSTS = [TW / 2 - GOAL / 2, TW / 2 + GOAL / 2].flatMap(x => [{ x, y: 0, r: 0 }, { x, y: TL, r: 0 }])

export type Who = 'you' | 'cpu'
export interface Mallet extends Body { tx: number; ty: number }
export interface HockeyState {
  difficulty: Difficulty
  puck: Body
  you: Mallet
  cpu: Mallet
  score: Record<Who, number>
  hits: Record<Who, number>
  /** Seconds until the puck drops after a goal; 0 while live. */
  serve: number
  serveTo: Who
  winner: Who | null
  ai: { timer: number; tx: number; ty: number; err: number; stall: number }
}

export type HockeyEvent =
  | { type: 'hit'; who: Who; x: number; y: number; power: number }
  | { type: 'wall'; x: number; y: number; power: number }
  | { type: 'goal'; who: Who; x: number }
  | { type: 'win'; who: Who }

export const AI: Record<Difficulty, { speed: number; reaction: number; error: number }> = {
  easy: { speed: 700, reaction: 0.3, error: 90 },
  normal: { speed: 1000, reaction: 0.2, error: 60 },
  hard: { speed: 1900, reaction: 0.09, error: 16 },
}

const mallet = (y: number): Mallet => ({ x: TW / 2, y, vx: 0, vy: 0, r: MALLET_R, m: MALLET_MASS, tx: TW / 2, ty: y })
const spot = (who: Who) => who === 'you' ? TL * 0.7 : TL * 0.3

export function createHockey(difficulty: Difficulty): HockeyState {
  return {
    difficulty,
    puck: { x: TW / 2, y: spot('you'), vx: 0, vy: 0, r: PUCK_R, m: PUCK_MASS },
    you: mallet(TL - 110), cpu: mallet(120),
    score: { you: 0, cpu: 0 }, hits: { you: 0, cpu: 0 },
    serve: SERVE_DELAY + 0.3, serveTo: 'you', winner: null,
    ai: { timer: 0, tx: TW / 2, ty: 120, err: 0, stall: 0 },
  }
}

/** Each side's mallet stays in its own half (its centre may reach the centre line). */
export function halfOf(who: Who): [number, number] {
  return who === 'you' ? [TL / 2, TL - MALLET_R] : [MALLET_R, TL / 2]
}

export function moveMallet(m: Mallet, who: Who, dt: number, maxSpeed: number) {
  const [top, bottom] = halfOf(who)
  const tx = clamp(m.tx, MALLET_R, TW - MALLET_R), ty = clamp(m.ty, top, bottom)
  let dx = tx - m.x, dy = ty - m.y
  const d = Math.hypot(dx, dy), max = maxSpeed * dt
  if (d > max) { dx *= max / d; dy *= max / d }
  m.x += dx; m.y += dy
  m.vx = dx / dt; m.vy = dy / dt
}

/** Keep the puck on the table: side and end rails bounce, goal mouths let it through, posts deflect. */
function rails(s: HockeyState, events: HockeyEvent[]) {
  const p = s.puck, mouth = Math.abs(p.x - TW / 2) < GOAL / 2
  const bounce = (nx: number, ny: number) => {
    const before = Math.hypot(p.vx, p.vy), v = reflect({ x: p.vx, y: p.vy }, { x: nx, y: ny }, WALL_E)
    p.vx = v.x; p.vy = v.y
    if (before > 120) events.push({ type: 'wall', x: p.x - nx * PUCK_R, y: p.y - ny * PUCK_R, power: before })
  }
  if (p.y >= 0 && p.y <= TL) {
    if (p.x < PUCK_R) { p.x = PUCK_R; bounce(1, 0) }
    if (p.x > TW - PUCK_R) { p.x = TW - PUCK_R; bounce(-1, 0) }
  } else {
    // Inside a goal: its sides hold the puck.
    p.x = clamp(p.x, TW / 2 - GOAL / 2 + PUCK_R, TW / 2 + GOAL / 2 - PUCK_R)
  }
  if (!mouth && p.y < PUCK_R) { p.y = PUCK_R; bounce(0, 1) }
  if (!mouth && p.y > TL - PUCK_R) { p.y = TL - PUCK_R; bounce(0, -1) }
  for (const post of POSTS) {
    const c = circleCircle(p, post)
    if (!c) continue
    p.x += c.nx * c.depth; p.y += c.ny * c.depth
    bounce(c.nx, c.ny)
  }
}

function hit(s: HockeyState, who: Who, events: HockeyEvent[]) {
  const m = s[who], p = s.puck
  const power = collide(m, p, HIT_E)
  if (power <= 0) return
  const speed = Math.hypot(p.vx, p.vy)
  if (speed > MAX_PUCK) { p.vx *= MAX_PUCK / speed; p.vy *= MAX_PUCK / speed }
  s.hits[who]++
  events.push({ type: 'hit', who, x: (m.x + p.x) / 2, y: (m.y + p.y) / 2, power })
}

/** The computer: guards the goal line against shots, attacks a puck in its half from behind, waits otherwise. */
export function aiTarget(s: HockeyState, dt: number, rand: () => number): { x: number; y: number } {
  const a = s.ai, p = s.puck, m = s.cpu, skill = AI[s.difficulty]
  a.stall = Math.hypot(p.vx, p.vy) < 40 && p.y < TL / 2 ? a.stall + dt : 0
  a.timer -= dt
  if (a.timer > 0) return { x: a.tx, y: a.ty }
  a.timer = skill.reaction * (0.7 + rand() * 0.6)
  a.err = (rand() * 2 - 1) * skill.error
  const reach = PUCK_R + MALLET_R
  if (s.serve > 0) {
    a.tx = TW / 2; a.ty = 120
  } else if (p.y < TL / 2 + PUCK_R && p.vy > -260) {
    if (a.stall > 2.5) {
      // A puck stuck against the rail: just go and knock it loose.
      a.tx = p.x; a.ty = p.y
    } else {
      // Line up behind the puck on the way to your goal, then drive through it.
      let ux = TW / 2 + a.err * 2 - p.x, uy = TL - p.y
      const len = Math.hypot(ux, uy) || 1
      ux /= len; uy /= len
      const along = (m.x - p.x) * ux + (m.y - p.y) * uy, across = (m.x - p.x) * -uy + (m.y - p.y) * ux
      const side = across < 0 ? -1 : 1
      let lu: number, lv: number
      if (along < -reach * 0.6 && Math.abs(across) < MALLET_R * 0.7) { lu = 140; lv = 0 }
      else if (along > -reach * 0.6 && Math.abs(across) < reach + 10) { lu = Math.max(along, -reach); lv = side * (reach + 18) }
      else { lu = -(reach + 8); lv = 0 }
      a.tx = p.x + ux * lu - uy * lv
      a.ty = p.y + uy * lu + ux * lv
    }
  } else if (p.vy < 0) {
    const time = (GUARD_Y - p.y) / p.vy
    const x = PUCK_R + bounceAt(p.x - PUCK_R, p.vx, time, TW - 2 * PUCK_R)
    a.tx = clamp(x + a.err, TW / 2 - GOAL / 2 - 30, TW / 2 + GOAL / 2 + 30)
    a.ty = GUARD_Y
  } else {
    a.tx = TW / 2 + (p.x - TW / 2) * 0.4 + a.err
    a.ty = 130
  }
  return { x: a.tx, y: a.ty }
}

function goal(s: HockeyState, who: Who, events: HockeyEvent[]) {
  s.score[who]++
  events.push({ type: 'goal', who, x: s.puck.x })
  const conceded: Who = who === 'you' ? 'cpu' : 'you'
  s.puck = { x: TW / 2, y: spot(conceded), vx: 0, vy: 0, r: PUCK_R, m: PUCK_MASS }
  if (s.score[who] >= TARGET) {
    s.winner = who
    events.push({ type: 'win', who })
    return
  }
  s.serve = SERVE_DELAY
  s.serveTo = conceded
}

/** Advance by `dt` seconds. Set `you.tx` / `you.ty` from the player's input first. */
export function stepHockey(s: HockeyState, dt: number, rand: () => number = Math.random): HockeyEvent[] {
  const events: HockeyEvent[] = []
  if (s.winner) return events
  const target = aiTarget(s, dt, rand)
  s.cpu.tx = target.x; s.cpu.ty = target.y
  moveMallet(s.you, 'you', dt, PLAYER_SPEED)
  moveMallet(s.cpu, 'cpu', dt, AI[s.difficulty].speed)
  if (s.serve > 0) {
    s.serve = Math.max(0, s.serve - dt)
    return events
  }
  const p = s.puck, k = Math.exp(-FRICTION * dt)
  p.vx *= k; p.vy *= k
  p.x += p.vx * dt; p.y += p.vy * dt
  rails(s, events)
  for (const who of ['you', 'cpu'] as const) {
    hit(s, who, events)
    rails(s, events)
    // Pinned against a rail: the mallet gives way, never the puck.
    const c = circleCircle(s[who], p)
    if (c) { s[who].x += c.nx * c.depth; s[who].y += c.ny * c.depth }
  }
  if (p.y < -PUCK_R) goal(s, 'you', events)
  else if (p.y > TL + PUCK_R) goal(s, 'cpu', events)
  return events
}
