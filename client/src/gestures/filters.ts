// One Euro filter (Casiez, Roussel and Vogel, CHI 2012). It removes jitter when the hand rests
// and follows quick movements with little lag, by raising its cutoff with speed.
export class OneEuro {
  private value: number | null = null
  private speed = 0
  private time = 0

  constructor(public minCutoff = 1.6, public beta = 0.012, public speedCutoff = 1) {}

  reset() {
    this.value = null
    this.speed = 0
  }

  /** `time` is in milliseconds. */
  filter(next: number, time: number): number {
    if (this.value === null) {
      this.value = next
      this.time = time
      return next
    }
    const dt = Math.max(0.001, (time - this.time) / 1000)
    this.time = time
    const alpha = (cutoff: number) => 1 / (1 + 1 / (2 * Math.PI * cutoff * dt))
    this.speed += alpha(this.speedCutoff) * ((next - this.value) / dt - this.speed)
    this.value += alpha(this.minCutoff + this.beta * Math.abs(this.speed)) * (next - this.value)
    return this.value
  }
}

/** Smoothing 0..1 (more is steadier) to filter settings tuned for screen pixels. */
export function euroFor(smoothing: number) {
  const s = Math.min(1, Math.max(0, smoothing))
  return { minCutoff: 3.2 - 2.6 * s, beta: 0.024 - 0.018 * s }
}

/**
 * Draws a pointer at display rate between camera samples. Detection lands ~30 times a second and
 * each sample is already tens of milliseconds old, so the pointer is pushed ahead along its recent
 * velocity (capped), then eased lightly so a new sample never makes it jump.
 */
export class Glide {
  private p: { x: number; y: number } | null = null
  private v = { x: 0, y: 0 }
  private t = 0
  private shown: { x: number; y: number } | null = null
  private drawn = 0

  reset() { this.p = this.shown = null; this.v = { x: 0, y: 0 } }

  /** A new (smoothed) sample at `time` ms. */
  sample(x: number, y: number, time: number) {
    if (this.p && time > this.t) {
      const dt = time - this.t
      // Velocity in px/ms, lightly averaged; stale gaps (a dropped hand) don't count.
      const k = dt > 120 ? 1 : 0.6
      this.v.x += ((x - this.p.x) / dt - this.v.x) * k
      this.v.y += ((y - this.p.y) / dt - this.v.y) * k
    }
    this.p = { x, y }
    this.t = time
  }

  /** Where to draw at `now` (same clock as the samples). */
  at(now: number): { x: number; y: number } | null {
    if (!this.p) return null
    const ahead = Math.min(Math.max(0, now - this.t), 60) * 0.75
    let dx = this.v.x * ahead, dy = this.v.y * ahead
    const reach = Math.hypot(dx, dy)
    if (reach > 80) { dx *= 80 / reach; dy *= 80 / reach }
    const target = { x: this.p.x + dx, y: this.p.y + dy }
    const step = Math.max(0, now - this.drawn)
    this.drawn = now
    if (!this.shown || step > 100) this.shown = target
    else {
      const ease = 1 - Math.exp(-step / 14)
      this.shown = { x: this.shown.x + (target.x - this.shown.x) * ease, y: this.shown.y + (target.y - this.shown.y) * ease }
    }
    return this.shown
  }
}
