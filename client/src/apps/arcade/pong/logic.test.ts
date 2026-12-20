import { describe, expect, it } from 'vitest'
import { STEP } from '../engine/loop'
import { BALL_R, createPong, H, LEFT_FACE, predictY, RIGHT_FACE, stepPong, TARGET, W, type PongEvent, type PongState } from './logic'

function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function inPlay(mode: 'solo' | 'duo' = 'duo'): PongState {
  const s = createPong(mode, 'normal')
  s.serve = 0
  return s
}

const run = (s: PongState, seconds: number, rand = seeded(1)) => {
  const events: PongEvent[] = []
  for (let t = 0; t < seconds; t += STEP) events.push(...stepPong(s, STEP, rand))
  return events
}

describe('pong', () => {
  it('serves after the countdown', () => {
    const s = createPong('duo', 'normal')
    run(s, 0.5)
    expect(s.ball.vx).toBe(0)
    run(s, 1.2)
    expect(s.ball.vx).toBeGreaterThan(0)
  })

  it('predicts where the ball meets a paddle across wall bounces', () => {
    expect(predictY({ x: 500, y: 300, vx: -500, vy: 0 }, 63)).toBe(300)
    const y = predictY({ x: 500, y: 100, vx: -500, vy: -300 }, 63)
    // 0.874 s of travel climbs 262 units: 89 to the top wall (at BALL_R), then 173 back down.
    expect(y).toBeCloseTo(BALL_R + 173.2, 0)
  })

  it('returns the ball faster, steeper off the edge, curling with the paddle', () => {
    const s = inPlay()
    s.ball = { x: RIGHT_FACE - BALL_R - 2, y: H / 2, vx: 600, vy: 0, spin: 0 }
    const events = stepPong(s, STEP)
    expect(events.some(e => e.type === 'hit' && e.side === 'right')).toBe(true)
    expect(s.ball.vx).toBeLessThan(0)
    expect(Math.hypot(s.ball.vx, s.ball.vy)).toBeCloseTo(600 * 1.045)
    expect(Math.abs(s.ball.vy)).toBeLessThan(1)

    const edge = inPlay()
    edge.ball = { x: LEFT_FACE + BALL_R + 2, y: H / 2 + 55, vx: -600, vy: 0, spin: 0 }
    edge.left.target = edge.left.y = H / 2
    stepPong(edge, STEP)
    expect(edge.ball.vx).toBeGreaterThan(0)
    expect(edge.ball.vy).toBeGreaterThan(300)

    const curl = inPlay()
    curl.ball = { x: LEFT_FACE + BALL_R + 2, y: H / 2, vx: -600, vy: 0, spin: 0 }
    curl.left.y = H / 2; curl.left.target = H
    stepPong(curl, STEP)
    expect(curl.ball.spin).toBeGreaterThan(0)
  })

  it('never lets a fast ball tunnel through a paddle', () => {
    const s = inPlay()
    s.ball = { x: RIGHT_FACE - 30, y: H / 2, vx: 1500, vy: 0, spin: 0 }
    stepPong(s, 1 / 20)
    expect(s.ball.vx).toBeLessThan(0)
    expect(s.ball.x).toBeLessThanOrEqual(RIGHT_FACE)
  })

  it('bounces off the top and bottom walls', () => {
    const s = inPlay()
    s.ball = { x: W / 2, y: BALL_R + 2, vx: 300, vy: -600, spin: 0 }
    expect(stepPong(s, STEP).some(e => e.type === 'wall')).toBe(true)
    expect(s.ball.vy).toBeGreaterThan(0)
    expect(s.ball.y).toBeGreaterThanOrEqual(BALL_R)
  })

  it('scores a miss for the other side and serves to the player who lost the point', () => {
    const s = inPlay()
    s.right.target = s.right.y = 100
    s.ball = { x: W - 40, y: H - 60, vx: 900, vy: 0, spin: 0 }
    const events = run(s, 0.2)
    expect(events).toContainEqual({ type: 'point', side: 'left' })
    expect(s.score).toEqual({ left: 1, right: 0 })
    expect(s.serveTo).toBe('right')
    expect(s.serve).toBeGreaterThan(0)
  })

  it(`ends the match at ${TARGET}`, () => {
    const s = inPlay()
    s.score.left = TARGET - 1
    s.ball = { x: W + 30, y: H / 2, vx: 900, vy: 0, spin: 0 }
    expect(stepPong(s, STEP)).toContainEqual({ type: 'win', side: 'left' })
    expect(s.winner).toBe('left')
    expect(stepPong(s, STEP)).toEqual([])
  })

  it('has a computer that returns balls but can be beaten, sooner on easy', () => {
    const returnsPerMiss = (difficulty: 'easy' | 'hard') => {
      const rand = seeded(difficulty === 'easy' ? 7 : 8), aim = seeded(3)
      const s = createPong('solo', difficulty)
      for (let t = 0; t < 600 && !s.winner; t += STEP) {
        // A good player: tracks the ball and hits with a little angle.
        if (s.ball.vx > 0) s.right.target = s.ball.y + (aim() - 0.5) * 80
        stepPong(s, STEP, rand)
      }
      expect(s.score.right).toBeGreaterThan(0)
      return s.hits.left / Math.max(1, s.score.right)
    }
    const easy = returnsPerMiss('easy'), hard = returnsPerMiss('hard')
    expect(hard).toBeGreaterThan(easy * 1.5)
    expect(easy).toBeGreaterThan(1)
  })
})
