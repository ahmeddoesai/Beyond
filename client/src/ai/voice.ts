import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { MAX_AUDIO_BYTES, type TranscribeRequest } from '@beyond/shared'
import { AiError, errorMessage, transcribe } from './api'
import type { Lang } from './types'

export const MAX_RECORD_MS = 30_000
const HOLD_MS = 350

type Clip = TranscribeRequest['audio']
const CONTAINERS = ['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/wav', 'audio/mpeg'] as const
const isContainer = (type: string): type is Clip['mimeType'] => (CONTAINERS as readonly string[]).includes(type)

export class VoiceError extends Error {
  constructor(readonly code: 'denied' | 'no_mic' | 'unsupported' | 'too_large') { super(code); this.name = 'VoiceError' }
}

export interface Recording {
  stop(): void
  cancel(): void
  /** The clip once recording ends (stop, or the 30 s limit); null if cancelled or too short to mean anything. */
  result: Promise<Clip | null>
}

function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => { const url = String(reader.result); resolve(url.slice(url.indexOf(',') + 1)) }
    reader.onerror = () => reject(new VoiceError('unsupported'))
    reader.readAsDataURL(blob)
  })
}

/** Record from the microphone. The stream is released the moment recording ends. */
export async function startRecording(onLevel: (level: number) => void, signal: AbortSignal): Promise<Recording | null> {
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') throw new VoiceError('unsupported')
  let stream: MediaStream
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
  } catch (error) {
    const name = error instanceof DOMException ? error.name : ''
    throw new VoiceError(name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : name === 'NotFoundError' ? 'no_mic' : 'unsupported')
  }
  // A browser permission prompt may resolve after the user has left or cancelled.
  if (signal.aborted || document.hidden) {
    stream.getTracks().forEach(track => track.stop())
    return null
  }
  const type = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/ogg', 'audio/mp4'].find(t => MediaRecorder.isTypeSupported(t))
  let recorder: MediaRecorder
  try { recorder = new MediaRecorder(stream, type ? { mimeType: type } : {}) }
  catch { stream.getTracks().forEach(track => track.stop()); throw new VoiceError('unsupported') }

  let audio: AudioContext | undefined
  let frame = 0
  try {
    audio = new AudioContext()
    const analyser = audio.createAnalyser()
    analyser.fftSize = 512
    audio.createMediaStreamSource(stream).connect(analyser)
    const samples = new Uint8Array(analyser.fftSize)
    const tick = () => {
      analyser.getByteTimeDomainData(samples)
      let sum = 0
      for (const v of samples) sum += ((v - 128) / 128) ** 2
      onLevel(Math.min(1, Math.sqrt(sum / samples.length) * 4))
      frame = requestAnimationFrame(tick)
    }
    tick()
  } catch { /* the meter is a nicety; recording still works */ }

  const chunks: Blob[] = []
  const started = performance.now()
  let cancelled = false
  const limit = setTimeout(() => { if (recorder.state !== 'inactive') recorder.stop() }, MAX_RECORD_MS)
  const release = () => {
    clearTimeout(limit)
    cancelAnimationFrame(frame)
    stream.getTracks().forEach(track => track.stop())
    void audio?.close().catch(() => undefined)
    onLevel(0)
  }
  const result = new Promise<Clip | null>((resolve, reject) => {
    recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data) }
    recorder.onerror = () => { release(); reject(new VoiceError('unsupported')) }
    recorder.onstop = () => {
      release()
      const mimeType = (recorder.mimeType || type || 'audio/webm').split(';')[0]!.trim()
      if (cancelled || performance.now() - started < 400 || chunks.length === 0) return resolve(null)
      const blob = new Blob(chunks, { type: mimeType })
      if (blob.size > MAX_AUDIO_BYTES) return reject(new VoiceError('too_large'))
      if (!isContainer(mimeType)) return reject(new VoiceError('unsupported'))
      toBase64(blob).then(dataBase64 => resolve({ mimeType, dataBase64 }), reject)
    }
  })
  try { recorder.start() }
  catch { release(); throw new VoiceError('unsupported') }
  return {
    result,
    stop: () => { if (recorder.state !== 'inactive') recorder.stop() },
    cancel: () => { cancelled = true; if (recorder.state !== 'inactive') recorder.stop(); release() },
  }
}

export function voiceErrorMessage(error: unknown, lang: Lang): string {
  const t = (en: string, ar: string) => lang === 'ar' ? ar : en
  if (error instanceof AiError) return errorMessage(error, lang)
  switch (error instanceof VoiceError ? error.code : 'unsupported') {
    case 'denied': return t('Microphone access is blocked. Allow it in your browser’s site settings, then try again.', 'الوصول إلى الميكروفون محظور. اسمح به من إعدادات الموقع في المتصفح ثم حاول مجددًا.')
    case 'no_mic': return t('No microphone found. Plug one in or type instead.', 'لم يُعثر على ميكروفون. وصّل واحدًا أو اكتب بدلًا من ذلك.')
    case 'too_large': return t('That recording was too long. Try a shorter one.', 'التسجيل طويل جدًا. جرّب تسجيلًا أقصر.')
    default: return t('Voice input isn’t available in this browser. You can type instead.', 'الإدخال الصوتي غير متاح في هذا المتصفح. يمكنك الكتابة بدلًا من ذلك.')
  }
}

export const missedMessage = (lang: Lang) => lang === 'ar' ? 'لم أسمع شيئًا. حاول مرة أخرى.' : 'I didn’t catch that. Try again.'

export type VoiceState = 'idle' | 'starting' | 'recording' | 'transcribing'

/**
 * Push-to-talk: hold the mic (or Space) to talk and send on release; a quick tap starts a
 * recording that a second tap ends, leaving the words in the composer to edit.
 */
export function usePushToTalk(active: boolean, lang: Lang, onText: (text: string, send: boolean) => void, onError: (message: string) => void) {
  const [state, setState] = useState<VoiceState>('idle')
  const [left, setLeft] = useState(MAX_RECORD_MS / 1000)
  const meter = useRef<HTMLButtonElement | null>(null)
  const recording = useRef<Recording | null>(null)
  const session = useRef<AbortController | null>(null)
  const holding = useRef(false)
  const pressedAt = useRef(0)
  const send = useRef(false)
  const latest = useRef({ lang, onText, onError })
  latest.current = { lang, onText, onError }

  function cancel() {
    session.current?.abort()
    recording.current?.cancel()
    session.current = null
    recording.current = null
    holding.current = false
    setState('idle')
  }

  useEffect(() => {
    if (!active) return
    const hide = () => { if (document.hidden) cancel() }
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('pagehide', cancel)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      window.removeEventListener('pagehide', cancel)
      cancel()
    }
  }, [active])
  useEffect(() => {
    if (state !== 'recording') return
    const start = Date.now()
    const id = setInterval(() => setLeft(Math.max(0, Math.ceil((MAX_RECORD_MS - (Date.now() - start)) / 1000))), 250)
    return () => { clearInterval(id); setLeft(MAX_RECORD_MS / 1000) }
  }, [state])

  async function begin() {
    const controller = new AbortController()
    session.current = controller
    send.current = false
    setState('starting')
    try {
      const rec = await startRecording(level => meter.current?.style.setProperty('--level', level.toFixed(3)), controller.signal)
      if (!rec) return
      recording.current = rec
      setState('recording')
      const clip = await rec.result
      if (!clip || controller.signal.aborted) return
      recording.current = null
      setState('transcribing')
      const auto = send.current || holding.current
      const { text } = await transcribe(latest.current.lang, { audio: clip }, controller.signal)
      if (controller.signal.aborted) return
      if (text.trim()) latest.current.onText(text.trim(), auto)
      else latest.current.onError(missedMessage(latest.current.lang))
    } catch (error) {
      if (!controller.signal.aborted) latest.current.onError(voiceErrorMessage(error, latest.current.lang))
    } finally {
      if (session.current === controller) {
        recording.current = null
        session.current = null
        holding.current = false
        setState('idle')
      }
    }
  }

  function finish(autoSend: boolean) {
    send.current = autoSend
    holding.current = false
    if (recording.current) recording.current.stop()
    else cancel()
  }

  function press() {
    if (!active) return
    pressedAt.current = Date.now()
    if (session.current) { finish(false); return }
    holding.current = true
    void begin()
  }
  function release() {
    if (!holding.current) return
    holding.current = false
    // Held long enough: that was push-to-talk, so send. Otherwise keep listening until the next tap.
    if (Date.now() - pressedAt.current >= HOLD_MS) finish(true)
  }
  const typing = (target: EventTarget) => target instanceof HTMLElement && target.closest('input, textarea, select, button, [contenteditable="true"]') !== null

  return {
    state, left, meter,
    cancel,
    /** Spread on the mic button. The hand engine sends pointer events to it because of `data-grab`. */
    button: {
      'data-grab': '',
      onPointerDown(e: PointerEvent<HTMLElement>) {
        if (e.button !== 0) return
        try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* synthetic hand pointers can't be captured */ }
        press()
      },
      onPointerUp: release,
      onPointerCancel: cancel,
      // Keyboard activation (Enter/Space on the focused button) arrives as a click with detail 0.
      onClick(e: { detail: number }) { if (e.detail === 0) { press(); holding.current = false } },
    },
    /** Spread on the app root: hold Space anywhere but a text field or button to talk. */
    keys: {
      onKeyDown(e: KeyboardEvent) {
        if (e.key !== ' ' || e.repeat || typing(e.target)) return
        e.preventDefault()
        press()
      },
      onKeyUp(e: KeyboardEvent) {
        if (e.key !== ' ' || typing(e.target)) return
        e.preventDefault()
        release()
      },
    },
  }
}

const plain = (text: string) => text.replace(/[*_#`>~|]+/g, ' ').replace(/\s+/g, ' ').trim()

/** Read a reply aloud in the UI language; long replies are cut at a sentence end. */
export function speak(text: string, lang: Lang): void {
  if (!('speechSynthesis' in window)) return
  speechSynthesis.cancel()
  const clean = plain(text)
  const short = clean.length <= 420 ? clean : (clean.slice(0, 420).match(/^[\s\S]*[.!?؟。]/)?.[0] ?? clean.slice(0, 420))
  if (!short) return
  const utterance = new SpeechSynthesisUtterance(short)
  utterance.lang = lang === 'ar' ? 'ar-SA' : 'en-US'
  const voice = speechSynthesis.getVoices().find(v => v.lang.toLowerCase().startsWith(lang))
  if (voice) utterance.voice = voice
  speechSynthesis.speak(utterance)
}

export function stopSpeaking(): void {
  if ('speechSynthesis' in window) speechSynthesis.cancel()
}
