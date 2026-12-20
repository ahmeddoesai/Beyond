import { blurOf, glowDisc, type Fx, type Trail } from '../engine/fx'
import type { View } from '../engine/view'
import { BALL_R, H, INSET, PADDLE_H, PADDLE_W, W, type PongState, type Side } from './logic'

export const COLORS: Record<Side, [string, string]> = { left: ['#62f3ff', '#2f7bff'], right: ['#ff73d8', '#9b5cff'] }

export interface Look {
  /** 0..1 per paddle, fading after a hit. */
  flash: Record<Side, number>
  /** A colour washing over the court after a point. */
  wash: { color: string; amount: number }
  /** Where each hand is telling a paddle to go, or null. */
  marks: Record<Side, number | null>
}

export function drawCourt(ctx: CanvasRenderingContext2D, s: PongState, view: View, look: Look, fx: Fx, trail: Trail, time: number) {
  const px = 1 / view.scale
  ctx.save()
  const shake = fx.offset()
  ctx.translate(view.ox + shake.x, view.oy + shake.y)
  ctx.scale(view.scale, view.scale)

  // Glass court with team-tinted ends.
  ctx.beginPath()
  ctx.roundRect(0, 0, W, H, 26)
  const glass = ctx.createLinearGradient(0, 0, 0, H)
  glass.addColorStop(0, '#ffffff12')
  glass.addColorStop(1, '#ffffff05')
  ctx.fillStyle = glass
  ctx.fill()
  ctx.save()
  ctx.clip()
  for (const side of ['left', 'right'] as const) {
    const x0 = side === 'left' ? 0 : W, g = ctx.createLinearGradient(x0, 0, W / 2, 0)
    g.addColorStop(0, COLORS[side][0] + '26')
    g.addColorStop(0.45, 'transparent')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, W, H)
  }
  ctx.strokeStyle = '#ffffff0a'
  ctx.lineWidth = px
  ctx.beginPath()
  for (let x = 62.5; x < W; x += 62.5) { ctx.moveTo(x, 0); ctx.lineTo(x, H) }
  for (let y = 62.5; y < H; y += 62.5) { ctx.moveTo(0, y); ctx.lineTo(W, y) }
  ctx.stroke()
  if (look.wash.amount > 0.01) {
    ctx.globalAlpha = look.wash.amount * 0.16
    ctx.fillStyle = look.wash.color
    ctx.fillRect(0, 0, W, H)
    ctx.globalAlpha = 1
  }
  // Giant faint score digits behind play.
  ctx.font = '700 230px Inter, system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#ffffff0d'
  ctx.fillText(String(s.score.left), W * 0.25, H / 2 + 10)
  ctx.fillText(String(s.score.right), W * 0.75, H / 2 + 10)
  ctx.restore()

  ctx.lineWidth = Math.max(1.5 * px, 1.5)
  ctx.strokeStyle = '#ffffff30'
  ctx.beginPath()
  ctx.roundRect(0, 0, W, H, 26)
  ctx.stroke()
  ctx.setLineDash([16, 16])
  ctx.strokeStyle = '#ffffff2e'
  ctx.beginPath()
  ctx.moveTo(W / 2, 14); ctx.lineTo(W / 2, H - 14)
  ctx.stroke()
  ctx.setLineDash([])
  ctx.strokeStyle = '#ffffff17'
  ctx.beginPath()
  ctx.arc(W / 2, H / 2, 74, 0, Math.PI * 2)
  ctx.stroke()

  // Serve: the ball materialises at the centre as a ring closes in on it.
  if (s.serve > 0 && !s.winner) {
    const k = Math.min(1, s.serve / 1.1)
    ctx.globalAlpha = 1 - k
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.arc(W / 2, H / 2, BALL_R + 70 * k, 0, Math.PI * 2)
    ctx.stroke()
    glowDisc(ctx, W / 2, H / 2, BALL_R * (1 - k), '#ffffff', '#ffffff', 20)
    ctx.globalAlpha = 1
  }

  // Hand marks: a glowing notch on the end rail where each hand is steering its paddle.
  for (const side of ['left', 'right'] as const) {
    const y = look.marks[side]
    if (y === null) continue
    const x = side === 'left' ? 6 : W - 12, top = Math.min(H - 40, Math.max(6, y - 17))
    ctx.save()
    ctx.shadowColor = COLORS[side][0]
    ctx.shadowBlur = blurOf(ctx, 12)
    ctx.fillStyle = COLORS[side][0]
    ctx.globalAlpha = 0.85
    ctx.beginPath()
    ctx.roundRect(x, top, 6, 34, 3)
    ctx.fill()
    ctx.restore()
  }

  for (const side of ['left', 'right'] as const) {
    const p = s[side], [a, b] = COLORS[side]
    const x = side === 'left' ? INSET : W - INSET - PADDLE_W, top = p.y - PADDLE_H / 2
    const g = ctx.createLinearGradient(0, top, 0, top + PADDLE_H)
    g.addColorStop(0, a)
    g.addColorStop(1, b)
    ctx.save()
    ctx.shadowColor = a
    ctx.shadowBlur = blurOf(ctx, 22 + 30 * look.flash[side])
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.roundRect(x, top, PADDLE_W, PADDLE_H, PADDLE_W / 2)
    ctx.fill()
    ctx.restore()
    ctx.fillStyle = `rgba(255,255,255,${0.25 + 0.6 * look.flash[side]})`
    ctx.beginPath()
    ctx.roundRect(x + 4, top + 8, 4, PADDLE_H - 16, 2)
    ctx.fill()
  }

  const b = s.ball
  if (s.serve <= 0 && !s.winner) {
    const tint = b.vx > 0 ? COLORS.left[0] : COLORS.right[0]
    trail.draw(ctx, BALL_R, tint)
    const pulse = 1 + 0.08 * Math.sin(time * 12)
    glowDisc(ctx, b.x, b.y, BALL_R * pulse, '#ffffff', tint, 26)
  }
  fx.draw(ctx)
  ctx.restore()
}
