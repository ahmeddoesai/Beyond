import { bounceAt, clamp } from '../engine/collide'
import type { Difficulty } from '../engine/storage'

/** The court, in world units: 16:10, left to right. */
export const W = 1000
export const H = 625
export const PADDLE_H = 124
export const PADDLE_W = 18
export const INSET = 34
export const BALL_R = 11
export const TARGET = 7
export const LEFT_FACE = INSET + PADDLE_W
export const RIGHT_FACE = W - INSET - PADDLE_W

const START_SPEED = 560
const SPEED_UP = 1.045
const MAX_SPEED = 1500
const MAX_ANGLE = 1.05 // never steeper than ~60° from horizontal
const HAND_SPEED = 2600 // a player's paddle can't teleport: jitter and tracking jumps are smoothed out
const FOLLOW = 22 // 1/s: how quickly a paddle closes on where it's told to be
const SERVE_DELAY = 1.1

export type Side = 'left' | 'right'
export type Mode = 'solo' | 'duo'

export interface Paddle { y: number; vy: number; target: number }
export interface Ball { x: number; y: number; vx: number; vy: number; spin: number }
export interface PongState {
  mode: Mode
  difficulty: Difficulty
  left: Paddle
  right: Paddle
  ball: Ball
  score: Record<Side, number>
  hits: Record<Side, number>
  rally: number
  longest: number
  /** Seconds until the ball is served; 0 while in play. */
  serve: number
  serveTo: Side
  winner: Side | null
  cpu: { timer: number; aim: number }
}

export type PongEvent =
  | { type: 'hit'; side: Side; x: number; y: number; speed: number }
  | { type: 'wall'; x: number; y: number }
  | { type: 'point'; side: Side }
  | { type: 'win'; side: Side }

/** In solo play the computer holds the left paddle and you the right, next to your (usually right) hand. */
export const CPU: Record<Difficulty, { reaction: number; error: number; speed: number; commit: number }> = {
  easy: { reaction: 0.26, error: 62, speed: 620, commit: 0.42 },
  normal: { reaction: 0.18, error: 42, speed: 860, commit: 0.34 },
  hard: { reaction: 0.1, error: 22, speed: 1250, commit: 0.25 },
}

const paddle = (): Paddle => ({ y: H / 2, vy: 0, target: H / 2 })

export function createPong(mode: Mode, difficulty: Difficulty): PongState {
  return {
    mode, difficulty, left: paddle(), right: paddle(),
    ball: { x: W / 2, y: H / 2, vx: 0, vy: 0, spin: 0 },
    score: { left: 0, right: 0 }, hits: { left: 0, right: 0 }, rally: 0, longest: 0,
    serve: SERVE_DELAY + 0.4, serveTo: 'right', winner: null, cpu: { timer: 0, aim: H / 2 },
  }
}

/** Where a ball now at (x, y) moving (vx, vy) will cross `atX`, bouncing off the top and bottom walls. */
export function predictY(ball: Pick<Ball, 'x' | 'y' | 'vx' | 'vy'>, atX: number): number {
  const time = (atX - ball.x) / ball.vx
  if (!Number.isFinite(time) || time < 0) return ball.y
  return BALL_R + bounceAt(ball.y - BALL_R, ball.vy, time, H - 2 * BALL_R)
}

/** The computer looks again every `reaction` seconds and misjudges more as the ball gets faster, so it can be beaten. */
export function cpuTarget(s: PongState, dt: number, rand: () => number): number {
  const c = s.cpu, skill = CPU[s.difficulty], b = s.ball
  c.timer -= dt
  // Once the ball is close it has committed, so late curl and steep angles can beat it.
  if (c.timer > 0 || (b.vx < 0 && b.x < W * skill.commit)) return c.aim
  c.timer = skill.reaction * (0.75 + rand() * 0.5)
  if (s.serve > 0 || b.vx >= 0) {
    c.aim = H / 2 + (b.y - H / 2) * 0.35
  } else {
    const pace = Math.hypot(b.vx, b.vy) / START_SPEED
    c.aim = predictY(b, LEFT_FACE + BALL_R) + (rand() * 2 - 1) * skill.error * pace ** 1.5
  }
  return c.aim
}

export function movePaddle(p: Paddle, dt: number, maxSpeed: number) {
  const target = clamp(p.target, PADDLE_H / 2, H - PADDLE_H / 2)
  const v = clamp((target - p.y) * FOLLOW, -maxSpeed, maxSpeed)
  p.y = clamp(p.y + v * dt, PADDLE_H / 2, H - PADDLE_H / 2)
  p.vy = v
}

function serve(s: PongState, rand: () => number) {
  const angle = (rand() * 2 - 1) * 0.42
  const dir = s.serveTo === 'left' ? -1 : 1
  const speed = START_SPEED * (s.difficulty === 'easy' ? 0.88 : 1)
  s.ball = { x: W / 2, y: H / 2, vx: dir * speed * Math.cos(angle), vy: speed * Math.sin(angle), spin: 0 }
}

/** Return the ball: the farther from the paddle's centre, the steeper; a moving paddle adds curl. */
function strike(s: PongState, side: Side, y: number, events: PongEvent[]) {
  const p = s[side], b = s.ball, dir = side === 'left' ? 1 : -1
  const offset = clamp((y - p.y) / (PADDLE_H / 2 + BALL_R), -1, 1)
  const speed = Math.min(MAX_SPEED, Math.hypot(b.vx, b.vy) * SPEED_UP)
  const angle = clamp(offset * 0.9 + clamp(p.vy / 4000, -0.3, 0.3), -MAX_ANGLE, MAX_ANGLE)
  b.vx = dir * speed * Math.cos(angle)
  b.vy = speed * Math.sin(angle)
  b.spin = clamp(p.vy / 1600, -1.1, 1.1)
  b.x = side === 'left' ? LEFT_FACE + BALL_R : RIGHT_FACE - BALL_R
  b.y = clamp(y, BALL_R, H - BALL_R)
  s.rally++
  s.hits[side]++
  s.longest = Math.max(s.longest, s.rally)
  events.push({ type: 'hit', side, x: b.x, y: b.y, speed })
}

function point(s: PongState, side: Side, events: PongEvent[]) {
  s.score[side]++
  s.rally = 0
  events.push({ type: 'point', side })
  s.ball = { x: W / 2, y: H / 2, vx: 0, vy: 0, spin: 0 }
  if (s.score[side] >= TARGET) {
    s.winner = side
    events.push({ type: 'win', side })
    return
  }
  s.serve = SERVE_DELAY
  s.serveTo = side === 'left' ? 'right' : 'left'
}

/** Advance the match by `dt` seconds. Set `left.target` / `right.target` for human paddles first. */
export function stepPong(s: PongState, dt: number, rand: () => number = Math.random): PongEvent[] {
  const events: PongEvent[] = []
  if (s.winner) return events
  if (s.mode === 'solo') s.left.target = cpuTarget(s, dt, rand)
  movePaddle(s.left, dt, s.mode === 'solo' ? CPU[s.difficulty].speed : HAND_SPEED)
  movePaddle(s.right, dt, HAND_SPEED)
  if (s.serve > 0) {
    s.serve -= dt
    if (s.serve <= 0) { s.serve = 0; serve(s, rand) }
    return events
  }
  const b = s.ball
  // Curl: spin turns the ball's heading without changing its speed, and fades.
  if (b.spin !== 0) {
    const speed = Math.hypot(b.vx, b.vy), dir = Math.sign(b.vx) || 1
    const heading = clamp(Math.atan2(b.vy, Math.abs(b.vx)) + b.spin * dt, -MAX_ANGLE, MAX_ANGLE)
    b.vx = dir * speed * Math.cos(heading)
    b.vy = speed * Math.sin(heading)
    b.spin *= Math.exp(-1.4 * dt)
  }
  const px = b.x, py = b.y
  b.x += b.vx * dt
  b.y += b.vy * dt
  if (b.y < BALL_R || b.y > H - BALL_R) {
    b.y = b.y < BALL_R ? 2 * BALL_R - b.y : 2 * (H - BALL_R) - b.y
    b.vy = -b.vy
    b.spin *= -0.5
    events.push({ type: 'wall', x: b.x, y: b.y < H / 2 ? 0 : H })
  }
  // Swept test against each paddle face, so even the fastest ball can't pass through.
  for (const side of ['left', 'right'] as const) {
    const face = side === 'left' ? LEFT_FACE : RIGHT_FACE
    const edge = side === 'left' ? -BALL_R : BALL_R
    const before = px + edge - face, after = b.x + edge - face
    const approaching = side === 'left' ? b.vx < 0 && before >= 0 && after < 0 : b.vx > 0 && before <= 0 && after > 0
    if (!approaching) continue
    const y = py + (b.y - py) * (before / (before - after))
    if (Math.abs(y - s[side].y) <= PADDLE_H / 2 + BALL_R) strike(s, side, y, events)
  }
  if (b.x < -BALL_R * 3) point(s, 'right', events)
  else if (b.x > W + BALL_R * 3) point(s, 'left', events)
  return events
}
