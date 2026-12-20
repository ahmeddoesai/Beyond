import { AiResponse, SCHEMA_VERSION } from '@beyond/shared'
import { projectFromAnswer, type Project, type Output } from '../studio/content'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowUp, Camera, ImagePlus, RotateCcw, Square, X } from 'lucide-react'
import { askLocal, canUseAssistant, type Turn } from './availability'
import type { Lang } from '../preferences'
import './assistant.css'

const labels = {
  en: {
    title: 'What’s on your mind?', status: 'On device · English',
    privacy: 'Questions stay on this device. Only the image you choose goes to the local model when you send. Closing the window clears the chat.',
    thinking: 'Thinking…', attach: 'Choose an image', remove: 'Remove image', image: 'Image attached',
    ask: 'Ask in English', send: 'Send', stop: 'Stop', reset: 'Clear chat',
    invalid: 'Choose a PNG, JPEG or WebP image up to 5 MB and 12 megapixels.',
    timeout: 'The response timed out. Try a shorter question.', cancelled: 'Stopped.',
    unsupported: 'This browser can’t answer that locally. Check the language and image support.',
    format: 'Could not create a valid project. Try a simpler request.',
    error: 'No answer from this device. Try a shorter question or clear the chat.',
  },
  ar: {
    title: 'بماذا تفكر؟', status: 'على الجهاز · بالإنجليزية',
    privacy: 'تبقى الأسئلة على هذا الجهاز. إغلاق النافذة يمسح المحادثة.',
    thinking: 'أفكّر…', attach: 'اختر صورة', remove: 'إزالة الصورة', image: 'صورة مرفقة',
    ask: 'اسأل بالإنجليزية', send: 'إرسال', stop: 'إيقاف', reset: 'مسح المحادثة',
    invalid: 'اختر صورة PNG أو JPEG أو WebP بحجم أقصاه 5 ميغابايت ودقة 12 ميغابكسل.',
    timeout: 'انتهت مهلة الرد. جرّب سؤالاً أقصر.', cancelled: 'توقّف الرد.',
    unsupported: 'تعذّرت الإجابة محليًا. تحقق من دعم اللغة والصور في متصفحك.',
    format: 'تَعذّر إنشاء مشروع صالح. جرّب طلبًا أبسط.',
    error: 'تعذّر الحصول على إجابة على هذا الجهاز. جرّب سؤالاً أقصر أو امسح المحادثة.',
  },
}

type Notice = 'format' | 'invalid' | 'timeout' | 'cancelled' | 'unsupported' | 'error'
type Photo = { file: File; url: string; ready: boolean }

export default function Assistant({ lang, video, review }: { lang: Lang; video: HTMLVideoElement | null; review: (project:Project) => void }) {
  const text = labels[lang]
  const [history, setHistory] = useState<Turn[]>([])
  const [draft, setDraft] = useState('')
  const [vision, setVision] = useState(false)
  const [photo, setPhoto] = useState<Photo>()
  const [output, setOutput] = useState<Output>('text')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<Notice>()
  const active = useRef<AbortController | null>(null)
  const log = useRef<HTMLDivElement>(null)
  const picker = useRef<HTMLInputElement>(null)
  const question = draft.trim()
  const url = photo?.url
  const enabled = question.length > 0 && (!photo || photo.ready)

  useEffect(() => {
    let mounted = true
    void canUseAssistant(true).then(value => { if (mounted) setVision(value) })
    return () => {
      mounted = false
      active.current?.abort()
      active.current = null
    }
  }, [])
  useEffect(() => () => { if (url) URL.revokeObjectURL(url) }, [url])
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight
  }, [history, busy, notice])

  function select(file: File | undefined) {
    setNotice(undefined)
    if (!file) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5_000_000) {
      setNotice('invalid')
      setPhoto(undefined)
      return
    }
    setPhoto({ file, url: URL.createObjectURL(file), ready: false })
  }

  // Copy only the frame the user asks to preview. It stays in memory until
  // removed, sent to the installed model, or the chat is closed.
  function snapshot() {
    if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
      setNotice('invalid')
      return
    }
    const canvas = document.createElement('canvas')
    const scale = Math.min(1, 1600 / Math.max(video.videoWidth,video.videoHeight))
    canvas.width = Math.round(video.videoWidth * scale)
    canvas.height = Math.round(video.videoHeight * scale)
    const context = canvas.getContext('2d')
    if (!context) { setNotice('invalid'); return }
    context.drawImage(video, 0, 0, canvas.width, canvas.height)
    canvas.toBlob(blob => {
      if (!picker.current || active.current) return
      if (blob) select(new File([blob], 'snapshot.jpg', { type:'image/jpeg' }))
      else setNotice('invalid')
    }, 'image/jpeg', 0.9)
  }

  function stop(reason: 'cancelled' | 'timeout') {
    active.current?.abort()
    active.current = null
    setBusy(false)
    setNotice(reason)
  }

  async function send(event: FormEvent) {
    event.preventDefault()
    if (!enabled || active.current) return
    const controller = new AbortController()
    active.current = controller
    setBusy(true)
    setNotice(undefined)
    const timeout = window.setTimeout(() => stop('timeout'), 60_000)
    controller.signal.addEventListener('abort', () => clearTimeout(timeout), { once: true })
    try {
      const raw = await askLocal(question, photo?.file, history, controller.signal, output)
      const project = output === 'text' ? undefined : projectFromAnswer(output, raw)
      const response = AiResponse.parse({
        requestId:crypto.randomUUID(), schemaVersion:SCHEMA_VERSION, engine:'browser-local',
        text:project?.title ?? raw, artifacts:project ? [project] : [],
      })
      if (controller.signal.aborted) return
      setHistory([...history.slice(-15), { question, answer:response.text, project, hadImage: Boolean(photo) }])
      setPhoto(undefined)
      setDraft('')
    } catch (error) {
      if (controller.signal.aborted) return
      setNotice(error instanceof DOMException && error.name === 'NotSupportedError' ? 'unsupported' : output === 'text' ? 'error' : 'format')
    } finally {
      clearTimeout(timeout)
      if (active.current === controller) {
        active.current = null
        setBusy(false)
      }
    }
  }

  return (
    <div className="ba-chat" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      <div className="ba-status">
        <span className="ba-orb" data-busy={busy} aria-hidden="true" />
        <span role="status">{busy ? text.thinking : text.status}</span>
        {history.length > 0 && <button type="button" disabled={busy} title={text.reset}
          aria-label={text.reset} onClick={() => { setHistory([]); setNotice(undefined) }}>
          <RotateCcw size={16} />
        </button>}
      </div>
      <div ref={log} role="log" className="ba-log">
        {!history.length && !busy && (
          <div className="ba-welcome">
            <span className="ba-orb" aria-hidden="true" />
            <strong>{text.title}</strong>
            <span>{text.privacy}</span>
          </div>
        )}
        {history.map((turn, index) => (
          <div className="ba-turn" key={index}>
            <div className="ba-question">
              {turn.hadImage && <small>{text.image}</small>}
              <p dir="auto">{turn.question}</p>
            </div>
            <p dir="auto">{turn.answer}</p>
            {turn.project && <button className="ba-review" type="button" onClick={() => review(turn.project!)}>
              {lang === 'ar' ? 'مراجعة في الاستوديو' : 'Review in Studio'}
            </button>}
          </div>
        ))}
        {busy && <div className="ba-question"><p dir="auto">{question}</p></div>}
      </div>
      {notice && <div className="ba-notice" role="status">{text[notice]}</div>}
      {photo && (
        <div className="ba-file">
          <img key={photo.url} src={photo.url} alt="" onLoad={e => {
            const { naturalWidth, naturalHeight } = e.currentTarget
            if (naturalHeight * naturalWidth > 12_000_000) {
              setPhoto(undefined)
              setNotice('invalid')
            } else setPhoto({ ...photo, ready: true })
          }} onError={() => { setPhoto(undefined); setNotice('invalid') }} />
          <span dir="auto">{photo.file.name}</span>
          <button type="button" disabled={busy} aria-label={text.remove} title={text.remove}
            onClick={() => { setPhoto(undefined); setNotice(undefined) }}><X size={16} /></button>
        </div>
      )}
      <label className="ba-output">{lang === 'ar' ? 'نوع الرد' : 'Reply format'}
        <select value={output} disabled={busy} onChange={e => setOutput(e.target.value as Output)}>
          <option value="text">{lang === 'ar' ? 'نص' : 'Text'}</option>
          <option value="diagram">{lang === 'ar' ? 'مخطط' : 'Diagram'}</option>
          <option value="mini_app">{lang === 'ar' ? 'تطبيق مصغّر' : 'Mini-app'}</option>
        </select>
      </label>
      <form className="ba-compose" onSubmit={send}>
        {vision && <>
          {video && !photo && <button type="button" disabled={busy} onClick={snapshot}
            aria-label={lang === 'ar' ? 'التقاط صورة للمعاينة' : 'Take snapshot for preview'}
            title={lang === 'ar' ? 'التقاط صورة للمعاينة' : 'Take snapshot for preview'}><Camera size={19}/></button>}
          <input hidden ref={picker} type="file" accept="image/jpeg,image/png,image/webp" onChange={e => {
            select(e.target.files?.[0])
            e.target.value = ''
          }} />
          <button type="button" aria-label={text.attach} title={text.attach} disabled={busy}
            onClick={() => picker.current?.click()}><ImagePlus size={19} /></button>
        </>}
        <textarea aria-label={text.ask} dir="auto" placeholder={text.ask} maxLength={1600}
          rows={2} value={draft} readOnly={busy} onChange={e => { setDraft(e.target.value); setNotice(undefined) }}
          onKeyDown={e => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              e.currentTarget.form?.requestSubmit()
            }
          }} />
        {busy
          ? <button key="stop" className="ba-send" type="button" title={text.stop}
              aria-label={text.stop} onClick={() => stop('cancelled')}><Square size={14} fill="currentColor" /></button>
          : <button key="send" className="ba-send" type="submit" title={text.send}
              aria-label={text.send} disabled={!enabled}><ArrowUp size={20} /></button>}
      </form>
    </div>
  )
}
