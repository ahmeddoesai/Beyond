import { describe, expect, it } from 'vitest'
import { STEP } from '../engine/loop'
import { createHockey, GOAL, MALLET_R, moveMallet, PLAYER_SPEED, PUCK_R, stepHockey, TARGET, TL, TW, type HockeyEvent, type HockeyState } from './logic'

function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function live(): HockeyState {
  const s = createHockey('normal')
  s.serve = 0
  // Park the computer far from the action unless a test needs it.
  s.cpu.x = s.cpu.tx = 60; s.cpu.y = s.cpu.ty = 60
  s.ai.timer = 99
  return s
}

const run = (s: HockeyState, seconds: number, rand = seeded(2)) => {
  const events: HockeyEvent[] = []
  for (let t = 0; t < seconds; t += STEP) events.push(...stepHockey(s, STEP, rand))
  return events
}

describe('air hockey', () => {
  it('keeps your mallet in your half and limits its speed', () => {
    const s = live()
    s.you.tx = TW / 2; s.you.ty = 0
    moveMallet(s.you, 'you', STEP, PLAYER_SPEED)
    expect(Math.hypot(s.you.vx, s.you.vy)).toBeCloseTo(PLAYER_SPEED)
    for (let i = 0; i < 200; i++) moveMallet(s.you, 'you', STEP, PLAYER_SPEED)
    expect(s.you.y).toBe(TL / 2)
    s.you.tx = -500
    for (let i = 0; i < 200; i++) moveMallet(s.you, 'you', STEP, PLAYER_SPEED)
    expect(s.you.x).toBe(MALLET_R)
  })

  it('hits the puck with mass: a heavy mallet sends it off faster than it moved', () => {
    const s = live()
    s.puck.x = TW / 2; s.puck.y = TL * 0.6
    s.you.x = TW / 2; s.you.y = TL * 0.6 + PUCK_R + MALLET_R + 5
    s.you.tx = TW / 2; s.you.ty = TL * 0.5
    const events = run(s, 0.05)
    expect(events.some(e => e.type === 'hit' && e.who === 'you')).toBe(true)
    expect(s.puck.vy).toBeLessThan(-1.4 * 1200)
    expect(Math.abs(s.puck.vx)).toBeLessThan(1)
  })

  it('bounces off the side rails, losing a little speed', () => {
    const s = live()
    s.puck.x = PUCK_R + 3; s.puck.y = TL * 0.6; s.puck.vx = -800; s.puck.vy = 0
    const events = run(s, 0.03)
    expect(events.some(e => e.type === 'wall')).toBe(true)
    expect(s.puck.vx).toBeGreaterThan(600)
    expect(s.puck.vx).toBeLessThan(800)
  })

  it('bounces off the end rail beside the goal but scores through the mouth', () => {
    const wide = live()
    wide.puck.x = 60; wide.puck.y = TL - PUCK_R - 3; wide.puck.vy = 900
    run(wide, 0.05)
    expect(wide.puck.vy).toBeLessThan(0)

    const s = live()
    s.puck.x = TW / 2; s.puck.y = 40; s.puck.vy = -900
    const events = run(s, 0.2)
    expect(events).toContainEqual({ type: 'goal', who: 'you', x: TW / 2 })
    expect(s.score.you).toBe(1)
    expect(s.serveTo).toBe('cpu')
    expect(s.puck.y).toBeLessThan(TL / 2)
  })

  it('deflects off a goal post', () => {
    const s = live()
    s.puck.x = TW / 2 + GOAL / 2 + 4; s.puck.y = TL - PUCK_R - 30; s.puck.vy = 600
    run(s, 0.15)
    expect(s.puck.vy).toBeLessThan(0)
    expect(s.score.cpu).toBe(0)
  })

  it(`ends the match at ${TARGET}`, () => {
    const s = live()
    s.score.cpu = TARGET - 1
    s.puck.x = TW / 2; s.puck.y = TL - 10; s.puck.vy = 900
    expect(run(s, 0.1)).toContainEqual({ type: 'win', who: 'cpu' })
    expect(s.winner).toBe('cpu')
  })

  it('has a computer that attacks and scores against an idle player', () => {
    for (const difficulty of ['easy', 'hard'] as const) {
      const s = createHockey(difficulty)
      s.you.tx = 40; s.you.ty = TL - 60
      s.serveTo = 'cpu'
      s.puck.y = TL * 0.3
      run(s, 60, seeded(5))
      expect(s.score.cpu).toBeGreaterThan(0)
      expect(s.score.you).toBe(0)
    }
  })

  it('has a computer that saves straight shots on hard more than on easy', () => {
    const saves = (difficulty: 'easy' | 'hard') => {
      const rand = seeded(9), aim = seeded(4)
      let saved = 0
      for (let i = 0; i < 40; i++) {
        const s = createHockey(difficulty)
        s.serve = 0
        s.puck.x = 120 + aim() * (TW - 240); s.puck.y = TL * 0.55
        const tx = TW / 2 + (aim() - 0.5) * GOAL * 0.8
        const speed = 1300
        const dx = tx - s.puck.x, dy = -s.puck.y, len = Math.hypot(dx, dy)
        s.puck.vx = dx / len * speed; s.puck.vy = dy / len * speed
        s.you.tx = 40; s.you.ty = TL - 60
        for (let t = 0; t < 1.5 && s.score.you === 0; t += STEP) stepHockey(s, STEP, rand)
        if (s.score.you === 0) saved++
      }
      return saved
    }
    const easy = saves('easy'), hard = saves('hard')
    expect(hard).toBeGreaterThan(easy)
    expect(hard).toBeGreaterThan(20)
    expect(easy).toBeLessThan(40)
  })
})
