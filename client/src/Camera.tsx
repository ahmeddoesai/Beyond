import { useCallback, useEffect, useRef, useState, lazy, Suspense } from 'react'
import { Hand, Video, VideoOff, X, ShieldCheck } from 'lucide-react'
import { Modal } from './Controls'
import type { Lang } from './preferences'
import type { Command } from './silent/match'

const Silent = lazy(() => import('./silent/Silent'))

const GesturePointer = lazy(() => import('./gestures/GesturePointer'))

interface Props {
  lang: Lang
  onVideo: (source: HTMLVideoElement | null) => void
  startRequested: boolean
  open: (command: Command) => void
}

export function Camera({ lang, onVideo, startRequested, open }: Props) {
  const [state, setState] = useState<'off'|'consent'|'pending'|'live'>('off')
  const [gestures, setGestures] = useState(false)
  const [problem, setProblem] = useState('')
  const stream = useRef<MediaStream | null>(null)
  const video = useRef<HTMLVideoElement>(null)
  const permission = useRef(0)
  const t = (en: string, ar: string) => lang === 'en' ? en : ar

  const release = useCallback(() => {
    ++permission.current
    stream.current?.getTracks().forEach(track => track.stop())
    stream.current = null
    if (video.current) video.current.srcObject = null
    onVideo(null)
  }, [onVideo])

  const stop = useCallback(() => {
    release()
    setGestures(false)
    setState('off')
  }, [release])

  useEffect(() => {
    const hide = () => { if (document.hidden) stop() }
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('pagehide', stop)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      window.removeEventListener('pagehide', stop)
      release()
    }
  }, [release, stop])

  useEffect(() => {
    if (!problem) return
    const timer = window.setTimeout(() => setProblem(''), 6500)
    return () => clearTimeout(timer)
  }, [problem])

  async function enable() {
    if (document.hidden) return
    setState('pending')
    const id = ++permission.current
    try {
      const source = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      })
      if (id !== permission.current || !video.current || document.hidden) {
        source.getTracks().forEach(track => track.stop())
        return
      }
      stream.current = source
      for (const track of source.getTracks()) {
        track.onended = () => { if (permission.current === id) stop() }
      }
      video.current.srcObject = source
      await video.current.play()
      if (id === permission.current) {
        setState('live')
        setGestures(true)
        onVideo(video.current)
      }
    } catch (error) {
      if (id !== permission.current) return
      stop()
      setProblem(error instanceof DOMException && error.name === 'NotAllowedError'
        ? t('Camera access denied. You can keep using the workspace.', 'لم يُسمح بالكاميرا. يمكنك متابعة استخدام مساحة العمل.')
        : t('Camera unavailable. You can still use the workspace.', 'الكاميرا غير متاحة. يمكنك متابعة استخدام مساحة العمل.'))
    }
  }
  // Only a user click on the landing page sets this flag. A reload or
  // history navigation must never request capture on its own.
  useEffect(() => {
    if (!startRequested) return
    const id = window.setTimeout(() => void enable(), 0)
    return () => clearTimeout(id)
  }, [startRequested])

  const live = state === 'live'
  const pending = state === 'pending'
  const label = live ? t('Stop camera', 'إيقاف الكاميرا') : pending ? t('Cancel camera', 'إلغاء الكاميرا') : t('Camera off', 'الكاميرا متوقفة')
  const gestureLabel = gestures ? t('Stop hand tracking', 'إيقاف تتبع اليدين') : t('Enable gestures', 'تفعيل الإيماءات')
  return <>
    <video ref={video} className="webcam" hidden={!live} playsInline muted aria-hidden="true" />
    {live && video.current && <Suspense fallback={null}>
      <Silent lang={lang} video={video.current} open={open}/>
    </Suspense>}
    {live && <button className="desk-trigger panel" aria-label={gestureLabel} title={gestureLabel} aria-pressed={gestures} onClick={() => setGestures(!gestures)}>
      <Hand size={17}/><span>{gestureLabel}</span>
    </button>}
    <button className={'desk-trigger panel ' + (live ? 'live' : '')} aria-label={label} title={label}
      onClick={() => {
        setProblem('')
        if (live || pending) stop()
        else setState('consent')
      }}>
      {live || pending ? <Video size={17}/> : <VideoOff size={17}/>}
      <span>{label}</span>{(live || pending) && <X size={14}/>}
    </button>
    {state === 'consent' && <Modal lang={lang} label={t('Private camera', 'كاميرا خاصة')} close={stop}>
      <ShieldCheck size={38}/>
      <h2>{t('Use your camera?', 'هل تريد تشغيل الكاميرا؟')}</h2>
      <p>{t('Beyond uses a live mirror view and tracks both hands. You can train silent mouth shortcuts separately. The microphone stays off.', 'تعرض الكاميرا صورتك كالمرآة وتتبع يديك. يمكنك تدريب اختصارات الشفاه بشكل منفصل. يبقى الميكروفون متوقفًا.')}</p>
      <p>{t('Video stays on your device. Nothing is recorded. Switching tabs or leaving the workspace stops the camera.', 'يبقى الفيديو على جهازك دون تسجيل. تتوقف الكاميرا عند مغادرة مساحة العمل أو الانتقال إلى علامة تبويب أخرى.')}</p>
      <div className="consent-buttons">
        <button className="primary compact" onClick={enable}>{t('Turn on camera','تشغيل الكاميرا')}</button>
        <button className="plain" onClick={stop}>{t('Keep it off','إبقاء الكاميرا متوقفة')}</button>
      </div>
    </Modal>}
    {problem && <div className="toast camera-error" role="status">{problem}<button onClick={() => setProblem('')} aria-label={t('Dismiss','إخفاء')}><X size={16}/></button></div>}
    {live && gestures && video.current && <Suspense fallback={null}><GesturePointer lang={lang} video={video.current} onError={message => { setGestures(false); setProblem(message) }} onStop={() => setGestures(false)} /></Suspense>}
  </>
}
