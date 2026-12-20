import type { Artifact } from '@beyond/shared'

/**
 * Pure physics for the four built-in simulations. SI units throughout: metres, seconds,
 * radians, kilograms. Every system is integrated with classic fourth-order Runge–Kutta
 * at a fixed step; the view decides how many steps to run per frame.
 */

export type SimulationData = Extract<Artifact, { kind: 'simulation' }>['data']
export type Model = SimulationData['model']
export type ParamsOf<M extends Model> = Extract<SimulationData, { model: M }>['params']

export type Vec = number[]
export type Derivative = (s: Vec) => Vec
export type Outcome = 'running' | 'landed' | 'impact' | 'escaped'

export function rk4(f: Derivative, s: Vec, h: number): Vec {
  const k1 = f(s)
  const k2 = f(s.map((v, i) => v + (h / 2) * k1[i]))
  const k3 = f(s.map((v, i) => v + (h / 2) * k2[i]))
  const k4 = f(s.map((v, i) => v + h * k3[i]))
  return s.map((v, i) => v + (h / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]))
}

export interface Step { s: Vec; dt: number; outcome: Outcome }

export interface System {
  start: Vec
  /** Fixed integration step, seconds. */
  h: number
  /** Seconds for one characteristic cycle: a flight, a period or a decay. */
  cycle: number
  /** Energy per kilogram (J/kg), except the spring, which has a mass (J). */
  energy: (s: Vec) => number
  step: (s: Vec) => Step
}

const DEG = Math.PI / 180

/** Arithmetic–geometric mean, for the exact large-angle pendulum period. */
export function agm(a: number, b: number) {
  for (let i = 0; i < 40 && Math.abs(a - b) > 1e-15 * a; i++) [a, b] = [(a + b) / 2, Math.sqrt(a * b)]
  return a
}

// ---------- Projectile: s = [x, y, vx, vy] ----------

export function projectileFacts({ speed, angleDeg, gravity }: ParamsOf<'projectile'>) {
  const a = angleDeg * DEG
  const vy = speed * Math.sin(a)
  return {
    range: (speed * speed * Math.sin(2 * a)) / gravity,
    apex: (vy * vy) / (2 * gravity),
    flightTime: (2 * vy) / gravity,
  }
}

function projectile(p: ParamsOf<'projectile'>): System {
  const a = p.angleDeg * DEG
  const g = p.gravity
  const f: Derivative = (s) => [s[2], s[3], 0, -g]
  const { flightTime } = projectileFacts(p)
  const cycle = flightTime > 0 ? flightTime : 1
  const h = cycle / 600
  return {
    start: [0, 0, p.speed * Math.cos(a), p.speed * Math.sin(a)],
    h,
    cycle,
    energy: (s) => 0.5 * (s[2] * s[2] + s[3] * s[3]) + g * s[1],
    step(s) {
      if (s[3] <= 0 && s[1] <= 0) return { s, dt: 0, outcome: 'landed' }
      const n = rk4(f, s, h)
      if (n[1] >= 0) return { s: n, dt: h, outcome: 'running' }
      // Crossed the ground inside this step: stop exactly on it.
      const k = s[1] / (s[1] - n[1])
      return { s: s.map((v, i) => v + (n[i] - v) * k).with(1, 0), dt: h * k, outcome: 'landed' }
    },
  }
}

// ---------- Pendulum: s = [theta, omega], point mass on a rigid massless rod ----------

export function pendulumFacts({ length, angleDeg, gravity }: ParamsOf<'pendulum'>) {
  const small = 2 * Math.PI * Math.sqrt(length / gravity)
  return { smallAnglePeriod: small, period: small / agm(1, Math.cos((angleDeg * DEG) / 2)) }
}

function pendulum(p: ParamsOf<'pendulum'>): System {
  const { length: L, gravity: g, damping: b } = p
  const f: Derivative = (s) => [s[1], -(g / L) * Math.sin(s[0]) - b * s[1]]
  const { period } = pendulumFacts(p)
  const h = period / 800
  return {
    start: [p.angleDeg * DEG, 0],
    h,
    cycle: period,
    energy: (s) => 0.5 * L * L * s[1] * s[1] + g * L * (1 - Math.cos(s[0])),
    step: (s) => ({ s: rk4(f, s, h), dt: h, outcome: 'running' }),
  }
}

// ---------- Spring: s = [x, v], mass–spring–damper ----------

export function springFacts({ mass: m, stiffness: k, damping: c }: ParamsOf<'spring'>) {
  const omega0 = Math.sqrt(k / m)
  const zeta = c / (2 * Math.sqrt(k * m))
  const regime: 'undamped' | 'under' | 'critical' | 'over' =
    zeta === 0 ? 'undamped' : Math.abs(zeta - 1) < 1e-3 ? 'critical' : zeta < 1 ? 'under' : 'over'
  const period = 2 * Math.PI / (omega0 * Math.sqrt(Math.max(1 - zeta * zeta, 0)))
  // Over-damped motion is a slow creep: its time scale is the slower decay mode.
  const slow = zeta > 1 ? 1 / (omega0 * (zeta - Math.sqrt(zeta * zeta - 1))) : 0
  return { omega0, zeta, regime, period: Number.isFinite(period) ? period : null, settle: slow }
}

function spring(p: ParamsOf<'spring'>): System {
  const { mass: m, stiffness: k, damping: c } = p
  const f: Derivative = (s) => [s[1], -(k * s[0] + c * s[1]) / m]
  const facts = springFacts(p)
  const cycle = facts.period ?? Math.max(facts.settle, 2 * Math.PI / facts.omega0)
  // RK4 is only stable while h·c/m stays small; heavy damping on a light mass is stiff.
  const h = Math.min(cycle / 400, 1 / facts.omega0 / 20, c > 0 ? (0.5 * m) / c : Infinity)
  return {
    start: [p.displacement, 0],
    h,
    cycle,
    energy: (s) => 0.5 * k * s[0] * s[0] + 0.5 * m * s[1] * s[1],
    step: (s) => ({ s: rk4(f, s, h), dt: h, outcome: 'running' }),
  }
}

// ---------- Orbit: s = [x, y, vx, vy] around a fixed point mass, mu = G·M with G = 1 ----------

/** The central body is drawn and treated as solid at this fraction of the starting radius. */
export const BODY_RADIUS = 0.06
/** An unbound satellite only moves outward from its start, so past this many start radii it has gone. */
export const ESCAPE_RADIUS = 3

export function orbitFacts({ centralMass: mu, radius: r, speed: v }: ParamsOf<'orbit'>) {
  const energy = 0.5 * v * v - mu / r
  const momentum = r * v
  const e = Math.sqrt(Math.max(0, 1 + (2 * energy * momentum * momentum) / (mu * mu)))
  const bound = energy < 0
  const a = bound ? -mu / (2 * energy) : Infinity
  return {
    circular: Math.sqrt(mu / r),
    escape: Math.sqrt((2 * mu) / r),
    energy,
    eccentricity: e,
    semiMajor: a,
    bound,
    period: bound ? 2 * Math.PI * Math.sqrt((a * a * a) / mu) : null,
    periapsis: (momentum * momentum) / mu / (1 + e),
    apoapsis: bound ? a * (1 + e) : Infinity,
  }
}

function orbit(p: ParamsOf<'orbit'>): System {
  const { centralMass: mu, radius: r0, speed: v0 } = p
  const f: Derivative = (s) => {
    const r2 = s[0] * s[0] + s[1] * s[1]
    const k = -mu / (r2 * Math.sqrt(r2))
    return [s[2], s[3], k * s[0], k * s[1]]
  }
  const facts = orbitFacts(p)
  const fall = Math.sqrt((r0 * r0 * r0) / mu)
  const cycle = facts.period ?? Math.max(r0 / Math.max(v0, 1e-9), fall) * 4
  const h = cycle / 2000
  return {
    start: [r0, 0, 0, v0],
    h,
    cycle,
    energy: (s) => 0.5 * (s[2] * s[2] + s[3] * s[3]) - mu / Math.hypot(s[0], s[1]),
    step(s) {
      // Same fixed step, split into equal substeps where the satellite moves fast and close in.
      const n = Math.min(256, Math.max(1, Math.ceil((h * Math.hypot(s[2], s[3])) / (0.004 * Math.hypot(s[0], s[1])))))
      let next = s
      for (let i = 0; i < n; i++) next = rk4(f, next, h / n)
      const r = Math.hypot(next[0], next[1])
      const outcome = r < BODY_RADIUS * r0 ? 'impact' : !facts.bound && r > ESCAPE_RADIUS * r0 ? 'escaped' : 'running'
      return { s: next, dt: h, outcome }
    },
  }
}

export function system(data: SimulationData): System {
  switch (data.model) {
    case 'projectile': return projectile(data.params)
    case 'pendulum': return pendulum(data.params)
    case 'spring': return spring(data.params)
    case 'orbit': return orbit(data.params)
  }
}
