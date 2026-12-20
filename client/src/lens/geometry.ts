import type { Box } from './tracker'

export type Size = { width: number; height: number }

/** Largest side of an image sent to the AI. */
export const MAX_SIDE = 768

/** How a frame is scaled and centered to cover a view (CSS object-fit: cover). */
export function cover(frame: Size, view: Size) {
  const scale = Math.max(view.width / frame.width, view.height / frame.height)
  return { scale, dx: (view.width - frame.width * scale) / 2, dy: (view.height - frame.height * scale) / 2 }
}

/** A normalized frame box in view pixels, mirrored like a selfie view. */
export function toView(box: Box, frame: Size, view: Size, mirrored = true): Box {
  const { scale, dx, dy } = cover(frame, view)
  const w = box.w * frame.width * scale
  const left = dx + box.x * frame.width * scale
  return {
    x: mirrored ? view.width - left - w : left,
    y: dy + box.y * frame.height * scale,
    w,
    h: box.h * frame.height * scale,
  }
}

/** The part of the frame a cover-fitted view actually shows, normalized. */
export function visible(frame: Size, view: Size): Box {
  const { scale, dx, dy } = cover(frame, view)
  const w = Math.min(1, view.width / (frame.width * scale))
  const h = Math.min(1, view.height / (frame.height * scale))
  return { x: Math.max(0, -dx / (frame.width * scale)), y: Math.max(0, -dy / (frame.height * scale)), w, h }
}

/**
 * Source rectangle (frame pixels) and output size for a padded crop around a
 * normalized box. Clamped to the frame, at most MAX_SIDE on its longest side
 * and at least 16 px per side, as the vision API requires.
 */
export function crop(box: Box, frame: Size, pad = 0.15) {
  const px = box.w * pad
  const py = box.h * pad
  const x0 = Math.max(0, (box.x - px) * frame.width)
  const y0 = Math.max(0, (box.y - py) * frame.height)
  const x1 = Math.min(frame.width, (box.x + box.w + px) * frame.width)
  const y1 = Math.min(frame.height, (box.y + box.h + py) * frame.height)
  const sw = Math.max(1, x1 - x0)
  const sh = Math.max(1, y1 - y0)
  const shrink = Math.min(1, MAX_SIDE / Math.max(sw, sh))
  return {
    sx: Math.round(x0), sy: Math.round(y0), sw: Math.round(sw), sh: Math.round(sh),
    width: Math.max(16, Math.round(sw * shrink)), height: Math.max(16, Math.round(sh * shrink)),
  }
}

/** Where an answer card of `width` goes for a box in view pixels: below it, above it, or docked at the bottom. */
export function place(box: Box, view: Size, width: number, room = 180) {
  const left = Math.min(Math.max(12, box.x + box.w / 2 - width / 2), view.width - width - 12)
  const below = view.height - (box.y + box.h) - 22
  const above = box.y - 72 // keep clear of the toolbar
  if (below >= room) return { left, top: box.y + box.h + 10, maxHeight: below }
  if (above >= room) return { left, bottom: view.height - box.y + 10, maxHeight: above }
  return { left, bottom: 12, maxHeight: Math.max(120, view.height - 84) }
}

/** Clip a view box to the view and grow it to a `min` px hit target. Null when it is out of sight. */
export function fit(box: Box, view: Size, min = 44): Box | null {
  const x = Math.max(0, box.x)
  const y = Math.max(0, box.y)
  const w = Math.min(view.width, box.x + box.w) - x
  const h = Math.min(view.height, box.y + box.h) - y
  if (w <= 0 || h <= 0) return null
  const width = Math.max(min, w)
  const height = Math.max(min, h)
  return { x: x - (width - w) / 2, y: y - (height - h) / 2, w: width, h: height }
}
