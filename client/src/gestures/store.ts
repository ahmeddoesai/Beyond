import type { Point } from './hand'

export type Side = 'left' | 'right'
export type HandsStatus = 'off' | 'loading' | 'ready' | 'paused' | 'error'

/**
 * One tracked hand, in screen pixels. Games read these every frame: `x`, `y` and `tip` are
 * advanced in place at display rate between camera samples, without notifying subscribers.
 */
export interface HandState {
  side: Side
  /** The pointer: where thumb and index meet, smoothed. */
  x: number
  y: number
  /** Index fingertip, smoothed lightly: for touching things (bubbles, paddles). */
  tip: Point
  pinch: number
  pressed: boolean
  open: boolean
  /** All 21 landmarks, on the passthrough picture. */
  points: Point[]
  time: number
}

export interface HandsSnapshot {
  status: HandsStatus
  gpu: boolean
  hands: HandState[]
}

let snapshot: HandsSnapshot = { status: 'off', gpu: false, hands: [] }
const listeners = new Set<() => void>()

export const handsStore = {
  get: () => snapshot,
  set(next: Partial<HandsSnapshot>) {
    snapshot = { ...snapshot, ...next }
    for (const listener of listeners) listener()
  },
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => { listeners.delete(listener) }
  },
}

/** The pointer of the first tracked hand, else null: lets games fall back to the mouse. */
export function primaryHand(prefer: Side = 'right'): HandState | null {
  const { hands } = snapshot
  return hands.find(h => h.side === prefer) ?? hands[0] ?? null
}
