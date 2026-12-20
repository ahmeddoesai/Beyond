/** How a world of `w` x `h` units sits centred in a canvas box of CSS pixels. */
export interface View { ox: number; oy: number; scale: number }

export function fit(boxW: number, boxH: number, w: number, h: number, margin: number): View {
  const scale = Math.max(0.01, Math.min((boxW - 2 * margin) / w, (boxH - 2 * margin) / h))
  return { ox: (boxW - w * scale) / 2, oy: (boxH - h * scale) / 2, scale }
}

/** The deep space every game floats in: a dark radial wash tinted by two colours. */
export function backdrop(ctx: CanvasRenderingContext2D, w: number, h: number, a: string, b: string) {
  ctx.fillStyle = '#05070d'
  ctx.fillRect(0, 0, w, h)
  const r = Math.max(w, h)
  for (const [x, y, color] of [[w * 0.15, h * 0.2, a], [w * 0.85, h * 0.85, b]] as const) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r * 0.7)
    g.addColorStop(0, color)
    g.addColorStop(1, 'transparent')
    ctx.globalAlpha = 0.16
    ctx.fillStyle = g
    ctx.fillRect(0, 0, w, h)
  }
  ctx.globalAlpha = 1
}
