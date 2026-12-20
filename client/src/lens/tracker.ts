/** Axis-aligned box in normalized frame coordinates (0..1), not mirrored. */
export type Box = { x: number; y: number; w: number; h: number }
export type Detection = { label: string; score: number; box: Box }
export type Track = Detection & {
  id: number
  /** Time of the last detection that matched this track. */
  seen: number
  /** Number of matched detections, used to hide one-frame flickers. */
  hits: number
}

/** A track lingers (fading out) this long after the detector last saw it. */
export const LINGER_MS = 700

export function iou(a: Box, b: Box): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)
  if (w <= 0 || h <= 0) return 0
  const overlap = w * h
  return overlap / (a.w * a.h + b.w * b.h - overlap)
}

const mix = (from: number, to: number, amount: number) => from + (to - from) * amount

/**
 * Match new detections to existing tracks by overlap, then smooth.
 * Small moves are jitter and get heavy smoothing; large moves follow quickly.
 * A different label on the same spot only replaces the label when clearly more
 * confident, so a cup does not flicker into a vase and back.
 */
export function updateTracks(tracks: readonly Track[], found: readonly Detection[], now: number, nextId: () => number): Track[] {
  const pairs: { track: number; found: number; overlap: number }[] = []
  tracks.forEach((track, i) => found.forEach((item, j) => {
    const overlap = iou(track.box, item.box)
    if (overlap >= (track.label === item.label ? 0.3 : 0.55)) pairs.push({ track: i, found: j, overlap })
  }))
  pairs.sort((a, b) => b.overlap - a.overlap)

  const taken = new Set<number>()
  const matched = new Map<number, number>()
  for (const pair of pairs) {
    if (matched.has(pair.track) || taken.has(pair.found)) continue
    matched.set(pair.track, pair.found)
    taken.add(pair.found)
  }

  const next: Track[] = []
  tracks.forEach((track, i) => {
    const j = matched.get(i)
    if (j === undefined) {
      if (now - track.seen < LINGER_MS) next.push(track)
      return
    }
    const item = found[j]!
    const follow = Math.min(0.9, Math.max(0.25, 1 - iou(track.box, item.box) * 0.7))
    const same = track.label === item.label
    const relabel = !same && item.score > track.score + 0.1
    next.push({
      id: track.id,
      label: relabel ? item.label : track.label,
      score: same ? mix(track.score, item.score, 0.3) : relabel ? item.score : track.score,
      box: {
        x: mix(track.box.x, item.box.x, follow),
        y: mix(track.box.y, item.box.y, follow),
        w: mix(track.box.w, item.box.w, follow),
        h: mix(track.box.h, item.box.h, follow),
      },
      seen: now,
      hits: track.hits + 1,
    })
  })
  found.forEach((item, j) => {
    if (!taken.has(j)) next.push({ ...item, id: nextId(), seen: now, hits: 1 })
  })
  return next
}

/** Hide brand-new weak detections until a second frame confirms them. */
export const confirmed = (track: Track) => track.hits > 1 || track.score >= 0.7
