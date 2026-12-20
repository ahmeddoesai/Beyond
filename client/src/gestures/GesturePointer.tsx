import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { Hand, Pause, Play, Square } from 'lucide-react'
import { track, type Status } from './track'
import './gestures.css'

interface Props {
  video: HTMLVideoElement
  lang: 'en' | 'ar'
  onError: (message: string) => void
  onStop: () => void
}

const labels = {
  en: {
    loading: 'Starting gestures…', search: 'Show an open hand', aim: 'Point at a control',
    select: 'Pinch to select', drag: 'Pinch to drag', release: 'Release to select',
    resize: 'Pinch to resize', resizing: 'Release to set size', moving: 'Release to drop', paused: 'Gestures paused', error: 'Gestures unavailable',
    pause: 'Pause gestures', resume: 'Resume gestures', stop: 'Stop gestures',
  },
  ar: {
    loading: 'جارٍ تشغيل الإيماءات…', search: 'أظهر كفك مفتوحة', aim: 'أشر إلى زر',
    select: 'اضمم إصبعيك للاختيار', drag: 'اضمم إصبعيك للسحب', release: 'افتح إصبعيك للاختيار',
    resize: 'اضمم لتغيير الحجم', resizing: 'افتح لتثبيت الحجم', moving: 'افتح إصبعيك للإفلات', paused: 'الإيماءات متوقفة مؤقتًا', error: 'الإيماءات غير متاحة',
    pause: 'إيقاف الإيماءات مؤقتًا', resume: 'استئناف الإيماءات', stop: 'إيقاف الإيماءات',
  },
}

export default function GesturePointer({ video, lang, onError, onStop }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [count, setCount] = useState(0)
  const cursor = useRef<HTMLDivElement>(null)
  const [status, setStatus] = useState<Status>('loading')
  const [paused, setPaused] = useState(false)
  const text = labels[lang]
  const error = useEffectEvent(() => {
    setStatus('error')
    onError(text.error)
  })

  useEffect(() => {
    if (!cursor.current || !canvas.current || paused) return
    setStatus('loading')
    try {
      return track(video, cursor.current, canvas.current, setStatus, setCount, () => error())
    } catch {
      error()
    }
  }, [video, paused])

  const toggle = paused ? text.resume : text.pause
  return (
    <>
      <canvas className="hand-overlay" aria-hidden="true" data-hand-count={count} ref={canvas}/>
      <div hidden aria-hidden ref={cursor} className="gesture-cursor" />
      <div className="gesture-bar" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
        <Hand size={17} aria-hidden />
        {count > 0 && <b className="hand-total">{count * 21} <span>{lang === 'ar' ? 'نقطة' : 'points'}</span></b>}
        <span role="status">{paused ? text.paused : text[status]}</span>
        {status !== 'error' && (
          <button type="button" title={toggle} aria-label={toggle} onClick={() => setPaused(!paused)}>
            {paused ? <Play size={15} aria-hidden /> : <Pause size={15} aria-hidden />}
          </button>
        )}
        <button type="button" data-gesture="" title={text.stop} aria-label={text.stop} onClick={onStop}>
          <Square size={14} fill="currentColor" aria-hidden />
        </button>
      </div>
    </>
  )
}
