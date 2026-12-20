import { COLORS, KINDS, MAX_POINTS, isShape, type Kind, type Stroke } from './strokes'

export const STORAGE_KEY = 'beyond.whiteboard.v1'
export const MAX_STROKES = 2000
export const MAX_CHARS = 1_500_000
const LIMIT = 1_000_000

const record = (s: Stroke) =>
  JSON.stringify({ k: s.kind, c: s.color, w: s.size, ...(s.left ? { l: 1 } : {}), p: s.points })

/** Compact JSON for storage, dropping the oldest strokes until it fits both caps. */
export function encode(strokes: readonly Stroke[]): { json: string; dropped: number } {
  const kept = strokes.slice(-MAX_STROKES)
  const parts = kept.map(record)
  const shell = '{"v":1,"s":[]}'.length
  let size = shell + parts.reduce((sum, part) => sum + part.length + 1, 0)
  let start = 0
  while (start < parts.length && size > MAX_CHARS) size -= parts[start++]!.length + 1
  return { json: `{"v":1,"s":[${parts.slice(start).join(',')}]}`, dropped: strokes.length - kept.length + start }
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isIndex = (value: unknown, length: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < length

function parseStroke(value: unknown): Stroke | null {
  if (!isObject(value)) return null
  const { k, c, w, l, p } = value
  if (!KINDS.includes(k as Kind) || !isIndex(c, COLORS.length) || !isIndex(w, 3)) return null
  if (l !== undefined && l !== 1) return null
  if (!Array.isArray(p) || p.length % 2 || p.length < 2 || p.length > MAX_POINTS * 2) return null
  if (!p.every(n => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= LIMIT)) return null
  const kind = k as Kind
  if (isShape(kind) && p.length !== 4) return null
  return { kind, color: c, size: w, left: l === 1, points: p as number[] }
}

/** Strokes from an untrusted stored record. Damaged entries are skipped; anything unreadable yields an empty board. */
export function decode(raw: string | null): Stroke[] {
  if (!raw) return []
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return []
  }
  if (!isObject(data) || data.v !== 1 || !Array.isArray(data.s)) return []
  const out: Stroke[] = []
  for (const entry of data.s.slice(-MAX_STROKES)) {
    const stroke = parseStroke(entry)
    if (stroke) out.push(stroke)
  }
  return out
}
