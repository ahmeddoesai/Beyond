import {
  AiResponse, ApiError, API_PREFIX, ChatRequest, CreateRequest, SCHEMA_VERSION, TranscribeRequest, TranscribeResponse,
  UsageResponse, VisionRequest, type ErrorCode,
} from '@beyond/shared'
import type { Lang } from './types'

export type AiErrorCode = ErrorCode | 'network' | 'bad_response'

/** Every failure from this module. `cancelled` means the user (or Stop) aborted it: show nothing loud. */
export class AiError extends Error {
  constructor(readonly code: AiErrorCode, readonly retryable = false, detail: string = code) {
    super(detail)
    this.name = 'AiError'
  }
}

interface Schema<T> { safeParse(data: unknown): { success: true; data: T } | { success: false } }
type Envelope = 'requestId' | 'schemaVersion' | 'locale'

const TIMEOUT_MS = 90_000

/** Matches RequestId; getRandomValues also works outside secure contexts, unlike randomUUID. */
export function newRequestId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('')
}

const STATUS_CODES: Record<number, AiErrorCode> = { 400: 'invalid_input', 401: 'auth_required', 403: 'blocked_action', 408: 'timeout', 413: 'invalid_input', 429: 'quota_exceeded', 504: 'timeout' }

async function call<T>(path: string, schema: Schema<T>, signal: AbortSignal | undefined, body?: unknown): Promise<T> {
  const timeout = AbortSignal.timeout(TIMEOUT_MS)
  let response: Response
  try {
    response = await fetch(API_PREFIX + path, {
      method: body === undefined ? 'GET' : 'POST',
      credentials: 'same-origin',
      headers: body === undefined ? { accept: 'application/json' } : { accept: 'application/json', 'content-type': 'application/json' },
      body: body === undefined ? null : JSON.stringify(body),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    })
  } catch {
    if (signal?.aborted) throw new AiError('cancelled')
    throw timeout.aborted ? new AiError('timeout', true) : new AiError('network', true)
  }
  let json: unknown
  try { json = await response.json() } catch { json = undefined }
  if (signal?.aborted) throw new AiError('cancelled')
  if (!response.ok) {
    const problem = ApiError.safeParse(json)
    if (problem.success) throw new AiError(problem.data.error.code, problem.data.error.retryable, problem.data.error.message)
    throw new AiError(STATUS_CODES[response.status] ?? (response.status >= 500 ? 'provider_unavailable' : 'bad_response'), response.status >= 500)
  }
  const parsed = schema.safeParse(json)
  if (!parsed.success) throw new AiError('bad_response', true)
  return parsed.data
}

function post<B extends object, T>(path: string, request: Schema<B>, response: Schema<T>, lang: Lang, body: object, signal?: AbortSignal): Promise<T> {
  // Check locally first: the server rejects the same things, but this way nothing leaves the device.
  const checked = request.safeParse({ ...body, requestId: newRequestId(), schemaVersion: SCHEMA_VERSION, locale: lang })
  if (!checked.success) return Promise.reject(new AiError('invalid_input'))
  return call(path, response, signal, checked.data)
}

export const chat = (lang: Lang, body: Omit<ChatRequest, Envelope>, signal?: AbortSignal) =>
  post('/ai/chat', ChatRequest, AiResponse, lang, body, signal)
export const vision = (lang: Lang, body: Omit<VisionRequest, Envelope>, signal?: AbortSignal) =>
  post('/ai/vision', VisionRequest, AiResponse, lang, body, signal)
export const create = (lang: Lang, body: Omit<CreateRequest, Envelope>, signal?: AbortSignal) =>
  post('/ai/create', CreateRequest, AiResponse, lang, body, signal)
export const transcribe = (lang: Lang, body: Omit<TranscribeRequest, Envelope>, signal?: AbortSignal) =>
  post('/ai/transcribe', TranscribeRequest, TranscribeResponse, lang, body, signal)
export const usage = (signal?: AbortSignal) => call('/usage', UsageResponse, signal)

function when(resetsAt: string, lang: Lang): string {
  const date = new Date(resetsAt)
  const sameDay = date.toDateString() === new Date().toDateString()
  return date.toLocaleString(lang, sameDay ? { hour: 'numeric', minute: '2-digit' } : { weekday: 'long', hour: 'numeric', minute: '2-digit' })
}

/** A short, friendly, bilingual sentence for any error. `resetsAt` comes from the last /usage reply. */
export function errorMessage(error: unknown, lang: Lang, resetsAt?: string): string {
  const t = (en: string, ar: string) => lang === 'ar' ? ar : en
  const code: AiErrorCode = error instanceof AiError ? error.code : 'network'
  switch (code) {
    case 'quota_exceeded': return resetsAt
      ? t(`You’ve used all your AI credits for now. They refresh ${when(resetsAt, lang)}.`, `استهلكت كل رصيد الذكاء الاصطناعي حاليًا. يتجدّد الرصيد ${when(resetsAt, lang)}.`)
      : t('You’ve used all your AI credits for now. They refresh soon.', 'استهلكت كل رصيد الذكاء الاصطناعي حاليًا. سيتجدّد قريبًا.')
    case 'invalid_input': return t('That request was too long or not quite right. Try rephrasing it.', 'الطلب طويل جدًا أو غير صالح. جرّب صياغته بطريقة أخرى.')
    case 'auth_required': return t('Your session expired. Reload Beyond and try again.', 'انتهت جلستك. أعد تحميل Beyond وحاول مرة أخرى.')
    case 'provider_unavailable': return t('Beyond AI is busy right now. Try again in a moment.', 'Beyond AI مشغول الآن. حاول مرة أخرى بعد قليل.')
    case 'unsupported_device': return t('This isn’t supported on this device or browser yet.', 'هذه الميزة غير مدعومة على هذا الجهاز أو المتصفح بعد.')
    case 'timeout': return t('That took too long. Try a shorter request.', 'استغرق الأمر وقتًا طويلًا. جرّب طلبًا أقصر.')
    case 'cancelled': return t('Stopped.', 'تم الإيقاف.')
    case 'blocked_action': return t('That’s not something Beyond AI is allowed to do.', 'هذا الإجراء غير مسموح لـ Beyond AI.')
    case 'bad_response': return t('Beyond AI sent a reply it couldn’t read. Try again.', 'وصل ردّ غير مفهوم من Beyond AI. حاول مرة أخرى.')
    case 'network': return t('Can’t reach Beyond. Check your connection and try again.', 'تعذّر الوصول إلى Beyond. تحقّق من اتصالك وحاول مرة أخرى.')
  }
}
