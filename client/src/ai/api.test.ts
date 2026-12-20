import { afterEach, describe, expect, it, vi } from 'vitest'
import { ChatRequest, TranscribeRequest } from '@beyond/shared'
import { AiError, chat, errorMessage, newRequestId, transcribe, usage, vision } from './api'

const reply = { requestId: 'reply_12345', schemaVersion: 1, text: 'Opening Notes.', engine: 'test-engine', actions: [{ id: 'a1', type: 'open_app', confirmationRequired: false, payload: { appId: 'notes' } }] }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

function mockFetch(...responses: (Response | Error)[]) {
  const fn = vi.fn(async (_url: string, init: RequestInit) => {
    const next = responses.shift() ?? new Error('no more responses')
    if (init.signal?.aborted) throw new DOMException('aborted', 'AbortError')
    if (next instanceof Error) throw next
    return next
  })
  vi.stubGlobal('fetch', fn)
  return fn
}
const bodyOf = (fn: ReturnType<typeof mockFetch>, call = 0) => JSON.parse(String(fn.mock.calls[call]![1].body)) as unknown

afterEach(() => vi.unstubAllGlobals())

describe('api', () => {
  it('makes request ids the server accepts', () => {
    const ids = new Set(Array.from({ length: 50 }, newRequestId))
    expect(ids.size).toBe(50)
    for (const id of ids) expect(id).toMatch(/^[a-zA-Z0-9_-]{8,64}$/)
  })

  it('sends a valid same-origin chat request and validates the reply', async () => {
    const fetch = mockFetch(json(reply))
    const result = await chat('ar', { mode: 'auto', messages: [{ role: 'user', content: '  افتح الملاحظات  ' }], context: { openApps: ['notes'] } })
    expect(fetch.mock.calls[0]![0]).toBe('/api/v1/ai/chat')
    expect(fetch.mock.calls[0]![1].method).toBe('POST')
    const sent = ChatRequest.parse(bodyOf(fetch))
    expect(sent).toMatchObject({ schemaVersion: 1, locale: 'ar', mode: 'auto', messages: [{ role: 'user', content: 'افتح الملاحظات' }] })
    expect(result.actions?.[0]?.type).toBe('open_app')
  })

  it('rejects invalid requests locally without calling the network', async () => {
    const fetch = mockFetch(json(reply))
    await expect(chat('en', { mode: 'auto', messages: [] })).rejects.toMatchObject({ code: 'invalid_input' })
    // Codec parameters are not allowed in the mime type.
    await expect(transcribe('en', { audio: { mimeType: 'audio/webm;codecs=opus' as 'audio/webm', dataBase64: 'A'.repeat(32) } })).rejects.toMatchObject({ code: 'invalid_input' })
    await expect(vision('en', { mode: 'vision', question: 'What is this?', image: { mimeType: 'image/jpeg', width: 4096, height: 10, dataBase64: 'AAAA' } })).rejects.toMatchObject({ code: 'invalid_input' })
    expect(fetch).not.toHaveBeenCalled()
  })

  it('sends a voice clip as a TranscribeRequest', async () => {
    const fetch = mockFetch(json({ requestId: 'reply_12345', schemaVersion: 1, text: 'hello', engine: 'whisper' }))
    const result = await transcribe('en', { audio: { mimeType: 'audio/webm', dataBase64: 'GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQRChYEC' } })
    expect(TranscribeRequest.safeParse(bodyOf(fetch)).success).toBe(true)
    expect(result.text).toBe('hello')
  })

  it('maps API errors, HTTP failures and bad replies to codes', async () => {
    mockFetch(
      json({ requestId: 'reply_12345', schemaVersion: 1, error: { code: 'quota_exceeded', message: 'Out of credits', retryable: false } }, 429),
      new Response('<html>Bad gateway</html>', { status: 502 }),
      json({ ...reply, actions: [{ id: 'x', type: 'run_shell', confirmationRequired: false, payload: {} }] }),
      new TypeError('Failed to fetch'),
    )
    const ask = () => chat('en', { mode: 'fast', messages: [{ role: 'user', content: 'hi' }] })
    await expect(ask()).rejects.toMatchObject({ code: 'quota_exceeded', retryable: false })
    await expect(ask()).rejects.toMatchObject({ code: 'provider_unavailable', retryable: true })
    await expect(ask()).rejects.toMatchObject({ code: 'bad_response' })
    await expect(ask()).rejects.toMatchObject({ code: 'network' })
  })

  it('reports a user abort as cancelled', async () => {
    mockFetch(json(reply))
    const controller = new AbortController()
    controller.abort()
    await expect(chat('en', { mode: 'auto', messages: [{ role: 'user', content: 'hi' }] }, controller.signal)).rejects.toMatchObject({ code: 'cancelled' })
  })

  it('validates usage', async () => {
    mockFetch(json({ schemaVersion: 1, aiEnabled: true, allowance: 50, used: 8, remaining: 42, resetsAt: '2026-12-21T00:00:00Z' }), json({ remaining: 'lots' }))
    expect((await usage()).remaining).toBe(42)
    await expect(usage()).rejects.toBeInstanceOf(AiError)
  })

  it('writes friendly messages in both languages, with the credit reset time', () => {
    const quota = new AiError('quota_exceeded')
    const resetsAt = new Date(Date.now() + 3_600_000).toISOString()
    expect(errorMessage(quota, 'en', resetsAt)).toMatch(/AI credits.*refresh/)
    expect(errorMessage(quota, 'en', resetsAt)).not.toMatch(/soon/)
    expect(errorMessage(quota, 'en')).toMatch(/soon/)
    expect(errorMessage(quota, 'ar', resetsAt)).toMatch(/رصيد/)
    expect(errorMessage(new AiError('provider_unavailable'), 'ar')).toMatch(/مشغول/)
    expect(errorMessage(new Error('boom'), 'en')).toMatch(/connection/)
  })
})
