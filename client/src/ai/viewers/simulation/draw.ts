import {
  BODY_RADIUS, ESCAPE_RADIUS, orbitFacts, pendulumFacts, projectileFacts,
  type ParamsOf, type SimulationData, type Vec,
} from './physics'

/** Canvas painting for each model. World units are metres; `scale` is pixels per metre. */

export interface Area { x: number; y: number; w: number; h: number }

export interface Paint {
  ctx: CanvasRenderingContext2D
  area: Area
  accent: string
  t: (en: string, ar: string) => string
  /** Parameters when a drag began: layout stays anchored to them until release. */
  grab: SimulationData | null
}

export interface Run {
  s: Vec
  time: number
  /** Recent samples: [time, ...state]. */
  trail: Vec[]
}

export interface Layout {
  handle: { x: number; y: number } | null
  /** New parameters for a drag to (x, y), measured at the scale of the frame it was taken from. */
  drag: (x: number, y: number) => SimulationData
}

const CYAN = '#7fd1ff'
const INK = '#ffffff'
const DEG = Math.PI / 180
const SUPER = '⁰¹²³⁴⁵⁶⁷⁸⁹'
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** Three significant figures; powers of ten written out for very large or small values. */
export function fmt(v: number, digits = 3) {
  if (!Number.isFinite(v)) return '∞'
  const a = Math.abs(v)
  if (a !== 0 && (a >= 1e5 || a < 1e-3)) {
    const e = Math.floor(Math.log10(a))
    const m = v / 10 ** e
    const exp = String(Math.abs(e)).split('').map((d) => SUPER[Number(d)]).join('')
    return `${m.toFixed(digits - 1).replace(/\.?0+$/, '')}×10${e < 0 ? '⁻' : ''}${exp}`
  }
  return new Intl.NumberFormat('en', { maximumSignificantDigits: digits }).format(v)
}

export function roundSig(v: number, digits = 3) {
  if (v === 0 || !Number.isFinite(v)) return v
  const p = 10 ** (digits - 1 - Math.floor(Math.log10(Math.abs(v))))
  return Math.round(v * p) / p
}

function niceStep(span: number, lines: number) {
  const raw = span / Math.max(lines, 1)
  const p = 10 ** Math.floor(Math.log10(raw))
  const m = raw / p
  return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p
}

/** Arabic labels run right to left; numbers and units stay left to right. */
function say(ctx: CanvasRenderingContext2D, text: string, x: number, y: number) {
  ctx.direction = /[\u0600-\u06ff]/.test(text) ? 'rtl' : 'ltr'
  ctx.fillText(text, x, y)
}

function font(ctx: CanvasRenderingContext2D, size: number, weight = 500) {
  ctx.font = `${weight} ${size}px Inter, system-ui, sans-serif`
}

/** A line drawn twice: a wide soft pass for the glow, then a bright core. */
function glowLine(ctx: CanvasRenderingContext2D, pts: [number, number][], color: string, width = 2.2, parts: { glow?: boolean; core?: boolean; alpha?: number; cap?: CanvasLineCap } = {}) {
  if (pts.length < 2) return
  const { glow = true, core = true, alpha = 1, cap = 'round' } = parts
  const path = new Path2D()
  path.moveTo(pts[0][0], pts[0][1])
  for (const [x, y] of pts) path.lineTo(x, y)
  ctx.save()
  ctx.lineJoin = 'round'
  ctx.lineCap = cap
  ctx.strokeStyle = color
  if (glow) {
    ctx.globalCompositeOperation = 'lighter'
    ctx.globalAlpha = 0.14 * alpha
    ctx.lineWidth = width * 5
    ctx.stroke(path)
    ctx.globalAlpha = 0.25 * alpha
    ctx.lineWidth = width * 2.4
    ctx.stroke(path)
    ctx.globalCompositeOperation = 'source-over'
  }
  if (core) {
    ctx.globalAlpha = alpha
    ctx.lineWidth = width
    ctx.stroke(path)
  }
  ctx.restore()
}

/** A trail: one even glow, and a core that fades towards the tail. */
function trailLine(ctx: CanvasRenderingContext2D, pts: [number, number][], color: string) {
  glowLine(ctx, pts, color, 2.2, { core: false })
  const chunks = 6
  const size = Math.ceil(pts.length / chunks)
  for (let i = 0; i < chunks; i++) {
    const last = i === chunks - 1
    glowLine(ctx, pts.slice(i * size, (i + 1) * size + 1), color, 2.2, { glow: false, alpha: 0.2 + (0.8 * (i + 1)) / chunks, cap: last ? 'round' : 'butt' })
  }
}

function dashed(ctx: CanvasRenderingContext2D, pts: [number, number][], color = '#ffffff47', dash = [5, 6]) {
  if (pts.length < 2) return
  ctx.save()
  ctx.setLineDash(dash)
  ctx.strokeStyle = color
  ctx.lineWidth = 1.2
  ctx.beginPath()
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
  ctx.stroke()
  ctx.restore()
}

function orb(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  const halo = ctx.createRadialGradient(x, y, r * 0.5, x, y, r * 3.2)
  halo.addColorStop(0, color + '66')
  halo.addColorStop(1, color + '00')
  ctx.fillStyle = halo
  ctx.beginPath()
  ctx.arc(x, y, r * 3.2, 0, Math.PI * 2)
  ctx.fill()
  const body = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r)
  body.addColorStop(0, '#ffffff')
  body.addColorStop(0.35, color)
  body.addColorStop(1, shade(color))
  ctx.fillStyle = body
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = '#ffffff73'
  ctx.lineWidth = 1
  ctx.stroke()
}

function shade(hex: string) {
  const n = parseInt(hex.slice(1, 7), 16)
  const f = (c: number) => Math.round(c * 0.45).toString(16).padStart(2, '0')
  return `#${f(n >> 16)}${f((n >> 8) & 255)}${f(n & 255)}`
}

function arrow(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, color: string, width = 2) {
  const len = Math.hypot(x1 - x0, y1 - y0)
  if (len < 3) return
  const a = Math.atan2(y1 - y0, x1 - x0)
  const head = Math.min(9, len * 0.45)
  ctx.save()
  ctx.strokeStyle = ctx.fillStyle = color
  ctx.lineWidth = width
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(x0, y0)
  ctx.lineTo(x1 - Math.cos(a) * head * 0.6, y1 - Math.sin(a) * head * 0.6)
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(x1, y1)
  ctx.lineTo(x1 - Math.cos(a - 0.42) * head, y1 - Math.sin(a - 0.42) * head)
  ctx.lineTo(x1 - Math.cos(a + 0.42) * head, y1 - Math.sin(a + 0.42) * head)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

/** A small glass tag with text, kept inside the area. */
function tag(ctx: CanvasRenderingContext2D, area: Area, text: string, x: number, y: number, color = INK) {
  font(ctx, 11, 550)
  const w = ctx.measureText(text).width + 14
  const h = 20
  const left = clamp(x - w / 2, area.x + 4, area.x + area.w - w - 4)
  const top = clamp(y - h / 2, area.y + 4, area.y + area.h - h - 4)
  ctx.fillStyle = '#11151ccc'
  ctx.strokeStyle = '#ffffff2e'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.roundRect(left, top, w, h, 10)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = color
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  say(ctx, text, left + w / 2, top + h / 2 + 0.5)
}

function handleRing(ctx: CanvasRenderingContext2D, x: number, y: number, accent: string, active: boolean) {
  ctx.save()
  ctx.strokeStyle = accent
  ctx.lineWidth = active ? 2.5 : 1.6
  ctx.globalAlpha = active ? 1 : 0.85
  ctx.setLineDash(active ? [] : [3, 3])
  ctx.beginPath()
  ctx.arc(x, y, active ? 15 : 13, 0, Math.PI * 2)
  ctx.stroke()
  ctx.restore()
}

/** Light grid lines every "nice" step, labelled in metres along the bottom and left. */
function grid(p: Paint, ox: number, oy: number, scale: number, axes: { x: boolean; y: boolean; aboveOnly?: boolean }) {
  const { ctx, area } = p
  const step = niceStep(Math.max(area.w, area.h) / scale, 7)
  const px = step * scale
  if (!(px > 6)) return
  ctx.save()
  ctx.beginPath()
  ctx.rect(area.x, area.y, area.w, area.h)
  ctx.clip()
  ctx.lineWidth = 1
  font(ctx, 10, 500)
  ctx.fillStyle = '#ffffff66'
  for (let i = Math.ceil((area.x - ox) / px); ox + i * px <= area.x + area.w; i++) {
    const x = Math.round(ox + i * px) + 0.5
    ctx.strokeStyle = i === 0 ? '#ffffff2e' : '#ffffff12'
    ctx.beginPath()
    ctx.moveTo(x, area.y)
    ctx.lineTo(x, axes.aboveOnly ? oy : area.y + area.h)
    ctx.stroke()
    if (axes.x && i !== 0) {
      ctx.textAlign = 'center'
      ctx.textBaseline = 'top'
      say(ctx, fmt(i * step), x, Math.min(oy + 5, area.y + area.h - 12))
    }
  }
  for (let j = Math.ceil((oy - area.y - area.h) / px); oy - j * px >= area.y; j++) {
    if (axes.aboveOnly && j < 0) continue
    const y = Math.round(oy - j * px) + 0.5
    ctx.strokeStyle = j === 0 ? '#ffffff2e' : '#ffffff12'
    ctx.beginPath()
    ctx.moveTo(area.x, y)
    ctx.lineTo(area.x + area.w, y)
    ctx.stroke()
    if (axes.y && j !== 0) {
      ctx.textAlign = 'left'
      ctx.textBaseline = 'bottom'
      say(ctx, fmt(j * step), area.x + 6, y - 3)
    }
  }
  ctx.restore()
}

// ---------------------------------------------------------------- projectile

const LAUNCH_ARROW = 64

function projectileBox(params: ParamsOf<'projectile'>) {
  const { range, apex } = projectileFacts(params)
  const wide = Math.max(range, apex * 0.5)
  return wide + apex < 1e-9 ? { range, apex, w: 1, h: 1 } : { range, apex, w: wide, h: Math.max(apex, wide * 0.08) }
}

function projectileFrame(area: Area, params: ParamsOf<'projectile'>, scale: number) {
  const box = projectileBox(params)
  const inner = area.w - 70
  return { ox: area.x + 44 + Math.max(0, (inner - box.range * scale) / 2), oy: area.y + area.h - 28 }
}

function projectileFit(area: Area, params: ParamsOf<'projectile'>) {
  const box = projectileBox(params)
  return Math.min((area.w - 70) / box.w, (area.h - 64) / box.h)
}

function projectileDraw(p: Paint, params: ParamsOf<'projectile'>, run: Run, scale: number): Layout {
  const { ctx, area, accent, t } = p
  const anchor = p.grab?.model === 'projectile' ? p.grab.params : params
  const { ox, oy } = projectileFrame(area, anchor, scale)
  const X = (x: number) => ox + x * scale
  const Y = (y: number) => oy - y * scale
  const facts = projectileFacts(params)
  const a = params.angleDeg * DEG

  // Ground: a lit horizon line over a soft falloff.
  const ground = ctx.createLinearGradient(0, oy, 0, area.y + area.h)
  ground.addColorStop(0, '#ffffff14')
  ground.addColorStop(1, '#ffffff00')
  ctx.fillStyle = ground
  ctx.fillRect(area.x, oy, area.w, area.y + area.h - oy)
  grid(p, ox, oy, scale, { x: true, y: true, aboveOnly: true })
  ctx.strokeStyle = '#ffffff59'
  ctx.lineWidth = 1.2
  ctx.beginPath()
  ctx.moveTo(area.x, oy + 0.5)
  ctx.lineTo(area.x + area.w, oy + 0.5)
  ctx.stroke()

  // Predicted parabola, apex and range markers.
  const flight = facts.flightTime
  const path: [number, number][] = []
  for (let i = 0; i <= 64; i++) {
    const tt = (flight * i) / 64
    path.push([X(params.speed * Math.cos(a) * tt), Y(params.speed * Math.sin(a) * tt - 0.5 * params.gravity * tt * tt)])
  }
  dashed(ctx, path)
  if (facts.apex > 0) {
    const ax = X(facts.range / 2)
    const ay = Y(facts.apex)
    dashed(ctx, [[ax, ay], [ax, oy]], '#ffffff2a', [2, 4])
    ctx.fillStyle = INK
    ctx.beginPath()
    ctx.arc(ax, ay, 3, 0, Math.PI * 2)
    ctx.fill()
    tag(p.ctx, area, `${t('apex', 'القمة')} ${fmt(facts.apex)} m`, ax, ay - 18)
  }
  if (facts.range > 0) {
    const rx = X(facts.range)
    ctx.strokeStyle = accent
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(rx, oy - 7)
    ctx.lineTo(rx, oy + 1)
    ctx.stroke()
    tag(p.ctx, area, `${t('range', 'المدى')} ${fmt(facts.range)} m`, rx, oy - 22, accent)
  }

  // Trail and ball.
  trailLine(ctx, run.trail.map((v) => [X(v[1]), Y(v[2])]), accent)
  const bx = X(run.s[0])
  const by = Y(run.s[1])
  orb(ctx, bx, by, 7, accent)
  if (params.speed > 0 && run.time > 0) {
    const k = 34 / params.speed
    arrow(ctx, bx, by, bx + run.s[2] * k, by - run.s[3] * k, CYAN, 1.8)
  }

  // Launch handle: direction is the angle; length follows the speed while dragging.
  const ref = Math.max(anchor.speed, 10)
  const len = p.grab ? (LAUNCH_ARROW * params.speed) / ref : LAUNCH_ARROW
  const hx = ox + Math.cos(a) * len
  const hy = oy - Math.sin(a) * len
  ctx.strokeStyle = '#ffffff40'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.arc(ox, oy, 24, -a, 0)
  ctx.stroke()
  font(ctx, 10, 550)
  ctx.fillStyle = '#ffffffb3'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  say(ctx, `${fmt(params.angleDeg)}°`, ox + 28 * Math.cos(a / 2) + 2, oy - 28 * Math.sin(a / 2) - 2)
  arrow(ctx, ox, oy, hx, hy, accent, 2.4)
  handleRing(ctx, hx, hy, accent, !!p.grab)
  tag(ctx, area, `${fmt(params.speed)} m/s`, hx + 34 * Math.cos(a + 0.5), hy - 26 * Math.sin(a + 0.5) - 6)

  return {
    handle: { x: hx, y: hy },
    drag(x, y) {
      const angle = clamp(Math.round(Math.atan2(oy - y, x - ox) / DEG), 0, 90)
      const speed = clamp(roundSig((ref * Math.hypot(x - ox, oy - y)) / LAUNCH_ARROW), 0, 1000)
      return { model: 'projectile', params: { ...params, angleDeg: angle, speed } }
    },
  }
}

// ---------------------------------------------------------------- pendulum

function pendulumFrame(area: Area, params: ParamsOf<'pendulum'>) {
  const amp = Math.abs(params.angleDeg) * DEG
  const above = Math.max(0, -Math.cos(amp))
  const side = amp >= Math.PI / 2 ? 1 : Math.max(Math.sin(amp), 0.45)
  const lengthPx = Math.min((area.h - 56) / (1 + above), (area.w - 60) / (2 * side))
  return { lengthPx, px: area.x + area.w / 2, py: area.y + 26 + above * lengthPx }
}

function pendulumDraw(p: Paint, params: ParamsOf<'pendulum'>, run: Run, scale: number): Layout {
  const { ctx, area, accent, t } = p
  const anchor = p.grab?.model === 'pendulum' ? p.grab.params : params
  const { px, py } = pendulumFrame(area, anchor)
  const L = params.length * scale
  const amp = params.angleDeg * DEG
  const bob = (th: number): [number, number] => [px + L * Math.sin(th), py + L * Math.cos(th)]

  // Mount, swing envelope and the plumb line.
  ctx.fillStyle = '#ffffff26'
  ctx.beginPath()
  ctx.roundRect(px - 34, py - 5, 68, 5, 2.5)
  ctx.fill()
  dashed(ctx, [[px, py], [px, py + L + 14]], '#ffffff26', [3, 5])
  ctx.strokeStyle = '#ffffff1f'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.arc(px, py, L, Math.PI / 2 - Math.abs(amp), Math.PI / 2 + Math.abs(amp))
  ctx.stroke()

  const theta = run.s[0]
  const recent = run.trail.filter((v) => v[0] >= run.time - 0.35 * pendulumFacts(params).period)
  trailLine(ctx, recent.map((v) => bob(v[1])), accent)
  const [bx, by] = bob(theta)
  ctx.strokeStyle = '#ffffffd9'
  ctx.lineWidth = 2
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(px, py)
  ctx.lineTo(bx, by)
  ctx.stroke()
  ctx.fillStyle = INK
  ctx.beginPath()
  ctx.arc(px, py, 3.5, 0, Math.PI * 2)
  ctx.fill()

  // Angle from vertical.
  const wrapped = Math.atan2(Math.sin(theta), Math.cos(theta))
  ctx.strokeStyle = CYAN
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.arc(px, py, 30, Math.PI / 2, Math.PI / 2 - wrapped, wrapped > 0)
  ctx.stroke()
  const r = clamp(L * 0.06, 9, 17)
  orb(ctx, bx, by, r, accent)
  if (!run.time || p.grab) handleRing(ctx, bx, by, accent, !!p.grab)
  tag(ctx, area, `θ ${fmt(wrapped / DEG)}°`, px + 44 * Math.sin(wrapped / 2) + (wrapped >= 0 ? 22 : -22), py + 44 * Math.cos(wrapped / 2))

  // Phase portrait: angle against angular velocity, normalised to the starting swing.
  const size = clamp(Math.min(area.w, area.h) * 0.26, 72, 120)
  const ix = area.x + area.w - size - 10
  const iy = area.y + area.h - size - 10
  ctx.fillStyle = '#0d1016a6'
  ctx.strokeStyle = '#ffffff24'
  ctx.beginPath()
  ctx.roundRect(ix, iy, size, size, 12)
  ctx.fill()
  ctx.stroke()
  ctx.strokeStyle = '#ffffff1c'
  ctx.beginPath()
  ctx.moveTo(ix + size / 2, iy + 8)
  ctx.lineTo(ix + size / 2, iy + size - 8)
  ctx.moveTo(ix + 8, iy + size / 2)
  ctx.lineTo(ix + size - 8, iy + size / 2)
  ctx.stroke()
  const maxTheta = Math.max(Math.abs(amp), 1e-6)
  const maxOmega = Math.max(Math.sqrt((2 * params.gravity * (1 - Math.cos(amp))) / params.length), 1e-6)
  const half = size / 2 - 10
  const phase = run.trail.map((v): [number, number] => [ix + size / 2 + (v[1] / maxTheta) * half, iy + size / 2 - (v[2] / maxOmega) * half])
  ctx.save()
  ctx.beginPath()
  ctx.roundRect(ix, iy, size, size, 12)
  ctx.clip()
  glowLine(ctx, phase, CYAN, 1.3)
  ctx.restore()
  font(ctx, 9.5, 550)
  ctx.fillStyle = '#ffffff80'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'bottom'
  say(ctx, t('phase θ–ω', 'الطور θ–ω'), ix + size / 2, iy - 4)

  return {
    handle: { x: bx, y: by },
    drag(x, y) {
      const angle = clamp(Math.round(Math.atan2(x - px, y - py) / DEG), -179, 179)
      return { model: 'pendulum', params: { ...params, angleDeg: angle } }
    },
  }
}

// ---------------------------------------------------------------- spring

function springFrame(area: Area) {
  const band = clamp(area.h * 0.42, 96, 150)
  return { wall: area.x + 22, eq: area.x + area.w * 0.52, cy: area.y + band / 2 + 6, band, mass: 46 }
}

function springFit(area: Area, params: ParamsOf<'spring'>) {
  const f = springFrame(area)
  const amp = Math.abs(params.displacement) || 1
  return Math.min(f.eq - f.wall - f.mass / 2 - 36, area.x + area.w - f.eq - f.mass / 2 - 14) / amp
}

function coil(ctx: CanvasRenderingContext2D, x0: number, x1: number, y: number, turns: number, height: number) {
  ctx.beginPath()
  ctx.moveTo(x0, y)
  const lead = 10
  ctx.lineTo(x0 + lead, y)
  const span = x1 - x0 - lead * 2
  for (let i = 0; i < turns * 2; i++) ctx.lineTo(x0 + lead + (span * (i + 0.5)) / (turns * 2), y + (i % 2 ? height : -height))
  ctx.lineTo(x1 - lead, y)
  ctx.lineTo(x1, y)
  ctx.stroke()
}

function springDraw(p: Paint, params: ParamsOf<'spring'>, run: Run, scale: number, cycle: number): Layout {
  const { ctx, area, accent, t } = p
  const f = springFrame(area)
  const x = run.s[0]
  const mx = f.eq + x * scale
  const floor = f.cy + f.mass / 2

  // Wall with hatching, and the floor the mass slides on.
  ctx.fillStyle = '#ffffff1f'
  ctx.fillRect(f.wall - 8, f.cy - f.mass * 0.9, 8, f.mass * 1.4)
  ctx.strokeStyle = '#ffffff3d'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(f.wall, f.cy - f.mass * 0.9)
  ctx.lineTo(f.wall, floor + 8)
  ctx.moveTo(f.wall, floor + 0.5)
  ctx.lineTo(area.x + area.w - 8, floor + 0.5)
  ctx.stroke()
  dashed(ctx, [[f.eq, f.cy - f.mass * 0.9], [f.eq, floor]], '#ffffff40', [3, 4])
  font(ctx, 10, 500)
  ctx.fillStyle = '#ffffff80'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'bottom'
  say(ctx, 'x = 0', f.eq, f.cy - f.mass * 0.9 - 3)

  const damped = params.damping > 0
  const springY = damped ? f.cy - 9 : f.cy
  ctx.strokeStyle = '#e8edf5'
  ctx.lineWidth = 1.8
  ctx.lineJoin = 'round'
  coil(ctx, f.wall, mx - f.mass / 2, springY, 9, damped ? 7 : 10)
  if (damped) {
    // Dashpot: a cylinder on the wall and a piston rod on the mass.
    const dy = f.cy + 13
    const mid = (f.wall + mx - f.mass / 2) / 2
    ctx.strokeStyle = '#ffffff99'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.moveTo(f.wall, dy)
    ctx.lineTo(mid - 10, dy)
    ctx.moveTo(mid - 10, dy - 6)
    ctx.lineTo(mid + 18, dy - 6)
    ctx.moveTo(mid - 10, dy + 6)
    ctx.lineTo(mid + 18, dy + 6)
    ctx.moveTo(mid - 10, dy - 6)
    ctx.lineTo(mid - 10, dy + 6)
    ctx.moveTo(mid + 6, dy - 4)
    ctx.lineTo(mid + 6, dy + 4)
    ctx.moveTo(mid + 6, dy)
    ctx.lineTo(mx - f.mass / 2, dy)
    ctx.stroke()
  }

  // The mass.
  const halo = ctx.createRadialGradient(mx, f.cy, 4, mx, f.cy, f.mass * 1.3)
  halo.addColorStop(0, accent + '55')
  halo.addColorStop(1, accent + '00')
  ctx.fillStyle = halo
  ctx.fillRect(mx - f.mass * 1.4, f.cy - f.mass * 1.4, f.mass * 2.8, f.mass * 2.8)
  const body = ctx.createLinearGradient(0, f.cy - f.mass / 2, 0, floor)
  body.addColorStop(0, '#ffffff')
  body.addColorStop(0.18, accent)
  body.addColorStop(1, shade(accent))
  ctx.fillStyle = body
  ctx.strokeStyle = '#ffffff80'
  ctx.beginPath()
  ctx.roundRect(mx - f.mass / 2, f.cy - f.mass / 2, f.mass, f.mass, 10)
  ctx.fill()
  ctx.stroke()
  font(ctx, 11, 650)
  ctx.fillStyle = '#16181d'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  say(ctx, `${fmt(params.mass, 2)} kg`, mx, f.cy + 1)
  if (Math.abs(x * scale) > 6) arrow(ctx, f.eq, floor + 12, mx, floor + 12, CYAN, 1.6)
  if (!run.time || p.grab) handleRing(ctx, mx, f.cy, accent, !!p.grab)

  // Displacement and velocity against time.
  const gx = area.x + 12
  const gy = area.y + f.band + 16
  const gw = area.w - 24
  const gh = area.y + area.h - gy - 8
  if (gh > 40) {
    ctx.fillStyle = '#0d101680'
    ctx.strokeStyle = '#ffffff1f'
    ctx.beginPath()
    ctx.roundRect(gx, gy, gw, gh, 12)
    ctx.fill()
    ctx.stroke()
    const mid = gy + gh / 2
    ctx.strokeStyle = '#ffffff1a'
    ctx.beginPath()
    ctx.moveTo(gx + 8, mid)
    ctx.lineTo(gx + gw - 8, mid)
    ctx.stroke()
    const span = cycle * 2.5
    const t0 = Math.max(0, run.time - span)
    const amp = Math.abs(params.displacement) || 1
    const vmax = amp * Math.sqrt(params.stiffness / params.mass)
    const half = gh / 2 - 10
    const tx = (tt: number) => gx + 8 + ((tt - t0) / span) * (gw - 16)
    const recent = run.trail.filter((v) => v[0] >= t0)
    ctx.save()
    ctx.beginPath()
    ctx.roundRect(gx, gy, gw, gh, 12)
    ctx.clip()
    glowLine(ctx, recent.map((v) => [tx(v[0]), mid - (v[2] / vmax) * half]), CYAN, 1.4)
    glowLine(ctx, recent.map((v) => [tx(v[0]), mid - (v[1] / amp) * half]), accent, 1.8)
    ctx.restore()
    font(ctx, 10, 600)
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    ctx.fillStyle = accent
    say(ctx, t('displacement x(t)', 'الإزاحة x(t)'), gx + 10, gy + 8)
    ctx.fillStyle = CYAN
    say(ctx, t('velocity v(t)', 'السرعة v(t)'), gx + 10, gy + 22)
  }

  return {
    handle: { x: mx, y: f.cy },
    drag(px) {
      const displacement = clamp(roundSig((px - f.eq) / scale), -100, 100)
      return { model: 'spring', params: { ...params, displacement } }
    },
  }
}

// ---------------------------------------------------------------- orbit

function orbitBox(params: ParamsOf<'orbit'>) {
  const f = orbitFacts(params)
  const r0 = params.radius
  if (!f.bound) return { minX: -ESCAPE_RADIUS * r0, maxX: ESCAPE_RADIUS * r0, half: ESCAPE_RADIUS * r0 }
  // The start is one apsis; the ellipse reaches to the other one on the far side.
  const other = Math.min(params.speed >= f.circular ? f.apoapsis : f.periapsis, 8 * r0)
  const b = Math.min(f.semiMajor * Math.sqrt(Math.max(0, 1 - f.eccentricity ** 2)), 8 * r0)
  return { minX: -other, maxX: r0, half: Math.max(b, r0 * 0.2) }
}

function orbitFit(area: Area, params: ParamsOf<'orbit'>) {
  const box = orbitBox(params)
  return Math.min((area.w - 48) / (box.maxX - box.minX), (area.h - 40) / (2 * box.half))
}

function stars(p: Paint) {
  const { ctx, area } = p
  let seed = 7
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  ctx.fillStyle = INK
  for (let i = 0; i < 70; i++) {
    ctx.globalAlpha = 0.12 + rand() * 0.3
    ctx.fillRect(area.x + rand() * area.w, area.y + rand() * area.h, 1.2, 1.2)
  }
  ctx.globalAlpha = 1
}

function orbitDraw(p: Paint, params: ParamsOf<'orbit'>, run: Run, scale: number, cycle: number): Layout {
  const { ctx, area, accent, t } = p
  const anchor = p.grab?.model === 'orbit' ? p.grab.params : params
  const box = orbitBox(anchor)
  const cx = area.x + area.w / 2 - ((box.minX + box.maxX) / 2) * scale
  const cy = area.y + area.h / 2
  const S = (x: number, y: number): [number, number] => [cx + x * scale, cy - y * scale]
  const facts = orbitFacts(params)
  stars(p)

  // Predicted conic: r(ν) = p / (1 + e cos ν), with periapsis at the start or opposite it.
  if (facts.bound) {
    const semi = (params.radius * params.speed) ** 2 / params.centralMass
    const flip = params.speed >= facts.circular ? 0 : Math.PI
    const pts: [number, number][] = []
    for (let i = 0; i <= 180; i++) {
      const nu = (i / 180) * Math.PI * 2
      const r = semi / (1 + facts.eccentricity * Math.cos(nu))
      pts.push(S(r * Math.cos(nu + flip), r * Math.sin(nu + flip)))
    }
    dashed(ctx, pts, '#ffffff33', [4, 6])
    const peri = S(facts.periapsis * Math.cos(flip), facts.periapsis * Math.sin(flip))
    const apo = S(-facts.apoapsis * Math.cos(flip), -facts.apoapsis * Math.sin(flip))
    font(ctx, 10, 600)
    ctx.fillStyle = '#ffffff99'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'bottom'
    if (facts.eccentricity > 0.02) {
      for (const [[x, y], label] of [[peri, t('Pe', 'الحضيض')], [apo, t('Ap', 'الأوج')]] as const) {
        ctx.beginPath()
        ctx.arc(x, y, 2.5, 0, Math.PI * 2)
        ctx.fill()
        say(ctx, label, x, y - 6)
      }
    }
  }

  // Central body.
  const [px, py] = S(0, 0)
  const R = Math.max(BODY_RADIUS * params.radius * scale, 6)
  const glow = ctx.createRadialGradient(px, py, R * 0.6, px, py, R * 4)
  glow.addColorStop(0, '#ffcf8a55')
  glow.addColorStop(1, '#ffcf8a00')
  ctx.fillStyle = glow
  ctx.beginPath()
  ctx.arc(px, py, R * 4, 0, Math.PI * 2)
  ctx.fill()
  const body = ctx.createRadialGradient(px - R * 0.35, py - R * 0.35, R * 0.1, px, py, R)
  body.addColorStop(0, '#fff6dd')
  body.addColorStop(0.5, '#ffbf66')
  body.addColorStop(1, '#b45a1e')
  ctx.fillStyle = body
  ctx.beginPath()
  ctx.arc(px, py, R, 0, Math.PI * 2)
  ctx.fill()

  const recent = run.trail.filter((v) => v[0] >= run.time - cycle)
  trailLine(ctx, recent.map((v) => S(v[1], v[2])), accent)
  const [sx, sy] = S(run.s[0], run.s[1])
  const speed = Math.hypot(run.s[2], run.s[3])
  const k = Math.min(70, (36 * speed) / Math.max(facts.circular, 1e-9)) / Math.max(speed, 1e-9)
  arrow(ctx, sx, sy, sx + run.s[2] * k, sy - run.s[3] * k, CYAN, 1.8)
  const toward = Math.atan2(py - sy, px - sx)
  arrow(ctx, sx, sy, sx + Math.cos(toward) * 20, sy + Math.sin(toward) * 20, '#ffffff8c', 1.2)
  orb(ctx, sx, sy, 5.5, accent)
  if (!run.time || p.grab) handleRing(ctx, sx, sy, accent, !!p.grab)

  const ratio = params.speed / Math.max(facts.circular, 1e-9)
  return {
    handle: { x: sx, y: sy },
    drag(x, y) {
      const radius = clamp(roundSig(Math.hypot(x - px, y - py) / scale), 1, 1e4)
      // Keep the orbit's shape: hold the start speed at the same fraction of circular speed.
      const speed = clamp(roundSig(ratio * Math.sqrt(params.centralMass / radius)), 0, 1e4)
      return { model: 'orbit', params: { ...params, radius, speed } }
    },
  }
}

// ---------------------------------------------------------------- dispatch

export function fit(area: Area, data: SimulationData) {
  switch (data.model) {
    case 'projectile': return projectileFit(area, data.params)
    case 'pendulum': return pendulumFrame(area, data.params).lengthPx / data.params.length
    case 'spring': return springFit(area, data.params)
    case 'orbit': return orbitFit(area, data.params)
  }
}

export function paint(p: Paint, data: SimulationData, run: Run, scale: number, cycle: number): Layout {
  switch (data.model) {
    case 'projectile': return projectileDraw(p, data.params, run, scale)
    case 'pendulum': return pendulumDraw(p, data.params, run, scale)
    case 'spring': return springDraw(p, data.params, run, scale, cycle)
    case 'orbit': return orbitDraw(p, data.params, run, scale, cycle)
  }
}

