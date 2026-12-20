import { blurOf, glowDisc, type Fx, type Trail } from '../engine/fx'
import { fit, type View } from '../engine/view'
import { GOAL, MALLET_R, PUCK_R, TL, TW, type HockeyState, type Mallet, type Who } from './logic'

export const COLORS: Record<Who, [string, string]> = { you: ['#5ef3ff', '#3a6bff'], cpu: ['#ffb057', '#ff4f9a'] }
const CORNER = 28
const POCKET = 30

/** The table on screen. `turned`: drawn sideways (your goal on the right) to fill a wide window. */
export interface TableView extends View { turned: boolean }

export interface Look {
  flash: Record<Who, number>
  wash: { color: string; amount: number }
  /** A short "Goal!" banner. */
  banner: { text: string; color: string; time: number }
  /** Where your hand is pointing, when the mallet can't follow it there. */
  mark: { x: number; y: number } | null
}

export function tableView(w: number, h: number): TableView {
  const turned = w > h * 1.05
  const margin = Math.min(24, Math.max(8, Math.min(w, h) * 0.03))
  const [across, along] = [TW + 20, TL + 2 * POCKET + 12]
  const v = fit(w, h, turned ? along : across, turned ? across : along, margin)
  const padX = (turned ? along - TL : across - TW) / 2, padY = (turned ? across - TW : along - TL) / 2
  return { ox: v.ox + padX * v.scale, oy: v.oy + padY * v.scale, scale: v.scale, turned }
}

/** Screen point (CSS px in the canvas) to table units. */
export function toTable(v: TableView, x: number, y: number) {
  const u = (x - v.ox) / v.scale, w = (y - v.oy) / v.scale
  return v.turned ? { x: TW - w, y: u } : { x: u, y: w }
}

function railPath(ctx: CanvasRenderingContext2D) {
  const left = TW / 2 - GOAL / 2, right = TW / 2 + GOAL / 2, r = CORNER
  ctx.beginPath()
  ctx.moveTo(right, 0)
  ctx.arcTo(TW, 0, TW, r, r)
  ctx.arcTo(TW, TL, TW - r, TL, r)
  ctx.lineTo(right, TL)
  ctx.moveTo(left, TL)
  ctx.arcTo(0, TL, 0, TL - r, r)
  ctx.arcTo(0, 0, r, 0, r)
  ctx.lineTo(left, 0)
}

function drawMallet(ctx: CanvasRenderingContext2D, m: Mallet, [a, b]: [string, string], flash: number) {
  ctx.save()
  ctx.shadowColor = a
  ctx.shadowBlur = blurOf(ctx, 26 + 30 * flash)
  const base = ctx.createRadialGradient(m.x - 14, m.y - 14, 4, m.x, m.y, MALLET_R)
  base.addColorStop(0, '#ffffff')
  base.addColorStop(0.18, a)
  base.addColorStop(1, b)
  ctx.fillStyle = base
  ctx.beginPath()
  ctx.arc(m.x, m.y, MALLET_R, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
  ctx.strokeStyle = `rgba(255,255,255,${0.35 + 0.5 * flash})`
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.arc(m.x, m.y, MALLET_R - 5, 0, Math.PI * 2)
  ctx.stroke()
  const knob = ctx.createRadialGradient(m.x - 5, m.y - 6, 1, m.x, m.y, MALLET_R * 0.45)
  knob.addColorStop(0, '#ffffffee')
  knob.addColorStop(0.35, b)
  knob.addColorStop(1, '#0a0f1e')
  ctx.fillStyle = knob
  ctx.beginPath()
  ctx.arc(m.x, m.y, MALLET_R * 0.45, 0, Math.PI * 2)
  ctx.fill()
}

function enter(ctx: CanvasRenderingContext2D, v: TableView, dx = 0, dy = 0) {
  ctx.translate(v.ox + dx, v.oy + dy)
  ctx.scale(v.scale, v.scale)
  if (v.turned) ctx.transform(0, -1, 1, 0, 0, TW)
}

/** Everything that never moves: pockets, surface, markings, rails and posts. */
function drawStatic(ctx: CanvasRenderingContext2D) {
  // Goal pockets behind each end.
  for (const who of ['cpu', 'you'] as const) {
    const y = who === 'cpu' ? -POCKET : TL, [a] = COLORS[who]
    const g = ctx.createLinearGradient(0, who === 'cpu' ? 0 : TL, 0, who === 'cpu' ? -POCKET : TL + POCKET)
    g.addColorStop(0, a + '88')
    g.addColorStop(1, a + '00')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.roundRect(TW / 2 - GOAL / 2, y, GOAL, POCKET, who === 'cpu' ? [12, 12, 0, 0] : [0, 0, 12, 12])
    ctx.fill()
  }

  // Surface: dark glass, your half tinted, faint air holes.
  ctx.beginPath()
  ctx.roundRect(0, 0, TW, TL, CORNER)
  const surface = ctx.createLinearGradient(0, 0, 0, TL)
  surface.addColorStop(0, '#1a1630')
  surface.addColorStop(0.5, '#0d1426')
  surface.addColorStop(1, '#0b1a2c')
  ctx.fillStyle = surface
  ctx.fill()
  ctx.save()
  ctx.clip()
  for (const who of ['cpu', 'you'] as const) {
    const g = ctx.createRadialGradient(TW / 2, who === 'cpu' ? 0 : TL, 0, TW / 2, who === 'cpu' ? 0 : TL, TL * 0.55)
    g.addColorStop(0, COLORS[who][0] + '2e')
    g.addColorStop(1, COLORS[who][0] + '00')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, TW, TL)
  }
  ctx.fillStyle = '#ffffff12'
  ctx.beginPath()
  for (let y = 25; y < TL; y += 50) for (let x = 25 + (y % 100 === 25 ? 0 : 25); x < TW; x += 50) { ctx.moveTo(x + 2.2, y); ctx.arc(x, y, 2.2, 0, Math.PI * 2) }
  ctx.fill()
  // Markings.
  ctx.lineWidth = 4
  ctx.strokeStyle = '#c9b8ff66'
  ctx.shadowColor = '#b49bff'
  ctx.shadowBlur = blurOf(ctx, 14)
  ctx.beginPath()
  ctx.moveTo(0, TL / 2); ctx.lineTo(TW, TL / 2)
  ctx.moveTo(TW / 2 + 90, TL / 2); ctx.arc(TW / 2, TL / 2, 90, 0, Math.PI * 2)
  ctx.stroke()
  for (const who of ['cpu', 'you'] as const) {
    const y = who === 'cpu' ? 0 : TL
    ctx.strokeStyle = COLORS[who][0] + '88'
    ctx.shadowColor = COLORS[who][0]
    ctx.fillStyle = COLORS[who][0] + '10'
    ctx.beginPath()
    ctx.arc(TW / 2, y, 120, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
  }
  ctx.restore()
  glowDisc(ctx, TW / 2, TL / 2, 7, '#e6dcff', '#b49bff', 14)

  // Rails, open at the goal mouths, with glowing posts.
  ctx.save()
  ctx.lineCap = 'round'
  railPath(ctx)
  ctx.strokeStyle = '#ffffff30'
  ctx.lineWidth = 12
  ctx.stroke()
  ctx.shadowColor = '#9fe8ff'
  ctx.shadowBlur = blurOf(ctx, 16)
  ctx.strokeStyle = '#e8fbffcc'
  ctx.lineWidth = 3
  ctx.stroke()
  ctx.restore()
  for (const who of ['cpu', 'you'] as const) {
    const y = who === 'cpu' ? 0 : TL
    for (const x of [TW / 2 - GOAL / 2, TW / 2 + GOAL / 2]) glowDisc(ctx, x, y, 7, '#fff', COLORS[who][0], 18)
  }
}

// The static table is drawn once per size into its own canvas: blurred rails and hundreds of air
// holes every frame would cost low-end machines their frame rate.
let layer: { key: string; canvas: HTMLCanvasElement } | null = null
function staticTable(v: TableView, w: number, h: number, ratio: number): HTMLCanvasElement | null {
  const key = [w, h, ratio, v.ox, v.oy, v.scale, v.turned].join()
  if (layer?.key === key) return layer.canvas
  const canvas = layer?.canvas ?? document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(w * ratio))
  canvas.height = Math.max(1, Math.round(h * ratio))
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
  enter(ctx, v)
  drawStatic(ctx)
  layer = { key, canvas }
  return canvas
}

export function drawTable(ctx: CanvasRenderingContext2D, s: HockeyState, v: TableView, look: Look, fx: Fx, trail: Trail, w: number, h: number) {
  const shake = fx.offset()
  const image = staticTable(v, w, h, ctx.getTransform().a)
  ctx.save()
  if (image) ctx.drawImage(image, shake.x, shake.y, w, h)
  enter(ctx, v, shake.x, shake.y)
  if (!image) drawStatic(ctx)
  if (look.wash.amount > 0.01) {
    ctx.save()
    ctx.beginPath()
    ctx.roundRect(0, 0, TW, TL, CORNER)
    ctx.clip()
    ctx.globalAlpha = look.wash.amount * 0.25
    ctx.fillStyle = look.wash.color
    ctx.fillRect(0, 0, TW, TL)
    ctx.restore()
  }

  if (look.mark) {
    ctx.save()
    ctx.setLineDash([6, 8])
    ctx.strokeStyle = COLORS.you[0] + '99'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.arc(look.mark.x, look.mark.y, MALLET_R * 0.7, 0, Math.PI * 2)
    ctx.stroke()
    ctx.restore()
  }

  // Puck: hidden while a new one drops after a goal.
  const p = s.puck
  if (s.serve > 0 && !s.winner) {
    // The next puck materialises on its spot as a ring closes in.
    const k = Math.min(1, s.serve)
    ctx.globalAlpha = 1 - k
    ctx.strokeStyle = '#bff6ff'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.arc(p.x, p.y, PUCK_R + 90 * k, 0, Math.PI * 2)
    ctx.stroke()
    glowDisc(ctx, p.x, p.y, PUCK_R * (1 - k), '#0e1628', '#7fe7ff', 24)
    ctx.globalAlpha = 1
  } else if (!s.winner) {
    const speed = Math.min(1, Math.hypot(p.vx, p.vy) / 1600)
    trail.draw(ctx, PUCK_R, '#9fefff')
    glowDisc(ctx, p.x, p.y, PUCK_R, '#0e1628', '#7fe7ff', 18 + 40 * speed)
    ctx.strokeStyle = '#e9fbff'
    ctx.lineWidth = 4
    ctx.beginPath()
    ctx.arc(p.x, p.y, PUCK_R - 3, 0, Math.PI * 2)
    ctx.stroke()
    ctx.strokeStyle = '#7fe7ff88'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(p.x, p.y, PUCK_R * 0.5, 0, Math.PI * 2)
    ctx.stroke()
  }
  drawMallet(ctx, s.cpu, COLORS.cpu, look.flash.cpu)
  drawMallet(ctx, s.you, COLORS.you, look.flash.you)
  fx.draw(ctx)
  ctx.restore()

  // Goal banner, upright whatever the table's turn.
  const b = look.banner
  if (b.time > 0) {
    const k = Math.min(1, b.time), grow = 1 + (1 - k) * 0.2
    ctx.save()
    ctx.globalAlpha = Math.min(1, k * 2.2)
    ctx.translate(w / 2, h / 2)
    ctx.scale(grow, grow)
    ctx.font = `750 ${Math.round(Math.min(w, h) * 0.085)}px Inter, system-ui, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.shadowColor = b.color
    ctx.shadowBlur = 30
    ctx.fillStyle = '#fff'
    ctx.fillText(b.text, 0, 0)
    ctx.restore()
  }
}
