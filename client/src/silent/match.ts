export const commands = ['notes','timer','calculator','studio','settings'] as const
export type Command = typeof commands[number]
export type Pattern = { samples: number[][]; duration: number }
export type Library = Partial<Record<Command, Pattern[]>>
export type Phase = 'lost' | 'rest' | 'ready' | 'moving' | 'retry' | 'cooldown'
type Frame = { time: number; vector: number[] }

const weights = [1, 0.95, 0.24, 0.48, 0.48, 0.6, 0.6, 0.6]
function distance(a: number[], b: number[]) {
  let sum = 0
  for (let i=0; i<weights.length; i++) sum += ((a[i] - b[i]) * weights[i]) ** 2
  return Math.sqrt(sum)
}

function resample(frames: Frame[]): Pattern {
  const start = frames[0].time
  const duration = frames.at(-1)!.time - start
  let next = 1
  const samples = Array.from({ length:28 }, (_,i) => {
    const target = start + duration * i / 27
    while (next < frames.length - 1 && frames[next].time < target) next++
    const a = frames[next-1], b = frames[next]
    const t = (target - a.time) / (b.time - a.time)
    return a.vector.map((value,k) => value + t * (b.vector[k] - value))
  })
  return { duration, samples }
}

// Time warp the trajectories within a small band. Penalize excessive stretching
// and duration differences instead of matching just the most open frame.
export function difference(a: Pattern, b: Pattern) {
  const ratio = a.duration / b.duration
  if (ratio > 1.85 || ratio < 1/1.85) return Infinity
  const size = a.samples.length
  let row = new Float64Array(size + 1).fill(Infinity)
  row[0] = 0
  for (let i=1; i<=size; i++) {
    const next = new Float64Array(size+1).fill(Infinity)
    for (let j=Math.max(1,i-5);j<=Math.min(size,i+5);j++) {
      const d = distance(a.samples[i-1], b.samples[j-1])
      next[j] = d + Math.min(row[j-1], row[j]+0.007, next[j-1]+0.007)
    }
    row = next
  }
  return row[size] / size + Math.abs(Math.log(ratio)) * 0.034
}

export const repetitions = 3
const maximum = 0.095
export function train(library: Library, key: Command, attempt: Pattern) {
  const prior = library[key] ?? []
  if (prior.some(p => difference(attempt,p) > maximum)) return 'inconsistent'
  for (const other of commands) {
    if (other === key) continue
    if (library[other]?.some(p => difference(p, attempt) < 0.06)) return 'similar'
  }
  return 'ok'
}

export function recognize(library: Library, attempt: Pattern) {
  const candidates = commands.flatMap(key => {
    const set = library[key]
    if (!set || set.length !== repetitions) return []
    const errors = set.map(example => difference(attempt,example)).sort((a,b) => a-b)
    // Two good matches are required, even when only one command is taught.
    const spread = (difference(set[0],set[1]) + difference(set[1],set[2]) + difference(set[0],set[2]))/3
    const limit = Math.min(maximum, Math.max(0.043, 0.02 + 1.3*spread))
    return [{ key, score:(errors[0]+errors[1])/2, second:errors[1], limit }]
  }).sort((a,b) => a.score-b.score)
  const [best, next] = candidates
  if (!best || best.score > best.limit || best.second > best.limit * 1.15) return null
  if (next && next.score - best.score < Math.max(0.018,best.score*0.32)) return null
  return best.key
}

export class Phrase {
  private rest: number[] = []
  private restSince = -1
  private last = -1
  private frames: Frame[] = []
  private quiet = -1
  private strongFrames = 0
  private cooldown = 0
  phase: Phase = 'lost'

  reset(time: number, wait = 0) {
    this.rest = []
    this.restSince = -1
    this.last = -1
    this.frames = []
    this.quiet = -1
    this.strongFrames = 0
    this.cooldown = time + wait
    this.phase = 'lost'
  }

  push(features: number[] | undefined, time: number): Pattern | undefined {
    if (time < this.cooldown) { this.phase = 'cooldown'; return }
    if (this.last !== -1 && (time - this.last > 245 || time <= this.last)) this.reset(time)
    if (!features || features.length !== weights.length || features.some(x => !Number.isFinite(x))) {
      this.reset(time)
      return
    }
    this.last = time
    if (this.restSince < 0 || time - this.restSince < 340) {
      this.phase = 'rest'
      if (features[0] > 0.045 || (this.rest.length && distance(features,this.rest) > 0.045)) {
        this.restSince = -1
        this.rest = []
        return
      }
      if (this.restSince < 0) { this.restSince = time; this.rest = features.slice() }
      this.adapt(features, 0.2)
      return
    }
    const level = distance(features,this.rest)
    if (!this.frames.length && level < 0.052) {
      this.adapt(features, 0.055)
      this.phase = 'ready'
      return
    }
    this.phase = 'moving'
    if (level > 0.105) this.strongFrames++
    this.frames.push({time,vector:features.map((v,i) => v-this.rest[i])})
    if (level < 0.045 && features[0] < 0.045) {
      if (this.quiet < 0) this.quiet = this.frames.length-1
    } else this.quiet = -1
    if (time - this.frames[0].time > 3600) {
      this.reset(time, 400)
      this.phase = 'retry'
      return
    }
    if (this.quiet < 0 || time-this.frames[this.quiet].time < 420) return
    const spoken = this.frames.slice(0, this.quiet+1)
    const valid = spoken.length >= 7 && this.strongFrames >= 2 && spoken.at(-1)!.time - spoken[0].time >= 320
    this.reset(time, 450)
    this.phase = valid ? 'cooldown' : 'retry'
    if (valid) return resample(spoken)
  }

  private adapt(features:number[], amount:number) {
    this.rest = this.rest.map((v,i) => v + (features[i]-v) * amount)
  }
}
