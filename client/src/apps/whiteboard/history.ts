/** Snapshot undo history. Snapshots share their unchanged strokes, so each step costs one array. */
export interface History<T> {
  readonly past: readonly T[]
  readonly present: T
  readonly future: readonly T[]
}

export const HISTORY_LIMIT = 100

export const begin = <T>(present: T): History<T> => ({ past: [], present, future: [] })

export function push<T>(history: History<T>, next: T, limit = HISTORY_LIMIT): History<T> {
  if (next === history.present) return history
  return { past: [...history.past, history.present].slice(-limit), present: next, future: [] }
}

/** Swap the present without an undo step, e.g. after trimming to the storage budget. */
export const replace = <T>(history: History<T>, present: T): History<T> => ({ ...history, present })

export function undo<T>(history: History<T>): History<T> {
  const previous = history.past.at(-1)
  if (previous === undefined) return history
  return { past: history.past.slice(0, -1), present: previous, future: [history.present, ...history.future] }
}

export function redo<T>(history: History<T>): History<T> {
  const [next, ...rest] = history.future
  if (next === undefined) return history
  return { past: [...history.past, history.present], present: next, future: rest }
}
