import {
  API_PREFIX, ApiError, Creation, FeedCursor, LeaderboardResponse, LikeResponse, Nickname, PostCreationResponse, ReportResponse, SCHEMA_VERSION, ScoreResponse, UsageResponse,
  type Artifact, type ArtifactKind, type ErrorCode, type Game,
} from '@beyond/shared'

/** Typed client for /api/v1/community/* (same origin only). Every call resolves; nothing throws. */

export type Result<T> = { ok: true; data: T } | { ok: false; code: ErrorCode | 'network'; message: string }
export type Feed = { items: Creation[]; nextCursor: string | null }

type Parse<T> = (data: unknown) => T | undefined
const schema = <T,>(s: { safeParse: (d: unknown) => { success: boolean; data?: T } }): Parse<T> => d => s.safeParse(d).data

export function buildRequest(path: string, body?: object): [string, RequestInit] {
  const init: RequestInit = { method: body ? 'POST' : 'GET', credentials: 'same-origin', headers: { accept: 'application/json' } }
  if (body) {
    init.headers = { accept: 'application/json', 'content-type': 'application/json' }
    init.body = JSON.stringify({ schemaVersion: SCHEMA_VERSION, ...body })
  }
  return [`${API_PREFIX}${path}`, init]
}

export async function call<T>(path: string, parse: Parse<T>, body?: object, signal?: AbortSignal): Promise<Result<T>> {
  const [url, init] = buildRequest(path, body)
  let res: Response
  let data: unknown
  try {
    res = await fetch(url, signal ? { ...init, signal } : init)
    data = await res.json()
  } catch {
    return { ok: false, code: 'network', message: 'Could not reach Beyond. Check your connection.' }
  }
  if (!res.ok) {
    const err = ApiError.safeParse(data)
    return err.success ? { ok: false, code: err.data.error.code, message: err.data.error.message } : { ok: false, code: 'provider_unavailable', message: 'Something went wrong. Please try again.' }
  }
  const parsed = parse(data)
  return parsed === undefined ? { ok: false, code: 'provider_unavailable', message: 'Unexpected reply from Beyond.' } : { ok: true, data: parsed }
}

// Items that fail validation (e.g. from a newer schema) are skipped instead of breaking the whole feed.
const parseFeed: Parse<Feed> = d => {
  if (!d || typeof d !== 'object') return
  const { items, nextCursor } = d as { items?: unknown; nextCursor?: unknown }
  const cursor = FeedCursor.nullable().safeParse(nextCursor)
  if (!Array.isArray(items) || !cursor.success) return
  return { items: items.flatMap(i => { const c = Creation.safeParse(i); return c.success ? [c.data] : [] }), nextCursor: cursor.data }
}

export function fetchFeed(opts: { cursor?: string | null; kind?: ArtifactKind | null } = {}, signal?: AbortSignal) {
  const q = new URLSearchParams()
  if (opts.cursor) q.set('cursor', opts.cursor)
  if (opts.kind) q.set('kind', opts.kind)
  return call(`/community/feed${q.size ? `?${q}` : ''}`, parseFeed, undefined, signal)
}

const newRequestId = () => crypto.randomUUID()

const noNickname = { ok: false, code: 'invalid_input', message: 'Choose a nickname first.' } as const

/** Shares a validated artifact to the Community Hub under a nickname (see useNickname). */
export async function shareArtifact(artifact: Artifact, nickname: string): Promise<Result<Creation>> {
  const name = validNickname(nickname)
  if (!name) return noNickname
  const r = await call('/community/creations', schema(PostCreationResponse), { requestId: newRequestId(), nickname: name, artifact })
  return r.ok ? { ok: true, data: r.data.creation } : r
}

/** Submits an arcade score; resolves with the player's best and rank for that game. */
export async function submitScore(game: Game, score: number, nickname: string): Promise<Result<ScoreResponse>> {
  const name = validNickname(nickname)
  if (!name) return noNickname
  return call('/community/scores', schema(ScoreResponse), { requestId: newRequestId(), game, score: Math.max(0, Math.round(score)), nickname: name })
}

export const likeCreation = (id: string) => call(`/community/creations/${encodeURIComponent(id)}/like`, schema(LikeResponse), {})
export const reportCreation = (id: string) => call(`/community/creations/${encodeURIComponent(id)}/report`, schema(ReportResponse), {})
export const fetchLeaderboard = (game: Game, signal?: AbortSignal) => call(`/community/leaderboard?game=${game}`, schema(LeaderboardResponse), undefined, signal)
export const fetchUsage = (signal?: AbortSignal) => call('/usage', schema(UsageResponse), undefined, signal)

/** The trimmed nickname, or null when it isn't allowed. */
export function validNickname(raw: string): string | null {
  const r = Nickname.safeParse(raw)
  return r.success ? r.data : null
}
