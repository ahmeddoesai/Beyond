import type { Sound } from './audio'
import { textDirection, type Game, type Lang, type Pointer, type Text } from './frame'
import {
  advance, assistThrow, BOARD_BOTTOM, BOARD_TOP, boardX, estimateThrow, FLOOR, GRAVITY, RIM_HALF, streakMultiplier, type Sample,
} from './physics'

const ROUND = 60
const R = 3.3
const NET = 9.5
const MAX_THROW = 250
const GAIN = 1.12
const GRAB = R * 2.7
const TAU = Math.PI * 2

interface Spark { x: number; y: number; vx: number; vy: number; life: number; max: number; hue: number; size: number }
interface Popup { x: number; y: number; text: string; life: number; color: string; size: number }
type Mode = 'spawn' | 'rack' | 'held' | 'flight'

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

export class Court implements Game {
  reduced = false
  score = 0
  timeLeft = ROUND
  multiplier = 1
  over = false

  private readonly sound: Sound
  private readonly say: (text: Text) => string
  private w = 150
  private clock = 0
  private mode: Mode = 'rack'
  private readonly ball = { x: 0, y: 0, vx: 0, vy: 0, r: R, angle: 0, scale: 1 }
  private holder = ''
  private samples: Sample[] = []
  private aim: { x: number; y: number }[] = []
  private hover = false
  private shot = false
  private touched = false
  private scored = false
  private invalid = false
  private flightTime = 0
  private grounded = 0
  private scoredAt = 0
  private streak = 0
  private bestStreak = 0
  private makes = 0
  private shots = 0
  private swishes = 0
  private hoopPhase = 0
  private hoopShift = 0
  private readonly hoop = { x: 0, y: 44 }
  private readonly net = { stretch: 0, v: 0, sway: 0, sv: 0 }
  private sparks: Spark[] = []
  private popups: Popup[] = []
  private trail: { x: number; y: number }[] = []
  private flash = 0
  private shake = 0

  constructor(sound: Sound, lang: Lang) {
    this.sound = sound
    this.say = text => lang === 'ar' ? text[1] : text[0]
    this.layout()
  }

  private get rack() { return { x: Math.max(12, this.w * 0.17), y: FLOOR - R - 2.4 } }
  private get line() { return Math.max(this.rack.x + 12, this.w * 0.5) }
  private baseHoop() { return { x: this.w - Math.max(18, this.w * 0.15), y: 44 } }

  resize(worldW: number) {
    if (Math.abs(worldW - this.w) < 1e-3) return
    this.w = worldW
    this.layout()
  }

  private layout() {
    const worldW = this.w
    const base = this.baseHoop()
    this.hoop.x = base.x
    if (this.mode === 'rack' || this.mode === 'spawn') this.placeOnRack()
    if (this.mode === 'held' || this.mode === 'flight') this.ball.x = clamp(this.ball.x, R, worldW - R)
  }

  start() {
    Object.assign(this, {
      score: 0, timeLeft: ROUND, multiplier: 1, over: false, clock: 0, streak: 0, bestStreak: 0, makes: 0, shots: 0,
      swishes: 0, hoopPhase: 0, hoopShift: 0, sparks: [], popups: [], trail: [], aim: [], flash: 0, shake: 0, holder: '',
      shot: false, hover: false,
    })
    this.respawn()
  }

  summary() {
    return [
      { label: ['Baskets', 'السلال'] as const, value: `${this.makes}/${this.shots}` },
      { label: ['Swishes', 'رميات نظيفة'] as const, value: String(this.swishes) },
      { label: ['Best streak', 'أطول سلسلة'] as const, value: String(this.bestStreak) },
    ]
  }

  private placeOnRack() {
    const { x, y } = this.rack
    Object.assign(this.ball, { x, y, vx: 0, vy: 0 })
  }

  private respawn() {
    if (this.shot && !this.scored) {
      if (this.streak >= 2) this.popup(this.ball.x, Math.min(this.ball.y, FLOOR - 12), this.say(['Streak lost', 'انقطعت السلسلة']), '#ffb4a8', 4)
      if (this.streak > 0) this.sound('miss')
      this.streak = 0
      this.multiplier = 1
    }
    this.shot = this.scored = this.touched = this.invalid = false
    this.mode = 'spawn'
    this.ball.scale = 0
    this.trail = []
    this.placeOnRack()
  }

  private popup(x: number, y: number, text: string, color: string, size: number) {
    this.popups.push({ x, y, text, color, size, life: 1 })
  }

  private burst(x: number, y: number, count: number, hues: readonly number[], speed: number) {
    if (this.reduced) count = Math.ceil(count / 4)
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU, v = speed * (0.35 + Math.random() * 0.65)
      const max = 0.5 + Math.random() * 0.6
      this.sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - speed * 0.4, life: max, max, hue: hues[i % hues.length]!, size: 0.35 + Math.random() * 0.6 })
    }
  }

  step(dt: number, pointers: readonly Pointer[]) {
    if (this.over) return
    this.clock += dt
    const before = Math.ceil(this.timeLeft)
    this.timeLeft = Math.max(0, this.timeLeft - dt)
    if (Math.ceil(this.timeLeft) !== before && before <= 5 && this.timeLeft > 0) this.sound('tick')
    // A ball already in the air when the buzzer goes still counts.
    if (this.timeLeft === 0 && this.mode !== 'flight') { this.over = true; return }

    this.moveHoop(dt)
    const b = this.ball
    if (this.mode === 'spawn') {
      b.scale = Math.min(1, b.scale + dt * 4.5)
      if (b.scale >= 1) this.mode = 'rack'
    }
    if (this.mode === 'rack' || this.mode === 'spawn') this.tryGrab(pointers)
    if (this.mode === 'held') this.carry(dt, pointers)
    else if (this.mode === 'flight') this.fly(dt)
    this.animate(dt)
  }

  private moveHoop(dt: number) {
    // After three baskets in a row the hoop starts to drift, more with every basket.
    const target = this.streak >= 3 ? Math.min(1, (this.streak - 2) / 4) : 0
    if (target > 0 && this.hoopShift === 0) this.popup(this.hoop.x, this.hoop.y - 27, this.say(['The hoop is moving!', 'السلة تتحرك!']), '#c4b5fd', 4.2)
    this.hoopShift += (target - this.hoopShift) * Math.min(1, dt * 1.4)
    if (target === 0 && this.hoopShift < 0.002) this.hoopShift = 0
    this.hoopPhase += dt * (0.8 + this.hoopShift * 0.9)
    const base = this.baseHoop()
    this.hoop.x = base.x - (Math.sin(this.hoopPhase * 0.63) * 0.5 + 0.5) * this.hoopShift * Math.min(14, this.w * 0.1)
    this.hoop.y = base.y + Math.sin(this.hoopPhase) * this.hoopShift * 13
  }

  private tryGrab(pointers: readonly Pointer[]) {
    const b = this.ball
    let grab: Pointer | null = null, nearest = GRAB
    this.hover = false
    for (const p of pointers) {
      const d = Math.hypot(p.x - b.x, p.y - b.y)
      if (d < GRAB) this.hover = true
      if (p.pressed && d < nearest) { nearest = d; grab = p }
    }
    if (!grab) return
    this.mode = 'held'
    this.holder = grab.id
    this.samples = []
    b.scale = 1
    this.sound('grab')
  }

  private carry(dt: number, pointers: readonly Pointer[]) {
    const b = this.ball
    const p = pointers.find(q => q.id === this.holder)
    if (!p?.pressed) { this.release(); return }
    const now = this.clock * 1000
    this.samples.push({ t: now, x: p.x, y: p.y })
    while (this.samples.length && this.samples[0]!.t < now - 300) this.samples.shift()
    const tx = clamp(p.x, R, this.line), ty = clamp(p.y, 8, FLOOR - R)
    const k = 1 - Math.exp(-dt * 30)
    const nx = b.x + (tx - b.x) * k
    b.angle += (nx - b.x) / R
    b.x = nx
    b.y += (ty - b.y) * k
    const v = this.throwVelocity()
    this.aim = []
    if (Math.hypot(v.x, v.y) > 30) {
      for (let t = 0.05; t < 0.55; t += 0.05) this.aim.push({ x: b.x + v.x * t, y: b.y + v.y * t + 0.5 * GRAVITY * t * t })
    }
  }

  private throwVelocity() {
    const v = estimateThrow(this.samples, this.clock * 1000, 100, MAX_THROW / GAIN)
    return { x: v.x * GAIN, y: v.y * GAIN }
  }

  private release() {
    const b = this.ball
    // Aim a touch above the rim's centre: the fixed-step arc falls slightly short of the exact one.
    const v = assistThrow(this.throwVelocity(), b, { x: this.hoop.x, y: this.hoop.y - 0.6 })
    b.vx = v.x
    b.vy = v.y
    this.aim = []
    this.mode = 'flight'
    this.flightTime = this.grounded = 0
    this.shot = Math.hypot(v.x, v.y) > 30
    if (this.shot) { this.shots++; this.sound('throw', clamp(Math.hypot(v.x, v.y) / 160, 0.5, 1.4)) }
  }

  private fly(dt: number) {
    const b = this.ball
    const h = this.hoop
    const e = advance(b, h, this.w, dt)
    b.angle += b.vx * dt / R
    this.flightTime += dt
    if (e.rim > 0) { this.touched = true; if (e.rim > 14) { this.sound('rim', clamp(e.rim / 80, 0.4, 1.3)); this.net.sv += (b.x - h.x) * 0.6 } }
    if (e.board > 0) { this.touched = true; if (e.board > 14) { this.sound('board', clamp(e.board / 90, 0.4, 1.2)); this.shake = Math.max(this.shake, e.board / 400) } }
    if (e.floor > 25) this.sound('bounce', clamp(e.floor / 90, 0.3, 1.2))
    if (e.crossing === 'up') this.invalid = true
    if (e.crossing === 'down' && this.shot && !this.scored && !this.invalid) this.basket()
    // The net drags on a ball that passes through it.
    if (Math.abs(b.x - h.x) < RIM_HALF && b.y > h.y && b.y < h.y + NET) {
      b.vx *= Math.exp(-dt * 5)
      b.vy *= Math.exp(-dt * 1.6)
      this.net.sv += (b.x - h.x) * dt * 30
    }
    this.trail.push({ x: b.x, y: b.y })
    if (this.trail.length > 16) this.trail.shift()
    // Hand the ball back quickly: shortly after a miss lands, or once a basket has dropped through.
    if (this.grounded > 0 || b.y >= FLOOR - R - 0.01) this.grounded += dt
    if ((!this.scored && this.grounded > 0.55) || this.flightTime > 4 || (this.scored && this.clock - this.scoredAt > 1)) {
      this.respawn()
      if (this.timeLeft === 0) this.over = true
    }
  }

  private basket() {
    const swish = !this.touched
    const points = (swish ? 3 : 2) * this.multiplier
    const buzzer = this.timeLeft === 0
    this.scored = true
    this.scoredAt = this.clock
    this.score += points
    this.makes++
    if (swish) this.swishes++
    this.streak++
    this.bestStreak = Math.max(this.bestStreak, this.streak)
    this.multiplier = streakMultiplier(this.streak)
    const { x, y } = this.hoop
    this.popup(x, y - 9, `+${points}`, swish ? '#fde68a' : '#ffffff', 7.5)
    if (buzzer) this.popup(x, y - 17, this.say(['Buzzer beater!', 'في اللحظة الأخيرة!']), '#f9a8d4', 4.6)
    else if (swish) this.popup(x, y - 17, this.say(['Swish!', 'رمية نظيفة!']), '#fcd34d', 4.6)
    this.burst(x, y + 2, swish ? 46 : 30, swish ? [42, 48, 30, 190] : [20, 30, 200], 42)
    this.net.v += 60
    this.flash = 1
    this.shake = Math.max(this.shake, 0.5)
    this.sound(swish ? 'swish' : 'score', 1)
    this.sound('score', 1 + (this.multiplier - 1) * 0.12)
  }

  private animate(dt: number) {
    const n = this.net
    n.v += (-n.stretch * 95 - n.v * 7) * dt
    n.stretch += n.v * dt
    n.sv += (-n.sway * 70 - n.sv * 5) * dt
    n.sway += n.sv * dt
    for (const s of this.sparks) {
      s.vy += 60 * dt
      s.vx *= Math.exp(-dt * 1.2)
      s.x += s.vx * dt
      s.y += s.vy * dt
      s.life -= dt
    }
    this.sparks = this.sparks.filter(s => s.life > 0)
    for (const p of this.popups) { p.life -= dt * 0.9; p.y -= dt * 7 }
    this.popups = this.popups.filter(p => p.life > 0)
    this.flash = Math.max(0, this.flash - dt * 2.5)
    this.shake = Math.max(0, this.shake - dt * 2.2)
  }

  draw(ctx: CanvasRenderingContext2D, time: number) {
    const u = ctx.getTransform().a
    ctx.save()
    if (this.shake > 0 && !this.reduced) ctx.translate((Math.random() - 0.5) * this.shake * 1.6, (Math.random() - 0.5) * this.shake * 1.6)
    this.drawArena(ctx, time)
    this.drawZone(ctx, time)
    this.drawBoard(ctx, u)
    this.drawRim(ctx, u, false)
    this.drawTrail(ctx)
    this.drawAim(ctx)
    this.drawBall(ctx, time, u)
    this.drawNet(ctx)
    this.drawRim(ctx, u, true)
    this.drawEffects(ctx, u)
    ctx.restore()
  }

  private drawArena(ctx: CanvasRenderingContext2D, time: number) {
    const w = this.w
    const sky = ctx.createLinearGradient(0, 0, 0, FLOOR)
    sky.addColorStop(0, '#070b1c')
    sky.addColorStop(0.6, '#121838')
    sky.addColorStop(1, '#1d1a3f')
    ctx.fillStyle = sky
    ctx.fillRect(-2, -2, w + 4, FLOOR + 2)
    // Two soft stage lights: warm on the hoop, cool on the shooter.
    for (const [x, y, r, color] of [[this.hoop.x, this.hoop.y - 6, 60, '#ff8a3d2e'], [this.rack.x + 8, 40, 70, '#4f7dff24']] as const) {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r)
      g.addColorStop(0, color)
      g.addColorStop(1, '#0000')
      ctx.fillStyle = g
      ctx.fillRect(x - r, y - r, r * 2, r * 2)
    }
    // Distant arena lights along the upper deck.
    for (let i = 0; i < 18; i++) {
      const x = ((i * 0.618034) % 1) * w, y = 10 + ((i * 7.3) % 22)
      const twinkle = this.reduced ? 0.7 : 0.55 + 0.45 * Math.sin(time * (0.5 + (i % 5) * 0.23) + i * 2.1)
      const r = 2.5 + (i % 4) * 1.6
      const glow = ctx.createRadialGradient(x, y, 0, x, y, r)
      glow.addColorStop(0, `rgba(${i % 3 ? '160,185,255' : '255,196,140'},${0.22 * twinkle})`)
      glow.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = glow
      ctx.fillRect(x - r, y - r, r * 2, r * 2)
    }
    const deck = ctx.createLinearGradient(0, 30, 0, 52)
    deck.addColorStop(0, 'rgba(129,140,248,0)')
    deck.addColorStop(0.5, 'rgba(129,140,248,.07)')
    deck.addColorStop(1, 'rgba(129,140,248,0)')
    ctx.fillStyle = deck
    ctx.fillRect(0, 30, w, 22)
    // Glossy floor with perspective seams.
    const floor = ctx.createLinearGradient(0, FLOOR, 0, 100)
    floor.addColorStop(0, '#2a2457')
    floor.addColorStop(1, '#0b0b1d')
    ctx.fillStyle = floor
    ctx.fillRect(-2, FLOOR, w + 4, 102 - FLOOR)
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, FLOOR, w, 100 - FLOOR)
    ctx.clip()
    ctx.strokeStyle = '#ffffff12'
    ctx.lineWidth = 0.18
    const vx = w / 2
    for (let i = -10; i <= 10; i++) {
      ctx.beginPath()
      ctx.moveTo(vx + i * 4, FLOOR)
      ctx.lineTo(vx + i * 22, 100)
      ctx.stroke()
    }
    // The ball's reflection.
    const b = this.ball
    const lift = FLOOR - (b.y + R)
    if (lift < 25) {
      ctx.globalAlpha = 0.22 * (1 - lift / 25) * b.scale
      ctx.fillStyle = '#ff8a3d'
      ctx.beginPath()
      ctx.ellipse(b.x, FLOOR + lift * 0.4 + R * 0.6, R * b.scale, R * 0.55 * b.scale, 0, 0, TAU)
      ctx.fill()
      ctx.globalAlpha = 1
    }
    ctx.restore()
    const edge = ctx.createLinearGradient(0, 0, w, 0)
    edge.addColorStop(0, '#7dd3fc00')
    edge.addColorStop(0.3, '#7dd3fc88')
    edge.addColorStop(0.75, '#f0abfc88')
    edge.addColorStop(1, '#f0abfc00')
    ctx.fillStyle = edge
    ctx.fillRect(0, FLOOR - 0.15, w, 0.3)
  }

  private drawZone(ctx: CanvasRenderingContext2D, time: number) {
    const line = this.line
    const zone = ctx.createLinearGradient(0, FLOOR, 0, FLOOR - 60)
    zone.addColorStop(0, '#7dd3fc14')
    zone.addColorStop(1, '#7dd3fc00')
    ctx.fillStyle = zone
    ctx.fillRect(0, FLOOR - 60, line, 60)
    ctx.save()
    ctx.setLineDash([1.2, 1.4])
    ctx.lineWidth = 0.3
    const fade = ctx.createLinearGradient(0, FLOOR, 0, FLOOR - 40)
    fade.addColorStop(0, '#7dd3fc90')
    fade.addColorStop(1, '#7dd3fc00')
    ctx.strokeStyle = fade
    ctx.beginPath()
    ctx.moveTo(line, FLOOR)
    ctx.lineTo(line, FLOOR - 40)
    ctx.stroke()
    ctx.restore()
    // The launch pad the ball floats above.
    const { x } = this.rack
    const pulse = this.reduced ? 0.5 : 0.5 + 0.5 * Math.sin(time * 3)
    const glow = this.hover && this.mode !== 'held' ? 1 : 0.55 + pulse * 0.25
    const pad = ctx.createRadialGradient(x, FLOOR, 0, x, FLOOR, 9)
    pad.addColorStop(0, `rgba(125,211,252,${0.45 * glow})`)
    pad.addColorStop(1, 'rgba(125,211,252,0)')
    ctx.fillStyle = pad
    ctx.beginPath()
    ctx.ellipse(x, FLOOR, 9, 2.2, 0, 0, TAU)
    ctx.fill()
    ctx.strokeStyle = `rgba(186,230,253,${0.7 * glow})`
    ctx.lineWidth = 0.25
    ctx.beginPath()
    ctx.ellipse(x, FLOOR, 5.5 + pulse, 1.3 + pulse * 0.2, 0, 0, TAU)
    ctx.stroke()
  }

  private drawBoard(ctx: CanvasRenderingContext2D, u: number) {
    const h = this.hoop
    const bx = boardX(h)
    const top = h.y - BOARD_TOP, bottom = h.y + BOARD_BOTTOM
    // Pole and arm.
    const pole = ctx.createLinearGradient(bx + 3, 0, bx + 6, 0)
    pole.addColorStop(0, '#3b4266')
    pole.addColorStop(0.5, '#6b74a8')
    pole.addColorStop(1, '#252a45')
    ctx.fillStyle = pole
    ctx.fillRect(bx + 3.4, bottom - 4, 2.4, FLOOR - bottom + 4)
    ctx.fillRect(bx, h.y - 4.5, 4, 1.6)
    // Glass panel seen slightly from the front.
    const depth = 4.5
    ctx.beginPath()
    ctx.moveTo(bx, top)
    ctx.lineTo(bx + depth, top - 1.6)
    ctx.lineTo(bx + depth, bottom - 1.6)
    ctx.lineTo(bx, bottom)
    ctx.closePath()
    const glass = ctx.createLinearGradient(bx, top, bx + depth, bottom)
    glass.addColorStop(0, '#ffffff38')
    glass.addColorStop(0.5, '#a5b4fc1c')
    glass.addColorStop(1, '#ffffff12')
    ctx.fillStyle = glass
    ctx.fill()
    ctx.shadowColor = '#c7d2fe'
    ctx.shadowBlur = u * 1.2
    ctx.strokeStyle = '#ffffffb0'
    ctx.lineWidth = 0.32
    ctx.stroke()
    ctx.shadowBlur = 0
    // Target square on the face.
    ctx.strokeStyle = '#ff8a3dcc'
    ctx.lineWidth = 0.35
    ctx.beginPath()
    ctx.moveTo(bx + 0.9, h.y - 6.2)
    ctx.lineTo(bx + depth - 0.9, h.y - 6.5)
    ctx.lineTo(bx + depth - 0.9, h.y - 0.6)
    ctx.lineTo(bx + 0.9, h.y - 0.3)
    ctx.closePath()
    ctx.stroke()
    // Bracket from the board to the rim.
    ctx.fillStyle = '#9aa3c7'
    ctx.fillRect(h.x + RIM_HALF - 0.2, h.y - 0.35, bx - h.x - RIM_HALF + 0.2, 0.9)
  }

  private drawRim(ctx: CanvasRenderingContext2D, u: number, front: boolean) {
    const h = this.hoop
    ctx.save()
    ctx.lineCap = 'round'
    ctx.lineWidth = front ? 0.95 : 0.75
    ctx.strokeStyle = front ? '#ff7a3d' : '#b4471f'
    if (front) {
      ctx.shadowColor = `rgba(255,140,60,${0.6 + this.flash * 0.4})`
      ctx.shadowBlur = u * (1.6 + this.flash * 3)
    }
    ctx.beginPath()
    ctx.ellipse(h.x, h.y, RIM_HALF, 1.55, 0, front ? 0 : Math.PI, front ? Math.PI : TAU)
    ctx.stroke()
    ctx.restore()
  }

  private drawNet(ctx: CanvasRenderingContext2D) {
    const h = this.hoop, n = this.net, b = this.ball
    const cols = 7, rows = 4
    const grid: { x: number; y: number }[][] = []
    for (let r = 0; r <= rows; r++) {
      const f = r / rows
      const row: { x: number; y: number }[] = []
      const half = RIM_HALF * (1 - f * 0.42) * (1 - Math.max(0, n.stretch) * 0.012)
      for (let c = 0; c < cols; c++) {
        const s = c / (cols - 1) * 2 - 1
        let x = h.x + s * half + n.sway * Math.pow(f, 1.4) * 0.6
        const y = h.y + 0.9 + f * (NET + n.stretch * 0.12) + Math.sin(s * Math.PI / 2 + Math.PI / 2) * f * 0.6
        // A ball inside the net pushes the strands aside.
        const dx = x - b.x
        if (r > 0 && Math.abs(dx) < R * 1.05 && Math.abs(y - b.y) < R * 1.1) x = b.x + Math.sign(dx || s) * R * 1.05
        row.push({ x, y })
      }
      grid.push(row)
    }
    ctx.save()
    ctx.lineWidth = 0.2
    ctx.strokeStyle = 'rgba(240,244,255,.72)'
    ctx.beginPath()
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols - 1; c++) {
        const a = grid[r]![c]!, d = grid[r + 1]![c + 1]!, e = grid[r]![c + 1]!, f = grid[r + 1]![c]!
        ctx.moveTo(a.x, a.y); ctx.lineTo(d.x, d.y)
        ctx.moveTo(e.x, e.y); ctx.lineTo(f.x, f.y)
      }
    }
    ctx.stroke()
    ctx.restore()
  }

  private drawTrail(ctx: CanvasRenderingContext2D) {
    if (this.mode !== 'flight' || this.trail.length < 2) return
    const hot = this.multiplier >= 3
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    this.trail.forEach((p, i) => {
      const f = (i + 1) / this.trail.length
      ctx.fillStyle = hot ? `rgba(120,200,255,${0.18 * f})` : `rgba(255,140,60,${0.16 * f})`
      ctx.beginPath()
      ctx.arc(p.x, p.y, R * (0.35 + 0.6 * f), 0, TAU)
      ctx.fill()
    })
    ctx.restore()
  }

  private drawAim(ctx: CanvasRenderingContext2D) {
    this.aim.forEach((p, i) => {
      ctx.fillStyle = `rgba(255,255,255,${0.55 * (1 - i / this.aim.length)})`
      ctx.beginPath()
      ctx.arc(p.x, p.y, 0.55, 0, TAU)
      ctx.fill()
    })
  }

  private drawBall(ctx: CanvasRenderingContext2D, time: number, u: number) {
    const b = this.ball
    const s = this.mode === 'spawn' ? easeOutBack(b.scale) : 1
    if (s <= 0.01) return
    const bob = (this.mode === 'rack' || this.mode === 'spawn') && !this.reduced ? Math.sin(time * 2.2) * 0.5 : 0
    const x = b.x, y = b.y + bob, r = R * s
    // Shadow on the floor.
    const lift = FLOOR - (b.y + R)
    ctx.fillStyle = `rgba(0,0,0,${0.35 * Math.max(0, 1 - lift / 50)})`
    ctx.beginPath()
    ctx.ellipse(x, FLOOR + 0.3, r * (1.1 - Math.min(0.5, lift / 100)), r * 0.28, 0, 0, TAU)
    ctx.fill()
    ctx.save()
    const held = this.mode === 'held'
    if (held || this.hover || this.multiplier >= 2) {
      ctx.shadowColor = held ? '#7dd3fc' : this.multiplier >= 3 ? '#60a5fa' : '#ff9a4d'
      ctx.shadowBlur = u * (held ? 3 : 2.2)
    }
    const body = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r)
    body.addColorStop(0, '#ffc58a')
    body.addColorStop(0.45, '#f5762f')
    body.addColorStop(1, '#8c2c0c')
    ctx.fillStyle = body
    ctx.beginPath()
    ctx.arc(x, y, r, 0, TAU)
    ctx.fill()
    ctx.shadowBlur = 0
    ctx.clip()
    // Seams, turning with the ball.
    ctx.translate(x, y)
    ctx.rotate(b.angle)
    ctx.strokeStyle = 'rgba(50,14,4,.8)'
    ctx.lineWidth = r * 0.075
    ctx.beginPath()
    ctx.moveTo(-r, 0); ctx.lineTo(r, 0)
    ctx.moveTo(0, -r); ctx.lineTo(0, r)
    ctx.moveTo(-r * 0.72, -r * 0.72); ctx.quadraticCurveTo(-r * 0.18, 0, -r * 0.72, r * 0.72)
    ctx.moveTo(r * 0.72, -r * 0.72); ctx.quadraticCurveTo(r * 0.18, 0, r * 0.72, r * 0.72)
    ctx.stroke()
    ctx.restore()
    // Rim light and grab ring.
    ctx.strokeStyle = 'rgba(255,255,255,.35)'
    ctx.lineWidth = r * 0.07
    ctx.beginPath()
    ctx.arc(x, y, r * 0.92, Math.PI * 1.1, Math.PI * 1.55)
    ctx.stroke()
    if ((this.hover || this.mode === 'rack') && !held && this.mode !== 'flight') {
      const pulse = this.reduced ? 0.5 : 0.5 + 0.5 * Math.sin(time * 4)
      ctx.strokeStyle = `rgba(125,211,252,${this.hover ? 0.9 : 0.25 + pulse * 0.2})`
      ctx.lineWidth = 0.3
      ctx.beginPath()
      ctx.arc(x, y, r + 1.3 + pulse * 0.6, 0, TAU)
      ctx.stroke()
    }
  }

  private drawEffects(ctx: CanvasRenderingContext2D, u: number) {
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    if (this.flash > 0) {
      const { x, y } = this.hoop
      const g = ctx.createRadialGradient(x, y, 0, x, y, 30)
      g.addColorStop(0, `rgba(255,190,110,${0.35 * this.flash})`)
      g.addColorStop(1, 'rgba(255,190,110,0)')
      ctx.fillStyle = g
      ctx.fillRect(x - 30, y - 30, 60, 60)
    }
    for (const s of this.sparks) {
      const f = s.life / s.max
      ctx.fillStyle = `hsla(${s.hue},100%,${60 + 25 * f}%,${f})`
      ctx.beginPath()
      ctx.arc(s.x, s.y, s.size * (0.5 + f * 0.5), 0, TAU)
      ctx.fill()
    }
    ctx.restore()
    ctx.save()
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (const p of this.popups) {
      const grow = Math.min(1, (1 - p.life) * 8)
      ctx.globalAlpha = Math.min(1, p.life * 2.5)
      ctx.font = `800 ${p.size * (0.7 + 0.3 * easeOutBack(grow))}px Inter, system-ui, sans-serif`
      ctx.shadowColor = p.color
      ctx.shadowBlur = u * 2
      ctx.fillStyle = p.color
      ctx.direction = textDirection(p.text)
      const half = ctx.measureText(p.text).width / 2 + 1
      ctx.fillText(p.text, clamp(p.x, half, this.w - half), p.y)
    }
    ctx.restore()
  }
}

function easeOutBack(t: number) {
  const c = 1.9
  return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2)
}
