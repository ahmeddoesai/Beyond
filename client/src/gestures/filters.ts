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
