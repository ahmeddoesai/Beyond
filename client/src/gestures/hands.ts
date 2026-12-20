import { MAX_GAP_MS, measure, project, type Sample } from './pinch'

export type Hand = { points: { x: number; y: number; z: number }[]; side: string }
type Frame = { hand: Hand; sample: Sample | null }
type Result = { sample: Sample | null; count: number; changed: boolean }

// Compare wrists in camera pixels. Detector order is not stable, even with
// two stationary hands. Do not transfer an active pinch to the other wrist.
function distance(a: Hand, b: Hand, aspect: number) {
  const first = a.points[0]
  const next = b.points[0]
  return Math.hypot((first.x - next.x) * aspect, first.y - next.y) / Math.min(1, aspect)
}

function match(previous: Hand, frame: Frame, aspect: number, dt: number) {
  const { hand } = frame
  if (previous.side && hand.side && previous.side !== hand.side) return Infinity
  const d = distance(previous, hand, aspect)
  return d > Math.min(.32, .095 + .002 * dt) ? Infinity : d
}

// A track only survives if the assignment is unambiguous. Err on the side
// of cancelling when one detection could equally belong to either wrist.
function choose(frames: Frame[], previous: Hand[], aspect: number, dt: number) {
  if (!previous.length || dt > MAX_GAP_MS || dt < 0) return -1
  const costs = frames.map(frame => match(previous[0], frame, aspect, dt))
  const index = costs.length === 2 && costs[1] < costs[0] ? 1 : 0
  if (!Number.isFinite(costs[index])) return -1
  if (costs.length === 2 && Math.abs(costs[0] - costs[1]) < .025) return -1
  if (previous[1] && match(previous[1], frames[index], aspect, dt) <= costs[index] + .015) return -1
  return index
}

function smooth(hand: Hand, previous: Hand | undefined, dt: number, aspect: number): Hand {
  if (!previous) return hand
  const points = hand.points.map((point, i) => {
    const last = previous.points[i]
    const dx = point.x - last.x
    const dy = point.y - last.y
    // Filter subpixel jitter more strongly than intentional movement.
    const motion = Math.min(1, Math.hypot(dx * aspect, dy) / .04)
    const gain = 1 - Math.exp(-Math.max(1, dt) / (55 - motion * 43))
    return { x: last.x + dx * gain, y: last.y + dy * gain, z: last.z + (point.z - last.z) * gain }
  })
  return { side: hand.side, points }
}

const chains = [
  [0, 1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16],
  [17, 18, 19, 20], [2, 5, 9, 13, 17, 0],
]
const palm = [1, 2, 5, 9, 13, 17]
const tips = [4, 8, 12, 16, 20]

function draw(ctx: CanvasRenderingContext2D, hand: Hand, primary: boolean, vw: number, vh: number, w: number, h: number) {
  const scale = Math.max(w / vw, h / vh)
  const p = hand.points.map(({ x, y, z }) => ({
    x: w / 2 + (.5 - x) * scale * vw, y: h / 2 + (y - .5) * scale * vh, z,
  }))
  const tint = primary ? '#ffba89' : '#8edbff'
  const light = primary ? '#fff0d9' : '#e5faff'
  const span = Math.hypot(p[5].x - p[17].x, p[5].y - p[17].y)
  const size = Math.max(.82, Math.min(1.35, span / 175))
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  for (let i = 1; i < palm.length; i++) {
    const a = p[palm[i - 1]]
    const b = p[palm[i]]
    ctx.beginPath()
    ctx.moveTo(p[0].x, p[0].y)
    ctx.lineTo(a.x, a.y)
    ctx.lineTo(b.x, b.y)
    ctx.closePath()
    ctx.fillStyle = tint + (i % 2 ? '20' : '13')
    ctx.fill()
    ctx.lineWidth = .7
    ctx.strokeStyle = light + '44'
    ctx.stroke()
  }

  ctx.beginPath()
  for (const [start, ...rest] of chains) {
    ctx.moveTo(p[start].x, p[start].y)
    for (const i of rest) ctx.lineTo(p[i].x, p[i].y)
  }
  // Batched outlines stay legible on both bright walls and dark clothing.
  ctx.lineWidth = 3.4 * size
  ctx.strokeStyle = '#11192761'
  ctx.stroke()
  ctx.shadowBlur = 6 * size
  ctx.shadowColor = tint
  ctx.lineWidth = 1.55 * size
  ctx.strokeStyle = tint
  ctx.stroke()

  const circle = (i: number, radius: number) => {
    const { x, y, z } = p[i]
    const r = radius * size * Math.max(.83, Math.min(1.24, 1 - z * 1.6))
    ctx.moveTo(x + r, y)
    ctx.arc(x, y, r, 0, 2 * Math.PI)
  }
  ctx.beginPath()
  for (let i = 0; i < p.length; i++) circle(i, i === 0 ? 3.75 : 2.65)
  ctx.fillStyle = light
  ctx.fill()
  ctx.shadowBlur = 0
  ctx.lineWidth = 1
  ctx.strokeStyle = tint
  ctx.stroke()
  ctx.beginPath()
  for (const i of tips) circle(i, 6.2)
  ctx.strokeStyle = light
  ctx.lineWidth = 1.2
  ctx.stroke()
  ctx.restore()
}

export class HandOverlay {
  private previous: Hand[] = []
  private filtered: Hand[] = []
  private last = 0
  private readonly canvas: HTMLCanvasElement
  private readonly ctx: CanvasRenderingContext2D | null

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    this.ctx = canvas.getContext('2d')
  }

  clear() {
    this.previous = []
    this.filtered = []
    this.last = 0
    this.ctx?.clearRect(0, 0, this.canvas.width, this.canvas.height)
  }

  update(hands: Hand[], time: number, videoWidth: number, videoHeight: number): Result {
    const { canvas, ctx } = this
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    const dt = time - this.last
    const aspect = videoWidth / videoHeight
    const frames: Frame[] = []
    if (w > 0 && h > 0 && videoWidth > 0 && videoHeight > 0 && Number.isFinite(time)) {
      for (const hand of hands) {
        if (hand.points.length !== 21 || !hand.points.every(p =>
          Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z))) continue
        const sample = measure(hand.points, videoWidth, videoHeight)
        if (!sample) continue
        frames.push({ hand, sample: project(sample, videoWidth, videoHeight, w, h) })
        if (frames.length === 2) break
      }
    }
    if (!frames.length) {
      const changed = this.previous.length > 0
      this.clear()
      return { sample: null, count: 0, changed }
    }

    const matchIndex = choose(frames, this.previous, aspect, dt)
    let primary = matchIndex === -1 ? 0 : matchIndex
    if (!frames[primary].sample && frames[1 - primary]?.sample) primary = 1 - primary
    if (primary === 1) frames.reverse()
    const changed = this.previous.length > 0 && primary !== matchIndex
    this.last = time
    this.filtered = frames.map((frame, index) => {
      const prior = this.previous[index]
      const eligible = !changed && prior && Number.isFinite(match(prior, frame, aspect, dt))
      return smooth(frame.hand, eligible ? this.filtered[index] : undefined, dt, aspect)
    })
    this.previous = frames.map(frame => frame.hand)

    if (ctx) {
      const dpr = Math.min(globalThis.devicePixelRatio || 1, 2, Math.sqrt(4_000_000 / (w * h)))
      const width = Math.round(w * dpr)
      const height = Math.round(h * dpr)
      if (canvas.width !== width) canvas.width = width
      if (canvas.height !== height) canvas.height = height
      ctx.clearRect(0, 0, width, height)
      ctx.save()
      ctx.scale(width / w, height / h)
      for (let i = this.filtered.length - 1; i >= 0; i--) {
        draw(ctx, this.filtered[i], i === 0, videoWidth, videoHeight, w, h)
      }
      ctx.restore()
    }
    // Pinch has its own aim filter. Feed it the original, unlagged gap and tip.
    return { sample: frames[0].sample, count: frames.length, changed }
  }
}
