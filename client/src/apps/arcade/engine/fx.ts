interface Spark { x: number; y: number; vx: number; vy: number; life: number; max: number; size: number; color: string }
interface Ring { x: number; y: number; life: number; max: number; size: number; color: string }

const MAX_SPARKS = 400

/** Sparks, expanding impact rings and screen shake, all in world units. `reduced` tones it down. */
export class Fx {
  reduced = false
  private sparks: Spark[] = []
  private rings: Ring[] = []
  private shakeAmount = 0
  private shakeTime = 0

  spark(x: number, y: number, color: string, count: number, speed: number, life = 0.55) {
    const n = Math.round(this.reduced ? count / 4 : count)
    for (let i = 0; i < n && this.sparks.length < MAX_SPARKS; i++) {
      const a = Math.random() * Math.PI * 2, v = speed * (0.25 + Math.random() * 0.75)
      const max = life * (0.5 + Math.random() * 0.5)
      this.sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: max, max, size: 2 + Math.random() * 3, color })
    }
  }

  ring(x: number, y: number, color: string, size: number, life = 0.45) {
    this.rings.push({ x, y, life, max: life, size, color })
  }

  shake(amount: number) {
    if (!this.reduced) this.shakeAmount = Math.max(this.shakeAmount, amount)
  }

  update(dt: number) {
    const drag = Math.exp(-3.2 * dt)
    for (const s of this.sparks) { s.x += s.vx * dt; s.y += s.vy * dt; s.vx *= drag; s.vy *= drag; s.life -= dt }
    for (const r of this.rings) r.life -= dt
    this.sparks = this.sparks.filter(s => s.life > 0)
    this.rings = this.rings.filter(r => r.life > 0)
    this.shakeAmount *= Math.exp(-9 * dt)
    this.shakeTime += dt
  }

  /** Offset to translate the world by this frame. */
  offset(): { x: number; y: number } {
    const a = this.shakeAmount
    if (a < 0.3) return { x: 0, y: 0 }
    return { x: Math.sin(this.shakeTime * 91) * a, y: Math.cos(this.shakeTime * 73) * a }
  }

  draw(ctx: CanvasRenderingContext2D) {
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    for (const r of this.rings) {
      const k = r.life / r.max
      ctx.globalAlpha = k * 0.9
      ctx.strokeStyle = r.color
      ctx.lineWidth = 2 + 4 * k
      ctx.beginPath()
      ctx.arc(r.x, r.y, r.size * (1.6 - k), 0, Math.PI * 2)
      ctx.stroke()
    }
    for (const s of this.sparks) {
      const k = s.life / s.max, r = s.size * (0.4 + 0.6 * k)
      ctx.fillStyle = s.color
      // A faint wide halo under a bright core reads as glow without costly canvas blur.
      ctx.globalAlpha = k * 0.22
      ctx.beginPath()
      ctx.arc(s.x, s.y, r * 3, 0, Math.PI * 2)
      ctx.fill()
      ctx.globalAlpha = k
      ctx.beginPath()
      ctx.arc(s.x, s.y, r, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()
  }

  clear() { this.sparks = []; this.rings = []; this.shakeAmount = 0 }
}

/** A fading streak behind something fast. */
export class Trail {
  private points: { x: number; y: number }[] = []
  constructor(private length = 14) {}
  push(x: number, y: number) {
    this.points.push({ x, y })
    if (this.points.length > this.length) this.points.shift()
  }
  clear() { this.points = [] }
  /** A tapered streak: thin and faint at the tail, as wide as the object at the head. */
  draw(ctx: CanvasRenderingContext2D, radius: number, color: string) {
    const pts = this.points
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    ctx.strokeStyle = color
    ctx.lineCap = 'round'
    for (let i = 1; i < pts.length; i++) {
      const k = i / pts.length
      ctx.globalAlpha = k * 0.45
      ctx.lineWidth = radius * 2 * k
      ctx.beginPath()
      ctx.moveTo(pts[i - 1].x, pts[i - 1].y)
      ctx.lineTo(pts[i].x, pts[i].y)
      ctx.stroke()
    }
    ctx.restore()
  }
}

/** Canvas shadows ignore the transform: convert a blur in world units to canvas pixels. */
export function blurOf(ctx: CanvasRenderingContext2D, world: number) {
  const m = ctx.getTransform()
  return world * Math.hypot(m.a, m.b)
}

/** A disc with a soft neon halo. */
export function glowDisc(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, core: string, glow: string, blur = r * 1.6) {
  ctx.save()
  ctx.shadowColor = glow
  ctx.shadowBlur = blurOf(ctx, blur)
  ctx.fillStyle = core
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

/** Whether motion effects should be calm: the OS setting or Beyond's own "Reduce motion". */
export function prefersCalm(el: Element | null): boolean {
  return matchMedia('(prefers-reduced-motion: reduce)').matches || !!el?.closest('[data-reduced="true"]')
}
