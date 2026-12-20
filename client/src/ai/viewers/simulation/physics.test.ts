import { describe, expect, it } from 'vitest'
import { orbitFacts, pendulumFacts, projectileFacts, springFacts, system, type SimulationData, type System, type Vec } from './physics'

function run(sys: System, seconds: number, each?: (s: Vec, t: number) => void) {
  let s = sys.start
  let t = 0
  while (t < seconds) {
    const step = sys.step(s)
    s = step.s
    t += step.dt
    each?.(s, t)
    if (step.outcome !== 'running') return { s, t, outcome: step.outcome }
  }
  return { s, t, outcome: 'running' as const }
}

const relative = (a: number, b: number) => Math.abs(a - b) / Math.abs(b)

describe('projectile', () => {
  const params = { speed: 30, angleDeg: 35, gravity: 9.81 }
  const data: SimulationData = { model: 'projectile', params }

  it('lands at the analytic range and flight time', () => {
    const { s, t, outcome } = run(system(data), 100)
    const facts = projectileFacts(params)
    expect(outcome).toBe('landed')
    expect(relative(s[0], facts.range)).toBeLessThan(1e-6)
    expect(relative(t, facts.flightTime)).toBeLessThan(1e-6)
    expect(s[1]).toBe(0)
  })

  it('reaches the analytic apex and conserves energy', () => {
    const sys = system(data)
    const e0 = sys.energy(sys.start)
    let apex = 0
    let drift = 0
    run(sys, 100, (s) => { apex = Math.max(apex, s[1]); drift = Math.max(drift, relative(sys.energy(s), e0)) })
    expect(relative(apex, projectileFacts(params).apex)).toBeLessThan(1e-4)
    expect(drift).toBeLessThan(1e-9)
  })

  it('lands at once when launched flat or at rest', () => {
    expect(run(system({ model: 'projectile', params: { speed: 20, angleDeg: 0, gravity: 9.81 } }), 10).outcome).toBe('landed')
    expect(run(system({ model: 'projectile', params: { speed: 0, angleDeg: 45, gravity: 9.81 } }), 10).t).toBe(0)
  })
})

describe('pendulum', () => {
  const params = { length: 2, angleDeg: 120, gravity: 9.81, damping: 0 }

  it('conserves energy at large angles without damping', () => {
    const sys = system({ model: 'pendulum', params })
    const e0 = sys.energy(sys.start)
    let drift = 0
    run(sys, 10 * sys.cycle, (s) => { drift = Math.max(drift, relative(sys.energy(s), e0)) })
    expect(drift).toBeLessThan(1e-6)
  })

  it('swings with the exact large-angle period, not the small-angle one', () => {
    const sys = system({ model: 'pendulum', params })
    // Time between successive upward zero crossings of theta.
    const crossings: number[] = []
    let previous = sys.start
    run(sys, 5 * sys.cycle, (s, t) => {
      if (previous[0] < 0 && s[0] >= 0) crossings.push(t - (s[0] / (s[0] - previous[0])) * sys.h)
      previous = s
    })
    const measured = crossings[crossings.length - 1] - crossings[crossings.length - 2]
    const facts = pendulumFacts(params)
    expect(relative(measured, facts.period)).toBeLessThan(1e-4)
    expect(facts.period / facts.smallAnglePeriod).toBeGreaterThan(1.3)
  })

  it('loses energy monotonically with damping', () => {
    const sys = system({ model: 'pendulum', params: { ...params, damping: 0.3 } })
    let last = sys.energy(sys.start)
    let rising = false
    run(sys, 5 * sys.cycle, (s) => { const e = sys.energy(s); if (e > last + 1e-12) rising = true; last = e })
    expect(rising).toBe(false)
    expect(last).toBeLessThan(0.05 * sys.energy(sys.start))
  })
})

describe('spring', () => {
  const params = { mass: 2, stiffness: 50, damping: 0, displacement: 0.4 }

  it('conserves energy without damping and oscillates at sqrt(k/m)', () => {
    const sys = system({ model: 'spring', params })
    const e0 = sys.energy(sys.start)
    let drift = 0
    const { s } = run(sys, 3 * sys.cycle, (s) => { drift = Math.max(drift, relative(sys.energy(s), e0)) })
    expect(drift).toBeLessThan(1e-6)
    expect(Math.abs(s[0] - 0.4)).toBeLessThan(1e-3)
    expect(relative(sys.cycle, 2 * Math.PI * Math.sqrt(2 / 50))).toBeLessThan(1e-12)
  })

  it('damping drains energy and classifies the regime', () => {
    const sys = system({ model: 'spring', params: { ...params, damping: 4 } })
    expect(run(sys, 5 * sys.cycle).s[0]).toBeLessThan(0.05)
    expect(sys.energy(run(sys, sys.cycle).s)).toBeLessThan(sys.energy(sys.start))
    expect(springFacts({ ...params, damping: 4 }).regime).toBe('under')
    expect(springFacts({ ...params, damping: 20 }).regime).toBe('critical')
    expect(springFacts({ ...params, damping: 60 }).regime).toBe('over')
  })

  it('stays stable when heavy damping meets a light mass', () => {
    const sys = system({ model: 'spring', params: { mass: 0.01, stiffness: 1, damping: 100, displacement: 1 } })
    const { s } = run(sys, 2000 * sys.h)
    expect(Number.isFinite(s[0]) && Math.abs(s[0]) <= 1).toBe(true)
  })
})

describe('orbit', () => {
  it('holds a circular orbit and its energy', () => {
    const params = { centralMass: 1000, radius: 100, speed: Math.sqrt(10) }
    const sys = system({ model: 'orbit', params })
    const e0 = sys.energy(sys.start)
    let drift = 0
    let rMin = Infinity, rMax = 0
    run(sys, 3 * sys.cycle, (s) => {
      drift = Math.max(drift, relative(sys.energy(s), e0))
      const r = Math.hypot(s[0], s[1]); rMin = Math.min(rMin, r); rMax = Math.max(rMax, r)
    })
    expect(drift).toBeLessThan(1e-7)
    expect(rMax - rMin).toBeLessThan(1e-4 * 100)
    expect(orbitFacts(params).eccentricity).toBeLessThan(1e-9)
  })

  it('keeps an eccentric orbit closed, with Kepler\'s period', () => {
    const params = { centralMass: 1000, radius: 100, speed: 1.25 * Math.sqrt(10) }
    const facts = orbitFacts(params)
    const sys = system({ model: 'orbit', params })
    const e0 = sys.energy(sys.start)
    let drift = 0, rMax = 0
    const { s } = run(sys, (facts.period ?? 0) - sys.h / 2, (s) => { drift = Math.max(drift, relative(sys.energy(s), e0)); rMax = Math.max(rMax, Math.hypot(s[0], s[1])) })
    expect(facts.eccentricity).toBeCloseTo(0.5625, 6)
    expect(drift).toBeLessThan(1e-6)
    expect(relative(rMax, facts.apoapsis)).toBeLessThan(1e-4)
    expect(Math.hypot(s[0] - 100, s[1])).toBeLessThan(1e-3)
  })

  it('reports escape and impact', () => {
    expect(run(system({ model: 'orbit', params: { centralMass: 1000, radius: 100, speed: 6 } }), 1e6).outcome).toBe('escaped')
    expect(run(system({ model: 'orbit', params: { centralMass: 1000, radius: 100, speed: 0 } }), 1e6).outcome).toBe('impact')
  })
})
