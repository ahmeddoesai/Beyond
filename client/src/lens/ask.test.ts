import { describe, expect, it } from 'vitest'
import { RequestId, SCHEMA_VERSION } from '@beyond/shared'
import { newRequestId, problemText, question, readReply, visionRequest } from './ask'
import { COCO, labelFor } from './labels'

const image = { width: 64, height: 48, dataBase64: 'aGVsbG8=' }

describe('visionRequest', () => {
  it('builds a valid request in either language', () => {
    const id = newRequestId()
    expect(RequestId.safeParse(id).success).toBe(true)
    const en = visionRequest('en', image, id, 'cell phone')
    expect(en).toMatchObject({ requestId: id, schemaVersion: SCHEMA_VERSION, locale: 'en', mode: 'vision' })
    expect(en.image.mimeType).toBe('image/jpeg')
    expect(en.question).toContain('a cell phone')
    expect(visionRequest('ar', image, id, 'cell phone').question).toContain('«هاتف محمول»')
    const ar = visionRequest('ar', image, id)
    expect(ar.locale).toBe('ar')
    expect(ar.question).toBe(question('ar'))
  })

  it('rejects an image the API would reject', () => {
    expect(() => visionRequest('en', { ...image, width: 8 }, newRequestId())).toThrow()
    expect(() => visionRequest('en', { ...image, dataBase64: 'not base64!' }, newRequestId())).toThrow()
  })
})

describe('readReply', () => {
  const id = 'request_1234'
  const ok = { requestId: id, schemaVersion: SCHEMA_VERSION, text: ' A mug. ', engine: 'test' }
  const error = (code: string, retryable = false) => ({ requestId: id, schemaVersion: SCHEMA_VERSION, error: { code, message: 'x', retryable } })

  it('accepts a valid answer for this request only', () => {
    expect(readReply(200, ok, id)).toEqual({ ok: true, text: 'A mug.', engine: 'test' })
    expect(readReply(200, { ...ok, requestId: 'another_request' }, id).ok).toBe(false)
    expect(readReply(200, { ...ok, extra: 1 }, id).ok).toBe(false)
    expect(readReply(200, null, id).ok).toBe(false)
  })

  it('maps API errors to friendly problems', () => {
    expect(readReply(429, error('quota_exceeded'), id)).toMatchObject({ problem: 'credits', retryable: false })
    expect(readReply(503, error('provider_unavailable', true), id)).toMatchObject({ problem: 'unavailable', retryable: true })
    expect(readReply(504, error('timeout', true), id)).toMatchObject({ problem: 'offline' })
    expect(readReply(502, '<html>', id)).toMatchObject({ problem: 'unavailable', retryable: true })
    expect(readReply(400, error('invalid_input'), id)).toMatchObject({ problem: 'failed', retryable: false })
  })

  it('has text for every problem in both languages', () => {
    for (const problem of ['credits', 'unavailable', 'offline', 'failed'] as const) {
      expect(problemText(problem, 'en')).toMatch(/\w/)
      expect(problemText(problem, 'ar')).toMatch(/[\u0600-\u06FF]/)
    }
  })
})

describe('labels', () => {
  it('names all 80 COCO classes in both languages', () => {
    const entries = Object.entries(COCO)
    expect(entries).toHaveLength(80)
    for (const [key, [en, ar]] of entries) {
      expect(labelFor(key, 'en')).toBe(en)
      expect(ar).toMatch(/^[\u0600-\u06FF\s]+$/)
    }
    expect(labelFor('unknown thing', 'ar')).toBe('unknown thing')
  })
})
