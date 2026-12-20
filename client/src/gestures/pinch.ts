export interface Point {
  x: number
  y: number
}

export interface Sample extends Point {
  gap: number
}

// Normalize the pinch by palm size using the original image's pixel aspect ratio.
export function measure(hand: Point[] | undefined, width: number, height: number): Sample | null {
  if (!hand || width <= 0 || height <= 0) return null
  const wrist = hand[0]
  const thumb = hand[4]
  const indexBase = hand[5]
  const index = hand[8]
  const middleBase = hand[9]
  const littleBase = hand[17]
  if (!wrist || !thumb || !indexBase || !index || !middleBase || !littleBase) return null
  const span = (a: Point, b: Point) => Math.hypot((a.x - b.x) * width, (a.y - b.y) * height)
  const palm = Math.max(span(indexBase, littleBase), 0.8 * span(wrist, middleBase))
  const gap = span(thumb, index) / palm
  if (palm < 0.045 * Math.min(width, height) || !Number.isFinite(gap)) return null
  return { x: index.x, y: index.y, gap }
}

// Match the centered, mirrored object-fit: cover video. A cropped finger must
// disappear rather than activate a control at the edge of the visible area.
export function project(
  point: Sample, videoWidth: number, videoHeight: number, width: number, height: number,
): Sample | null {
  const scale = Math.max(width / videoWidth, height / videoHeight)
  const x = width / 2 + (0.5 - point.x) * videoWidth * scale
  const y = height / 2 + (point.y - 0.5) * videoHeight * scale
  return x >= 0 && x < width && y >= 0 && y < height ? { x, y, gap: point.gap } : null
}

export type Step = Point & { phase: 'open' | 'aim' | 'down' | 'move' | 'up' }
export const MAX_GAP_MS = 250

export class Pinch {
  private cursor: Point | null = null
  private last = 0
  private armed = false
  private pressed = false
  private closingAt: number | null = null
  private cooldown = 0

  reset() {
    this.cursor = null
    this.armed = this.pressed = false
    this.closingAt = null
  }

  update(sample: Sample | null, time: number): Step | null {
    const dt = time - this.last
    this.last = time
    if (!sample || (this.cursor && dt > MAX_GAP_MS)) {
      this.reset()
      return null
    }
    const { x, y, gap } = sample
    const closing = gap < 0.3
    if (!this.cursor) {
      this.cursor = { x, y }
    } else if (this.pressed || !closing || !this.armed) {
      // Filter resting jitter more heavily than deliberate movement. Hold aim
      // steady through pinch onset, when the index finger curls toward the thumb.
      const dx = x - this.cursor.x
      const dy = y - this.cursor.y
      const gain = 1 - Math.exp(-dt / (Math.hypot(dx, dy) < 15 ? 108 : 42))
      this.cursor = { x: this.cursor.x + dx * gain, y: this.cursor.y + dy * gain }
    }

    if (gap > 0.52) {
      this.armed = true
      if (this.pressed) {
        this.pressed = false
        this.cooldown = time + 240
        return { ...this.cursor, phase: 'up' }
      }
    }
    if (this.pressed) return { ...this.cursor, phase: 'move' }
    if (!closing || time < this.cooldown) this.closingAt = null
    if (closing && time < this.cooldown) this.armed = false
    if (closing && this.armed) {
      this.closingAt ??= time
      if (time - this.closingAt >= 55) {
        this.closingAt = null
        this.pressed = true
        return { ...this.cursor, phase: 'down' }
      }
    }
    return { ...this.cursor, phase: this.armed ? 'aim' : 'open' }
  }
}
