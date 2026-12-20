import { COLORS, curve, flatten, taper, widthOf, type Stroke } from './strokes'

type Ctx = CanvasRenderingContext2D
export const LEFT_HAND_FILTER = 'hue-rotate(32deg) saturate(1.15)'
// shortcut: browsers without canvas filters draw left-hand ink unshifted; fine since the hue is only a hint.
const filters = typeof CanvasRenderingContext2D !== 'undefined' && 'filter' in CanvasRenderingContext2D.prototype

export const colorOf = (index: number, accent: string) => {
  const c = COLORS[index] ?? COLORS[1]
  return c === 'accent' ? accent : c
}

export function drawStroke(ctx: Ctx, stroke: Stroke, accent: string) {
  const p = stroke.points
  if (p.length < 2) return
  const width = widthOf(stroke.kind, stroke.size)
  ctx.save()
  ctx.strokeStyle = ctx.fillStyle = colorOf(stroke.color, accent)
  ctx.lineCap = ctx.lineJoin = 'round'
  if (stroke.left && filters) ctx.filter = LEFT_HAND_FILTER
  if (stroke.kind === 'highlighter') ctx.globalAlpha = 0.34
  if (stroke.kind === 'pen') pen(ctx, p, width)
  else if (stroke.kind === 'highlighter') marker(ctx, p, width)
  else shape(ctx, stroke, width)
  ctx.restore()
}

// Tapered ink: batch neighbouring pieces of equal width into one path.
function pen(ctx: Ctx, p: readonly number[], width: number) {
  if (p.length === 2) return dot(ctx, p[0]!, p[1]!, width * 0.55)
  const line = flatten(p)
  const widths = taper(line, width)
  let i = 0
  while (i < widths.length) {
    const w = widths[i]!
    ctx.beginPath()
    ctx.moveTo(line[i * 2]!, line[i * 2 + 1]!)
    for (; i < widths.length && widths[i] === w; i++) ctx.lineTo(line[i * 2 + 2]!, line[i * 2 + 3]!)
    ctx.lineWidth = width * w
    ctx.stroke()
  }
}

// One path, so a highlighter crossing itself doesn't darken.
function marker(ctx: Ctx, p: readonly number[], width: number) {
  if (p.length === 2) return dot(ctx, p[0]!, p[1]!, width / 2)
  const segs = curve(p)
  ctx.beginPath()
  ctx.moveTo(segs[0]!, segs[1]!)
  for (let o = 0; o < segs.length; o += 6) ctx.quadraticCurveTo(segs[o + 2]!, segs[o + 3]!, segs[o + 4]!, segs[o + 5]!)
  ctx.lineWidth = width
  ctx.stroke()
}

function dot(ctx: Ctx, x: number, y: number, r: number) {
  ctx.beginPath()
  ctx.arc(x, y, Math.max(1, r), 0, Math.PI * 2)
  ctx.fill()
}

function shape(ctx: Ctx, stroke: Stroke, width: number) {
  const [x0 = 0, y0 = 0, x1 = 0, y1 = 0] = stroke.points
  ctx.lineWidth = width
  ctx.beginPath()
  if (stroke.kind === 'rect') ctx.rect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0))
  else if (stroke.kind === 'ellipse') ctx.ellipse((x0 + x1) / 2, (y0 + y1) / 2, Math.abs(x1 - x0) / 2, Math.abs(y1 - y0) / 2, 0, 0, Math.PI * 2)
  else {
    ctx.moveTo(x0, y0)
    ctx.lineTo(x1, y1)
    if (stroke.kind === 'arrow') {
      const angle = Math.atan2(y1 - y0, x1 - x0)
      const head = Math.min(Math.hypot(x1 - x0, y1 - y0) * 0.6, 10 + width * 3)
      for (const side of [-1, 1]) {
        ctx.moveTo(x1, y1)
        ctx.lineTo(x1 - head * Math.cos(angle + side * 0.5), y1 - head * Math.sin(angle + side * 0.5))
      }
    }
  }
  ctx.stroke()
}

/** Air-drawing feedback: a glowing brush tip whose ring closes in as the pinch tightens. */
export function drawTip(ctx: Ctx, x: number, y: number, o: {
  color: string; radius: number; pinch: number; pressed: boolean; left: boolean; eraser: boolean; alpha: number
}) {
  ctx.save()
  ctx.globalAlpha = o.alpha
  if (o.left && filters) ctx.filter = LEFT_HAND_FILTER
  const reach = o.radius + 34
  const glow = ctx.createRadialGradient(x, y, 0, x, y, reach)
  glow.addColorStop(0, o.eraser ? '#ffffff47' : withAlpha(o.color, 0.6))
  glow.addColorStop(0.35, o.eraser ? '#ffffff1a' : withAlpha(o.color, 0.22))
  glow.addColorStop(1, '#0000')
  ctx.fillStyle = glow
  ctx.beginPath()
  ctx.arc(x, y, reach, 0, Math.PI * 2)
  ctx.fill()
  ctx.lineWidth = 2
  if (o.eraser) {
    ctx.strokeStyle = '#ffffffd0'
    ctx.setLineDash([4, 4])
    ctx.beginPath()
    ctx.arc(x, y, o.radius, 0, Math.PI * 2)
    ctx.stroke()
  } else {
    ctx.fillStyle = o.color
    ctx.beginPath()
    ctx.arc(x, y, Math.max(2.5, o.radius), 0, Math.PI * 2)
    ctx.fill()
  }
  if (!o.pressed) {
    ctx.setLineDash([])
    ctx.strokeStyle = '#ffffffc8'
    ctx.beginPath()
    ctx.arc(x, y, o.radius + 6 + 16 * (1 - Math.min(1, Math.max(0, o.pinch))), 0, Math.PI * 2)
    ctx.stroke()
  }
  ctx.restore()
}

/** Eraser outline for a mouse, pen or touch hovering or erasing. */
export function drawRing(ctx: Ctx, x: number, y: number, radius: number) {
  ctx.save()
  ctx.lineWidth = 1.5
  ctx.strokeStyle = '#ffffffc0'
  ctx.fillStyle = '#ffffff14'
  ctx.beginPath()
  ctx.arc(x, y, radius, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  ctx.restore()
}

// Palette and shell accents are #rrggbb; any other colour keeps full alpha.
function withAlpha(color: string, alpha: number) {
  const hex = /^#([0-9a-f]{6})$/i.exec(color)?.[1]
  if (!hex) return color
  return `#${hex}${Math.round(alpha * 255).toString(16).padStart(2, '0')}`
}
