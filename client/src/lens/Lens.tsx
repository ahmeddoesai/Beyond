import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { RotateCcw, ScanSearch, ShieldCheck, Sparkles, VideoOff, X } from 'lucide-react'
import type { Lang } from '../preferences'
import { ask, newRequestId, problemText, visionRequest, type Image, type Reply } from './ask'
import { cover, crop, fit, place, toView, visible, type Size } from './geometry'
import { labelFor } from './labels'
import type { Delegate, Result } from './object.worker'
import { confirmed, updateTracks, type Box, type Track } from './tracker'
import './lens.css'

type Focus = {
  key: number | 'scene'
  /** COCO category, or null for the whole scene. */
  label: string | null
  score: number
  box: Box | null
  thumb: string
  image: Image
  reply: Reply | null
}

const QUALITY = 0.85
const DETECT_WIDTH = 640

function base64(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).slice(String(reader.result).indexOf(',') + 1))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

// Arabic counted nouns agree with the number: one, a dual, 3-10 plural, 11+ singular accusative.
const arabicCount = (count: number) =>
  count === 1 ? 'شيء واحد' : count === 2 ? 'شيئان' : `${count} ${count > 10 ? 'شيئًا' : 'أشياء'}`

export function Lens({ lang, video }: { lang: Lang; video: HTMLVideoElement | null }) {
  const t = (en: string, ar: string) => lang === 'ar' ? ar : en
  const root = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const active = useRef(true)
  const pending = useRef<AbortController | null>(null)
  const capturing = useRef<Focus['key'] | null>(null)
  const [view, setView] = useState<Size>({ width: 0, height: 0 })
  const [onscreen, setOnscreen] = useState(true)
  const [hidden, setHidden] = useState(() => document.hidden)
  const [engine, setEngine] = useState<'loading' | 'ready' | 'error'>('loading')
  const [delegate, setDelegate] = useState('')
  const [seen, setSeen] = useState<{ tracks: Track[]; at: number }>({ tracks: [], at: 0 })
  const [focus, setFocus] = useState<Focus | null>(null)
  const live = Boolean(video) && onscreen && !hidden

  useEffect(() => { active.current = live }, [live])

  useEffect(() => {
    const element = root.current
    if (!element) return
    const resize = new ResizeObserver(([entry]) => {
      if (entry) setView({ width: entry.contentRect.width, height: entry.contentRect.height })
    })
    const intersect = new IntersectionObserver(([entry]) => setOnscreen(Boolean(entry?.isIntersecting)))
    const visibility = () => setHidden(document.hidden)
    resize.observe(element)
    intersect.observe(element)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      resize.disconnect()
      intersect.disconnect()
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [])

  // Passthrough: draw the camera mirrored and cover-fitted, only while visible.
  useEffect(() => {
    const element = canvas.current
    const context = element?.getContext('2d', { alpha: false })
    if (!video || !live || !element || !context) return
    let frame = 0
    const draw = () => {
      frame = requestAnimationFrame(draw)
      if (video.readyState < 2 || !video.videoWidth) return
      const ratio = Math.min(2, window.devicePixelRatio || 1)
      const width = Math.round(element.clientWidth * ratio)
      const height = Math.round(element.clientHeight * ratio)
      if (!width || !height) return
      if (element.width !== width || element.height !== height) {
        element.width = width
        element.height = height
      }
      const { scale, dx, dy } = cover({ width: video.videoWidth, height: video.videoHeight }, { width, height })
      context.setTransform(-1, 0, 0, 1, width, 0)
      context.drawImage(video, dx, dy, video.videoWidth * scale, video.videoHeight * scale)
    }
    draw()
    return () => cancelAnimationFrame(frame)
  }, [video, live])

  // Detection: one bitmap in flight, about 10 fps, slower when the device is slow.
  useEffect(() => {
    if (!video) return
    setEngine('loading')
    let worker: Worker | null = null
    let delegate: Delegate = 'GPU'
    let ready = false
    let stopped = false
    let busy = false
    let timer = 0
    let startup = 0
    let sent = 0
    let cost = 60
    let previous = -1
    let ids = 0
    let tracks: Track[] = []

    function spawn(next: Delegate) {
      worker?.terminate()
      clearTimeout(timer)
      clearTimeout(startup)
      startup = window.setTimeout(fail, 45000)
      delegate = next
      ready = busy = false
      const current = new Worker(new URL('./object.worker.ts', import.meta.url), { type: 'module' })
      current.onerror = fail
      current.onmessageerror = fail
      current.onmessage = (event: MessageEvent<Result>) => { if (current === worker) receive(event.data) }
      current.postMessage({ delegate })
      worker = current
    }
    function stop() {
      stopped = true
      clearTimeout(timer)
      clearTimeout(startup)
      worker?.terminate()
    }
    function fail() {
      if (stopped) return
      stop()
      setEngine('error')
    }
    const later = (wait: number) => { if (!stopped) timer = window.setTimeout(tick, wait) }

    async function tick() {
      if (stopped || busy || !ready || !worker) return
      if (!active.current || video!.paused || video!.readyState < 2 || !video!.videoWidth || video!.currentTime === previous) {
        return later(120)
      }
      const target = worker
      previous = video!.currentTime
      busy = true
      sent = performance.now()
      const scale = Math.min(1, DETECT_WIDTH / video!.videoWidth)
      try {
        const frame = await createImageBitmap(video!, {
          resizeWidth: Math.round(video!.videoWidth * scale), resizeHeight: Math.round(video!.videoHeight * scale),
        })
        if (stopped || target !== worker) return frame.close()
        target.postMessage({ frame, time: sent }, [frame])
      } catch {
        // The video changed size or stalled between checks. Try the next frame.
        busy = false
        later(120)
      }
    }

    function receive(data: Result) {
      if (stopped) return
      if (data.type === 'error') return fail()
      if (data.type === 'fallback') return delegate === 'GPU' ? spawn('CPU') : fail()
      if (data.type === 'ready') {
        clearTimeout(startup)
        ready = true
        setDelegate(delegate)
        setEngine('ready')
        return void tick()
      }
      busy = false
      const now = performance.now()
      cost = cost * 0.7 + (now - data.time) * 0.3
      tracks = updateTracks(tracks, data.found.map(({ label, score, x, y, w, h }) => ({
        label, score, box: { x: x / data.width, y: y / data.height, w: w / data.width, h: h / data.height },
      })), now, () => ++ids)
      setSeen({ tracks, at: now })
      later(Math.max(0, Math.min(1000, Math.max(100, cost * 1.6)) - (now - sent)))
    }

    spawn('GPU')
    return () => {
      stop()
      setSeen({ tracks: [], at: 0 })
    }
  }, [video])

  // Revoke each crop thumbnail once it is no longer shown.
  const thumb = focus?.thumb
  useEffect(() => () => { if (thumb) URL.revokeObjectURL(thumb) }, [thumb])

  // A new question replaces an old one; leaving the Lens cancels it.
  useEffect(() => () => pending.current?.abort(), [])
  useEffect(() => {
    if (video) return
    pending.current?.abort()
    setFocus(null)
  }, [video])

  async function send(next: Focus) {
    pending.current?.abort()
    const controller = new AbortController()
    pending.current = controller
    setFocus({ ...next, reply: null })
    let reply: Reply
    try {
      const request = visionRequest(lang, next.image, newRequestId(), next.label ?? undefined)
      reply = await ask(request, AbortSignal.any([controller.signal, AbortSignal.timeout(30000)]))
    } catch {
      reply = { ok: false, problem: 'failed', retryable: false }
    }
    if (!controller.signal.aborted) setFocus(current => current?.key === next.key ? { ...current, reply } : current)
  }

  async function select(track: Track | null) {
    if (!video || video.readyState < 2 || !video.videoWidth) return
    const key = track ? track.id : 'scene'
    // Do not spend credits twice on the same object; the scene can be asked again once answered.
    if (capturing.current === key || (focus?.key === key && (!focus.reply || (track && focus.reply.ok)))) return
    capturing.current = key
    try {
      const image = await capture(video, track)
      if (image) void send({ key, label: track?.label ?? null, score: track?.score ?? 0, box: track?.box ?? null, reply: null, ...image })
    } finally {
      capturing.current = null
    }
  }

  async function capture(video: HTMLVideoElement, track: Track | null) {
    const frame = { width: video.videoWidth, height: video.videoHeight }
    const area = track ? crop(track.box, frame) : crop(visible(frame, view.width ? view : frame), frame, 0)
    const sheet = document.createElement('canvas')
    sheet.width = area.width
    sheet.height = area.height
    const context = sheet.getContext('2d')
    if (!context) return null
    context.drawImage(video, area.sx, area.sy, area.sw, area.sh, 0, 0, area.width, area.height)
    const blob = await new Promise<Blob | null>(done => sheet.toBlob(done, 'image/jpeg', QUALITY))
    if (!blob) return null
    return { image: { width: area.width, height: area.height, dataBase64: await base64(blob) }, thumb: URL.createObjectURL(blob) }
  }

  function close() {
    pending.current?.abort()
    setFocus(null)
  }

  const frame = video?.videoWidth ? { width: video.videoWidth, height: video.videoHeight } : null
  const shown = seen.tracks.filter(confirmed)
  const count = shown.filter(track => track.seen === seen.at).length
  const cardWidth = Math.max(0, Math.min(320, view.width - 24))
  const anchor = focus?.box && frame
    ? fit(toView(seen.tracks.find(track => track.id === focus.key)?.box ?? focus.box, frame, view), view)
    : null
  const spot = anchor ? place(anchor, view, cardWidth) : { left: (view.width - cardWidth) / 2, bottom: 12, maxHeight: Math.max(120, view.height - 84) }
  const title = focus?.label ? labelFor(focus.label, lang) : t('This scene', 'هذا المشهد')

  let hint = ''
  if (engine === 'loading') hint = t('Starting on-device detection…', 'جارٍ تشغيل التعرّف على الجهاز…')
  else if (engine === 'error') hint = t("Object detection isn't available on this device. You can still describe the scene.", 'التعرّف على الأشياء غير متاح على هذا الجهاز. لا يزال بإمكانك وصف المشهد.')
  else if (!count) hint = t('Point the camera at everyday things: a cup, a phone, a book.', 'وجّه الكاميرا نحو أشياء يومية: كوب، هاتف، كتاب.')
  else if (!focus) hint = t('Select an object to send a crop to Beyond AI', 'اختر جسمًا لإرسال جزء من الصورة إلى ذكاء بيوند')

  return (
    <div ref={root} className="lens" dir={lang === 'ar' ? 'rtl' : 'ltr'} data-engine={engine} data-delegate={delegate || undefined}
      onKeyDown={event => { if (event.key === 'Escape' && focus) { event.stopPropagation(); close() } }}>
      <canvas ref={canvas} className="lens-video" hidden={!video} aria-hidden="true" />
      {!video ? (
        <div className="lens-off">
          <div className="lens-off-card">
            <span className="lens-off-icon"><VideoOff size={26} /></span>
            <h2>{t('Your camera is off', 'الكاميرا متوقفة')}</h2>
            <p>{t('Turn on your camera to start. Lens spots everyday objects right on this device, and you can pinch one to ask Beyond AI about it.',
              'شغّل الكاميرا للبدء. تتعرّف العدسة على الأشياء من حولك على جهازك مباشرة، ويمكنك قرص أي منها لتسأل ذكاء Beyond عنه.')}</p>
            <span className="lens-badge"><ShieldCheck size={14} />{t('Detection runs on this device', 'يعمل التعرّف على جهازك')}</span>
          </div>
        </div>
      ) : <>
        <div className="lens-shade" aria-hidden="true" />
        {frame && view.width > 0 && shown.map(track => {
          const box = fit(toView(track.box, frame, view), view)
          if (!box) return null
          const name = labelFor(track.label, lang)
          const percent = Math.round(track.score * 100)
          return (
            <button key={track.id} type="button" className="lens-box" data-gesture
              data-fading={track.seen !== seen.at || undefined} data-selected={focus?.key === track.id || undefined}
              style={{
                transform: `translate3d(${box.x}px, ${box.y}px, 0)`, width: box.w, height: box.h,
                zIndex: 10 + Math.round((1 - track.box.w * track.box.h) * 100),
                // Keep the label clear of the toolbar.
                '--tag-drop': `${Math.max(0, 52 - box.y)}px`,
              } as CSSProperties}
              aria-label={t(`${name}, ${percent}% sure. Ask Beyond AI about it`, `${name}، بثقة ${percent}٪. اسأل ذكاء Beyond عنه`)}
              onClick={() => void select(track)}>
              <span className="lens-tag" aria-hidden="true">{name}<small>{percent}%</small></span>
            </button>
          )
        })}
        <div className="lens-bar">
          <span className="lens-badge" title={t('Selecting an object sends a crop to Beyond AI. Sending a scene shares one image of the entire view.', 'يرسل اختيار جسم جزءًا من الصورة إلى ذكاء بيوند. يرسل اختيار المشهد صورة كاملة واحدة.')}>
            <ShieldCheck size={14} />{t('On-device', 'على الجهاز')}
            {engine === 'ready' && <span className="lens-count">{count ? t(`${count} found`, arabicCount(count)) : t('Looking', 'يبحث')}</span>}
          </span>
          <button type="button" className="lens-scene" data-gesture onClick={() => void select(null)} disabled={!frame}>
            <ScanSearch size={17} />{t('Send scene to AI', 'أرسل المشهد للذكاء')}
          </button>
        </div>
        {hint && !focus && <p className="lens-hint" data-tone={engine === 'error' ? 'warn' : undefined}>{hint}</p>}
        {focus && (
          <section className="lens-card" aria-label={title} style={{
            left: spot.left, top: spot.top, bottom: spot.bottom, width: cardWidth, maxHeight: spot.maxHeight,
          }}>
            <header>
              <img src={focus.thumb} alt={t('What was sent', 'ما تم إرساله')} width={focus.image.width} height={focus.image.height} />
              <div>
                <h3>{title}</h3>
                <p>{focus.label ? t(`${Math.round(focus.score * 100)}% on-device match`, `تطابق ${Math.round(focus.score * 100)}٪ على الجهاز`) : t('What you see now', 'ما تراه الآن')}</p>
              </div>
              <button type="button" className="lens-close" data-gesture onClick={close} aria-label={t('Close answer', 'إغلاق الإجابة')}><X size={18} /></button>
            </header>
            <div className="lens-answer" aria-live="polite" aria-busy={!focus.reply}>
              {!focus.reply ? <>
                <span className="lens-thinking"><Sparkles size={15} />{t('Asking Beyond AI…', 'جارٍ سؤال ذكاء Beyond…')}</span>
                <span className="lens-line" /><span className="lens-line short" />
              </> : focus.reply.ok ? <p>{focus.reply.text}</p> : <>
                <p className="lens-problem">{problemText(focus.reply.problem, lang)}</p>
                {focus.reply.retryable && <button type="button" className="lens-retry" data-gesture onClick={() => void send(focus)}>
                  <RotateCcw size={15} />{t('Try again', 'حاول مجددًا')}
                </button>}
              </>}
            </div>
            <footer>
              {focus.reply?.ok && <span>{t(`Answered by ${focus.reply.engine}`, `أجاب: ${focus.reply.engine}`)} · </span>}
              {focus.label ? t('Only this crop left your device.', 'لم يغادر جهازك إلا هذا الجزء.') : t('Only this view left your device.', 'لم يغادر جهازك إلا هذا المشهد.')}
            </footer>
          </section>
        )}
      </>}
    </div>
  )
}
