import type { Sound } from '../basketball/audio'
import { textDirection, type Game, type Lang, type Pointer, type Text } from '../basketball/frame'
import {
  bubbleX, COMBO_WINDOW, registerPop, ROUND, segmentHitsCircle, spawnBubble, spawnInterval, TIME_BONUS,
  type Bubble, type Combo,
} from './logic'

const TIP = 1.3
const TAU = Math.PI * 2
const FRENZY = 10
// A fingertip that jumps further than this in one frame was re-acquired, not swiped.
const JUMP = 28

interface Ring { x: number; y: number; r: number; life: number; color: string }
interface Drop { x: number; y: number; vx: number; vy: number; life: number; color: string; size: number }
interface Popup { x: number; y: number; text: string; life: number; color: string; size: number }
interface Tip { x: number; y: number; trail: { x: number; y: number; t: number }[]; color: string; hand: boolean }

const TIP_COLOR: Record<string, string> = { left: '#7dd3fc', right: '#f0abfc' }

export class Field implements Game {
  reduced = false
  score = 0
  timeLeft = ROUND
  multiplier = 1
  over = false

  private readonly sound: Sound
  private readonly say: (text: Text) => string
  private w = 150
  private clock = 0
  private nextSpawn = 0
  private nextId = 1
  private bubbles: Bubble[] = []
  private combo: Combo = { count: 0, last: -10 }
  private popped = 0
  private bestCombo = 0
  private golds = 0
  private frenzy = false
  private rings: Ring[] = []
  private drops: Drop[] = []
  private popups: Popup[] = []
  private tips = new Map<string, Tip>()
  private readonly bokeh = Array.from({ length: 26 }, (_, i) => ({
    x: (i * 0.618034) % 1, y: (i * 0.381966 * 3.1) % 1, r: 0.6 + (i % 5) * 0.55, speed: 0.008 + (i % 4) * 0.006,
  }))

  constructor(sound: Sound, lang: Lang) {
    this.sound = sound
    this.say = text => lang === 'ar' ? text[1] : text[0]
  }

  resize(worldW: number) { this.w = worldW }

  start() {
    Object.assign(this, {
      score: 0, timeLeft: ROUND, multiplier: 1, over: false, clock: 0, nextSpawn: 0.2, bubbles: [], combo: { count: 0, last: -10 },
      popped: 0, bestCombo: 0, golds: 0, frenzy: false, rings: [], drops: [], popups: [],
    })
    this.tips.clear()
    // Open on a field that's already full, so the first seconds aren't empty.
    for (let i = 0; i < 8; i++) {
      const b = spawnBubble(Math.random, this.w, 0, this.nextId++)
      b.y = 28 + Math.random() * 70
      b.born = -1
      this.bubbles.push(b)
    }
  }

  summary() {
    return [
      { label: ['Popped', 'فقاعات'] as const, value: String(this.popped) },
      { label: ['Best combo', 'أفضل سلسلة'] as const, value: String(this.bestCombo) },
      { label: ['Golden', 'ذهبية'] as const, value: String(this.golds) },
    ]
  }

  step(dt: number, pointers: readonly Pointer[]) {
    if (this.over) return
    this.clock += dt
    const before = Math.ceil(this.timeLeft)
    this.timeLeft = Math.max(0, this.timeLeft - dt)
    if (Math.ceil(this.timeLeft) !== before && before <= 5 && this.timeLeft > 0) this.sound('tick')
    if (this.timeLeft === 0) { this.over = true; return }
    if (!this.frenzy && this.timeLeft <= FRENZY) {
      this.frenzy = true
      this.popup(this.w / 2, 30, this.say(['Frenzy! Golden rush', 'جنون! موجة ذهبية']), '#fde68a', 5.5)
    }

    this.nextSpawn -= dt
    while (this.nextSpawn <= 0) {
      this.bubbles.push(spawnBubble(Math.random, this.w, this.clock, this.nextId++, this.frenzy))
      this.nextSpawn += spawnInterval(this.clock, this.frenzy)
    }
    for (const b of this.bubbles) b.y -= b.rise * dt
    this.bubbles = this.bubbles.filter(b => b.y > -b.r - 4)

    this.touch(pointers)
    if (this.clock - this.combo.last > COMBO_WINDOW) this.multiplier = 1
    this.animate(dt)
  }

  private touch(pointers: readonly Pointer[]) {
    const seen = new Set<string>()
    for (const p of pointers) {
      seen.add(p.id)
      const tip = this.tips.get(p.id)
      const x = p.tipX, y = p.tipY
      const from = tip && Math.hypot(x - tip.x, y - tip.y) < JUMP ? tip : { x, y }
      for (const b of this.bubbles) {
        if (segmentHitsCircle(from.x, from.y, x, y, bubbleX(b, this.clock), b.y, b.r + TIP)) this.pop(b)
      }
      this.bubbles = this.bubbles.filter(b => b.id > 0)
      // The trail is the last fifth of a second of movement, so it shrinks away when the finger rests.
      const trail = (tip?.trail ?? []).filter(q => this.clock - q.t < 0.2)
      if (!tip || from.x !== x || from.y !== y) trail.push({ x, y, t: this.clock })
      this.tips.set(p.id, { x, y, trail, hand: p.hand, color: TIP_COLOR[p.id] ?? '#ffffff' })
    }
    for (const id of this.tips.keys()) if (!seen.has(id)) this.tips.delete(id)
  }

  private pop(b: Bubble) {
    const x = bubbleX(b, this.clock), y = b.y
    b.id = -b.id
    const { combo, multiplier, points } = registerPop(this.combo, this.clock, b.kind)
    const lifted = multiplier > this.multiplier
    this.combo = combo
    this.multiplier = multiplier
    this.score += points
    this.popped++
    this.bestCombo = Math.max(this.bestCombo, combo.count)
    const color = b.kind === 'gold' ? '#fcd34d' : b.kind === 'time' ? '#6ee7b7' : `hsl(${b.hue},95%,78%)`
    this.rings.push({ x, y, r: b.r, life: 1, color })
    const count = this.reduced ? 4 : b.kind === 'gold' ? 22 : 12
    for (let i = 0; i < count; i++) {
      const a = (i / count) * TAU + Math.random() * 0.4, v = 14 + Math.random() * 22 + b.r * 2
      this.drops.push({ x: x + Math.cos(a) * b.r, y: y + Math.sin(a) * b.r, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.5 + Math.random() * 0.35, color, size: 0.3 + Math.random() * 0.5 })
    }
    this.popup(x, y, `+${points}`, b.kind === 'gold' ? '#fde68a' : '#ffffff', b.kind === 'gold' ? 6 : 4.2)
    if (b.kind === 'time') {
      this.timeLeft += TIME_BONUS
      this.popup(x, y - 6, `+${TIME_BONUS}s`, '#6ee7b7', 4.6)
    }
    if (lifted) this.popup(x, y - 9, this.say([`Combo ×${multiplier}!`, `سلسلة \u2066×${multiplier}\u2069!`]), '#f0abfc', 5)
    if (b.kind === 'gold') { this.golds++; this.sound('gold') }
    this.sound('pop', 0.9 + Math.min(combo.count, 14) * 0.05 + (b.kind === 'tiny' ? 0.35 : 0))
  }

  private popup(x: number, y: number, text: string, color: string, size: number) {
    this.popups.push({ x, y, text, color, size, life: 1 })
  }

  private animate(dt: number) {
    for (const r of this.rings) { r.life -= dt * 3.2; r.r += dt * 14 }
    this.rings = this.rings.filter(r => r.life > 0)
    for (const d of this.drops) {
      d.vy += 40 * dt
      d.vx *= Math.exp(-dt * 3)
      d.vy *= Math.exp(-dt * 1.5)
      d.x += d.vx * dt
      d.y += d.vy * dt
      d.life -= dt
    }
    this.drops = this.drops.filter(d => d.life > 0)
    for (const p of this.popups) { p.life -= dt * 1.1; p.y -= dt * 9 }
    this.popups = this.popups.filter(p => p.life > 0)
  }

  draw(ctx: CanvasRenderingContext2D, time: number) {
    const u = ctx.getTransform().a
    this.drawWater(ctx, time)
    for (const b of this.bubbles) this.drawBubble(ctx, b, u)
    this.drawEffects(ctx, u)
    this.drawTips(ctx, u)
    this.drawCombo(ctx, u)
  }

  private drawWater(ctx: CanvasRenderingContext2D, time: number) {
    const w = this.w
    const sea = ctx.createLinearGradient(0, 0, 0, 100)
    sea.addColorStop(0, '#0b1a3a')
    sea.addColorStop(0.55, '#0b2547')
    sea.addColorStop(1, '#170f3a')
    ctx.fillStyle = sea
    ctx.fillRect(-1, -1, w + 2, 102)
    const t = this.reduced ? 0 : time
    // Light shafts swaying from the surface.
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    for (let i = 0; i < 5; i++) {
      const x = w * (0.12 + i * 0.2) + Math.sin(t * 0.25 + i * 1.7) * 6
      const g = ctx.createLinearGradient(0, 0, 0, 90)
      g.addColorStop(0, `rgba(125,211,252,${0.07 + (i % 2) * 0.03})`)
      g.addColorStop(1, 'rgba(125,211,252,0)')
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.moveTo(x - 3, 0)
      ctx.lineTo(x + 5, 0)
      ctx.lineTo(x + 18 + i * 2, 92)
      ctx.lineTo(x - 2 + i * 2, 92)
      ctx.closePath()
      ctx.fill()
    }
    for (const p of this.bokeh) {
      const y = (((p.y - t * p.speed) % 1) + 1) % 1 * 110 - 5
      const x = p.x * w + Math.sin(t * 0.5 + p.x * 9) * 1.5, r = p.r * 1.8
      const glow = ctx.createRadialGradient(x, y, 0, x, y, r)
      glow.addColorStop(0, 'rgba(186,230,253,.16)')
      glow.addColorStop(1, 'rgba(186,230,253,0)')
      ctx.fillStyle = glow
      ctx.fillRect(x - r, y - r, r * 2, r * 2)
    }
    ctx.restore()
    if (this.frenzy && !this.over) {
      const pulse = this.reduced ? 0.6 : 0.5 + 0.5 * Math.sin(time * 6)
      const edge = ctx.createRadialGradient(w / 2, 50, 30, w / 2, 50, Math.max(w, 100) * 0.75)
      edge.addColorStop(0, 'rgba(253,224,71,0)')
      edge.addColorStop(1, `rgba(253,186,71,${0.1 + pulse * 0.08})`)
      ctx.fillStyle = edge
      ctx.fillRect(0, 0, w, 100)
    }
  }

  private drawBubble(ctx: CanvasRenderingContext2D, b: Bubble, u: number) {
    const x = bubbleX(b, this.clock)
    const grow = Math.min(1, (this.clock - b.born) * 5)
    const r = b.r * (0.4 + 0.6 * grow)
    const squash = this.reduced ? 0 : Math.sin(this.clock * b.freq * 1.7 + b.phase) * 0.045
    const hue = b.hue + (this.reduced ? 0 : Math.sin(this.clock * 0.9 + b.phase) * 28)
    ctx.save()
    ctx.translate(x, b.y)
    ctx.scale(1 + squash, 1 - squash)
    if (b.kind === 'gold') {
      const halo = ctx.createRadialGradient(0, 0, r * 0.8, 0, 0, r * 1.9)
      halo.addColorStop(0, 'rgba(253,200,70,.35)')
      halo.addColorStop(1, 'rgba(253,200,70,0)')
      ctx.fillStyle = halo
      ctx.beginPath()
      ctx.arc(0, 0, r * 1.9, 0, TAU)
      ctx.fill()
    }
    const body = ctx.createRadialGradient(0, 0, 0, 0, 0, r)
    if (b.kind === 'gold') {
      body.addColorStop(0, 'rgba(255,236,170,.12)')
      body.addColorStop(0.72, 'rgba(253,210,90,.32)')
      body.addColorStop(1, 'rgba(255,196,60,.9)')
    } else if (b.kind === 'time') {
      body.addColorStop(0, 'rgba(110,231,183,.06)')
      body.addColorStop(0.75, 'rgba(110,231,183,.22)')
      body.addColorStop(1, 'rgba(167,243,208,.85)')
    } else {
      body.addColorStop(0, `hsla(${hue},80%,70%,.03)`)
      body.addColorStop(0.7, `hsla(${hue},90%,72%,${b.kind === 'tiny' ? 0.22 : 0.1})`)
      body.addColorStop(0.93, `hsla(${hue + 45},95%,76%,.42)`)
      body.addColorStop(1, `hsla(${hue + 90},100%,86%,.8)`)
    }
    ctx.fillStyle = body
    ctx.beginPath()
    ctx.arc(0, 0, r, 0, TAU)
    ctx.fill()
    // Iridescent rim.
    const rim = ctx.createLinearGradient(-r, -r, r, r)
    rim.addColorStop(0, `hsla(${hue},100%,80%,.9)`)
    rim.addColorStop(0.5, `hsla(${hue + 70},100%,75%,.5)`)
    rim.addColorStop(1, `hsla(${hue + 140},100%,80%,.9)`)
    ctx.strokeStyle = b.kind === 'gold' ? '#fde68a' : rim
    ctx.lineWidth = Math.max(0.18, r * 0.05)
    if (b.kind === 'gold') { ctx.shadowColor = '#fbbf24'; ctx.shadowBlur = u * 1.5 }
    ctx.stroke()
    ctx.shadowBlur = 0
    // Specular highlights.
    ctx.fillStyle = 'rgba(255,255,255,.75)'
    ctx.beginPath()
    ctx.ellipse(-r * 0.4, -r * 0.42, r * 0.3, r * 0.16, -0.7, 0, TAU)
    ctx.fill()
    ctx.fillStyle = 'rgba(255,255,255,.3)'
    ctx.beginPath()
    ctx.arc(r * 0.42, r * 0.38, r * 0.09, 0, TAU)
    ctx.fill()
    if (b.kind === 'gold') {
      // A turning sparkle.
      const spin = this.reduced ? 0 : this.clock * 2
      ctx.rotate(spin)
      ctx.fillStyle = '#fffbeb'
      ctx.beginPath()
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU, d = i % 2 ? r * 0.14 : r * 0.42
        ctx.lineTo(Math.cos(a) * d, Math.sin(a) * d)
      }
      ctx.closePath()
      ctx.fill()
    }
    if (b.kind === 'time') {
      ctx.strokeStyle = 'rgba(236,253,245,.95)'
      ctx.lineWidth = r * 0.08
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.arc(0, 0, r * 0.42, 0, TAU)
      ctx.moveTo(0, 0); ctx.lineTo(0, -r * 0.28)
      ctx.moveTo(0, 0); ctx.lineTo(r * 0.2, r * 0.08)
      ctx.stroke()
    }
    ctx.restore()
  }

  private drawEffects(ctx: CanvasRenderingContext2D, u: number) {
    ctx.save()
    for (const r of this.rings) {
      ctx.globalAlpha = Math.max(0, r.life)
      ctx.strokeStyle = r.color
      ctx.lineWidth = 0.45 * r.life + 0.1
      ctx.beginPath()
      ctx.arc(r.x, r.y, r.r, 0, TAU)
      ctx.stroke()
    }
    ctx.globalCompositeOperation = 'lighter'
    for (const d of this.drops) {
      ctx.globalAlpha = Math.min(1, d.life * 2)
      ctx.fillStyle = d.color
      ctx.beginPath()
      ctx.arc(d.x, d.y, d.size, 0, TAU)
      ctx.fill()
    }
    ctx.restore()
    ctx.save()
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (const p of this.popups) {
      const grow = Math.min(1, (1 - p.life) * 9)
      ctx.globalAlpha = Math.min(1, p.life * 2.2)
      ctx.font = `800 ${p.size * (0.75 + 0.25 * grow)}px Inter, system-ui, sans-serif`
      ctx.shadowColor = p.color
      ctx.shadowBlur = u * 1.6
      ctx.fillStyle = p.color
      ctx.direction = textDirection(p.text)
      const half = ctx.measureText(p.text).width / 2 + 1
      ctx.fillText(p.text, Math.min(this.w - half, Math.max(half, p.x)), p.y)
    }
    ctx.restore()
  }

  private drawTips(ctx: CanvasRenderingContext2D, u: number) {
    ctx.save()
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    for (const tip of this.tips.values()) {
      const { trail, color } = tip
      const first = trail[0]
      if (first && trail.length > 1) {
        const fade = ctx.createLinearGradient(first.x, first.y, tip.x, tip.y)
        fade.addColorStop(0, `${color}00`)
        fade.addColorStop(1, `${color}aa`)
        ctx.strokeStyle = fade
        ctx.lineWidth = 1.1
        ctx.beginPath()
        ctx.moveTo(first.x, first.y)
        for (const p of trail) ctx.lineTo(p.x, p.y)
        ctx.stroke()
      }
      ctx.shadowColor = color
      ctx.shadowBlur = u * 2
      ctx.fillStyle = color
      ctx.beginPath()
      ctx.arc(tip.x, tip.y, tip.hand ? 0.9 : 0.6, 0, TAU)
      ctx.fill()
      ctx.shadowBlur = 0
      ctx.strokeStyle = color
      ctx.globalAlpha = 0.5
      ctx.lineWidth = 0.18
      ctx.beginPath()
      ctx.arc(tip.x, tip.y, TIP + 0.6, 0, TAU)
      ctx.stroke()
      ctx.globalAlpha = 1
    }
    ctx.restore()
  }

  private drawCombo(ctx: CanvasRenderingContext2D, u: number) {
    const left = COMBO_WINDOW - (this.clock - this.combo.last)
    if (this.combo.count < 2 || left <= 0 || this.over) return
    const x = this.w / 2, y = 18
    ctx.save()
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = '800 4.4px Inter, system-ui, sans-serif'
    ctx.shadowColor = '#f0abfc'
    ctx.shadowBlur = u * 1.5
    ctx.fillStyle = '#fdf4ff'
    const label = this.say([`${this.combo.count} combo`, `سلسلة ${this.combo.count}`])
    ctx.direction = textDirection(label)
    ctx.fillText(label, x, y)
    ctx.shadowBlur = 0
    ctx.fillStyle = 'rgba(255,255,255,.16)'
    ctx.fillRect(x - 10, y + 3.4, 20, 0.7)
    const bar = ctx.createLinearGradient(x - 10, 0, x + 10, 0)
    bar.addColorStop(0, '#7dd3fc')
    bar.addColorStop(1, '#f0abfc')
    ctx.fillStyle = bar
    ctx.fillRect(x - 10, y + 3.4, 20 * (left / COMBO_WINDOW), 0.7)
    ctx.restore()
  }
}
