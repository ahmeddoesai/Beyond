export type Difficulty = 'easy' | 'normal' | 'hard'
export interface ArcadePrefs { muted: boolean; difficulty: Difficulty }

const BEST = 'beyond.arcade.best.v1'
const PREFS = 'beyond.arcade.prefs.v1'
export const DEFAULT_PREFS: ArcadePrefs = { muted: true, difficulty: 'normal' }
const DIFFICULTIES: readonly Difficulty[] = ['easy', 'normal', 'hard']

function load(key: string): string | null {
  try { return localStorage.getItem(key) } catch { return null }
}
function save(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* private mode or full: scores just aren't kept */ }
}
function parse(raw: string | null): unknown {
  try { return raw ? JSON.parse(raw) as unknown : null } catch { return null }
}
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Best scores by game id; anything malformed is dropped. */
export function parseBest(raw: string | null): Record<string, number> {
  const data = parse(raw)
  if (!isRecord(data)) return {}
  const out: Record<string, number> = {}
  for (const [id, score] of Object.entries(data)) {
    if (/^[a-z0-9-]{1,32}$/.test(id) && typeof score === 'number' && Number.isSafeInteger(score) && score >= 0) out[id] = score
  }
  return out
}

export function parsePrefs(raw: string | null): ArcadePrefs {
  const data = parse(raw)
  if (!isRecord(data)) return { ...DEFAULT_PREFS }
  return {
    muted: typeof data.muted === 'boolean' ? data.muted : DEFAULT_PREFS.muted,
    difficulty: DIFFICULTIES.find(d => d === data.difficulty) ?? DEFAULT_PREFS.difficulty,
  }
}

export const readBest = (id: string): number => parseBest(load(BEST))[id] ?? 0

/** Keep `score` if it beats the stored best. Any game can use this to show its best on its Arcade card. */
export function recordBest(id: string, score: number): { best: number; isNew: boolean } {
  const all = parseBest(load(BEST))
  const previous = all[id] ?? 0, value = Math.max(0, Math.round(score))
  if (value <= previous) return { best: previous, isNew: false }
  all[id] = value
  save(BEST, all)
  return { best: value, isNew: true }
}

export const readPrefs = (): ArcadePrefs => parsePrefs(load(PREFS))
export const savePrefs = (prefs: ArcadePrefs) => save(PREFS, prefs)
