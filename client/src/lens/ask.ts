import { AiResponse, API_PREFIX, ApiError, SCHEMA_VERSION, VisionRequest } from '@beyond/shared'
import type { Lang } from '../preferences'
import { labelFor } from './labels'

export type Image = { width: number; height: number; dataBase64: string }

export type Reply =
  | { ok: true; text: string; engine: string }
  | { ok: false; problem: 'credits' | 'unavailable' | 'offline' | 'failed'; retryable: boolean }

export const newRequestId = () => crypto.randomUUID()

/** `label` is the on-device COCO guess for an object; omit it to describe the whole scene. */
export function question(lang: Lang, label?: string): string {
  if (lang === 'ar') {
    return label
      ? `ما هذا؟ يرى الكاشف على الجهاز أنه «${labelFor(label, 'ar')}». اذكر ما هو في جملة، ثم معلومة مفيدة واحدة عنه. أجب باختصار.`
      : 'صف هذا المشهد في جملتين أو ثلاث، واذكر أي شيء لافت للنظر فيه.'
  }
  return label
    ? `What is this? The on-device detector thinks it is a ${label}. Say what it is in one sentence, then give one useful fact about it. Keep it short.`
    : 'Describe this scene in two or three sentences and point out anything interesting.'
}

export function visionRequest(lang: Lang, image: Image, requestId: string, label?: string): VisionRequest {
  return VisionRequest.parse({
    requestId,
    schemaVersion: SCHEMA_VERSION,
    locale: lang,
    mode: 'vision',
    question: question(lang, label),
    image: { mimeType: 'image/jpeg', ...image },
  })
}

/** Turn an HTTP status and parsed body into something the UI can show. Never trusts the body's shape. */
export function readReply(status: number, body: unknown, requestId: string): Reply {
  if (status >= 200 && status < 300) {
    const answer = AiResponse.safeParse(body)
    if (answer.success && answer.data.requestId === requestId && answer.data.text.trim()) {
      return { ok: true, text: answer.data.text.trim(), engine: answer.data.engine }
    }
    return { ok: false, problem: 'failed', retryable: true }
  }
  const error = ApiError.safeParse(body)
  if (!error.success) return { ok: false, problem: status >= 500 ? 'unavailable' : 'failed', retryable: status >= 500 }
  const { code, retryable } = error.data.error
  if (code === 'quota_exceeded') return { ok: false, problem: 'credits', retryable: false }
  if (code === 'provider_unavailable' || code === 'unsupported_device') return { ok: false, problem: 'unavailable', retryable }
  if (code === 'timeout') return { ok: false, problem: 'offline', retryable: true }
  return { ok: false, problem: 'failed', retryable }
}

export async function ask(request: VisionRequest, signal: AbortSignal): Promise<Reply> {
  let response: Response
  try {
    response = await fetch(`${API_PREFIX}/ai/vision`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(request),
      credentials: 'same-origin',
      signal,
    })
  } catch (error) {
    if (signal.aborted && signal.reason instanceof DOMException && signal.reason.name === 'AbortError') throw error
    return { ok: false, problem: 'offline', retryable: true }
  }
  const body: unknown = await response.json().catch(() => null)
  return readReply(response.status, body, request.requestId)
}

export function problemText(problem: Exclude<Reply, { ok: true }>['problem'], lang: Lang): string {
  const t = (en: string, ar: string) => lang === 'ar' ? ar : en
  switch (problem) {
    case 'credits': return t("You've used today's AI credits. Detection keeps working on your device.", 'استخدمت رصيد الذكاء الاصطناعي لليوم. يستمر التعرّف على الأشياء على جهازك.')
    case 'unavailable': return t('Beyond AI is unavailable right now. Detection still works on your device.', 'ذكاء Beyond غير متاح الآن. يستمر التعرّف على الأشياء على جهازك.')
    case 'offline': return t("Couldn't reach Beyond AI. Check your connection and try again.", 'تعذّر الوصول إلى ذكاء Beyond. تحقّق من اتصالك وحاول مجددًا.')
    case 'failed': return t('Beyond AI could not answer this time. Try again.', 'لم يتمكن ذكاء Beyond من الإجابة هذه المرة. حاول مجددًا.')
  }
}
