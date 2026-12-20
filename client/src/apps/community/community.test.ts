import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Artifact } from '@beyond/shared'
import { buildRequest, fetchFeed, likeCreation, shareArtifact, submitScore, validNickname } from './api'

const artifact: Artifact = { version: 1, id: 'a1', kind: 'chart', title: 'Rain', data: { chartType: 'bar', labels: ['Jan'], series: [{ name: 'mm', values: [3] }] } }
const creation = { id: 'abcdefghijkl', kind: 'chart', title: 'Rain', nickname: 'Maya', createdAt: '2026-12-20T10:00:00.000Z', likes: 2, liked: false, artifact }

function stubFetch(status: number, body: unknown) {
  const fn = vi.fn(async (_url: string, _init: RequestInit) => new Response(JSON.stringify(body), { status }))
  vi.stubGlobal('fetch', fn)
  return fn
}
const sent = (fn: ReturnType<typeof stubFetch>) => ({ url: fn.mock.calls[0]![0], init: fn.mock.calls[0]![1], body: JSON.parse(String(fn.mock.calls[0]![1].body ?? 'null')) })

afterEach(() => vi.unstubAllGlobals())

describe('community client', () => {
  it('builds same-origin requests', () => {
    expect(buildRequest('/community/feed')).toEqual(['/api/v1/community/feed', { method: 'GET', credentials: 'same-origin', headers: { accept: 'application/json' } }])
    const [url, init] = buildRequest('/community/scores', { game: 'pong' })
    expect(url).toBe('/api/v1/community/scores')
    expect(init.method).toBe('POST')
    expect(init.headers).toMatchObject({ 'content-type': 'application/json' })
    expect(JSON.parse(String(init.body))).toEqual({ schemaVersion: 1, game: 'pong' })
  })

  it('validates nicknames', () => {
    expect(validNickname('  Maya  ')).toBe('Maya')
    expect(validNickname('مريم الحربي')).toBe('مريم الحربي')
    expect(validNickname('player_1-x')).toBe('player_1-x')
    for (const bad of ['', 'a', 'x'.repeat(25), '<b>', 'two  spaces', 'emoji 🎮', 'a.b']) expect(validNickname(bad)).toBeNull()
  })

  it('shares an artifact with a fresh requestId and returns the creation', async () => {
    const fn = stubFetch(200, { schemaVersion: 1, creation })
    const r = await shareArtifact(artifact, 'Maya')
    expect(r).toEqual({ ok: true, data: creation })
    const { url, body } = sent(fn)
    expect(url).toBe('/api/v1/community/creations')
    expect(body).toMatchObject({ schemaVersion: 1, nickname: 'Maya', artifact })
    expect(body.requestId).toMatch(/^[a-zA-Z0-9_-]{8,64}$/)
  })

  it('submits rounded, non-negative scores', async () => {
    const fn = stubFetch(200, { schemaVersion: 1, best: 13, rank: 2 })
    expect(await submitScore('pong', 12.6, 'Maya')).toEqual({ ok: true, data: { schemaVersion: 1, best: 13, rank: 2 } })
    expect(sent(fn).body).toMatchObject({ game: 'pong', score: 13, nickname: 'Maya' })
  })

  it('asks for a nickname before calling the API', async () => {
    const fn = stubFetch(200, {})
    expect(await shareArtifact(artifact, '')).toMatchObject({ ok: false, code: 'invalid_input' })
    expect(await submitScore('pong', 3, 'x')).toMatchObject({ ok: false, code: 'invalid_input' })
    expect(fn).not.toHaveBeenCalled()
  })

  it('maps API errors, bad replies and network failures to typed results', async () => {
    stubFetch(429, { requestId: 'req_12345678', schemaVersion: 1, error: { code: 'quota_exceeded', message: 'Limit', retryable: false } })
    expect(await likeCreation('abcdefghijkl')).toEqual({ ok: false, code: 'quota_exceeded', message: 'Limit' })
    stubFetch(200, { schemaVersion: 1, likes: -1, liked: true })
    expect(await likeCreation('abcdefghijkl')).toMatchObject({ ok: false, code: 'provider_unavailable' })
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline') }))
    expect(await likeCreation('abcdefghijkl')).toMatchObject({ ok: false, code: 'network' })
  })

  it('builds feed queries and skips invalid items instead of failing the page', async () => {
    const fn = stubFetch(200, { schemaVersion: 1, items: [creation, { ...creation, id: 'x', artifact: { kind: 'html' } }], nextCursor: '1766224800000_abcdefghijkl' })
    const r = await fetchFeed({ cursor: '1766224800000_abcdefghijkl', kind: 'chart' })
    expect(sent(fn).url).toBe('/api/v1/community/feed?cursor=1766224800000_abcdefghijkl&kind=chart')
    expect(r).toEqual({ ok: true, data: { items: [creation], nextCursor: '1766224800000_abcdefghijkl' } })
  })
})
