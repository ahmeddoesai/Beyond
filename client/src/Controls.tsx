import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check, ChevronDown, Globe2, Maximize, Minimize, X } from 'lucide-react'
import type { Lang } from './preferences'

export function Brand() {
  return <span className="brand" dir="ltr"><img src="/beyond.svg" alt="" />Beyond</span>
}

export function Fullscreen({ lang }: { lang: Lang }) {
  const [active, setActive] = useState(!!document.fullscreenElement)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const update = () => setActive(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', update)
    return () => document.removeEventListener('fullscreenchange', update)
  }, [])
  if (!document.fullscreenEnabled) return null
  const label = lang === 'ar' ? (active ? 'مغادرة ملء الشاشة' : 'ملء الشاشة') : (active ? 'Exit fullscreen' : 'Fullscreen')
  return <button type="button" className="round fullscreen" aria-label={label} title={label} onClick={async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch { setFailed(true); window.setTimeout(() => setFailed(false), 3000) }
  }}>
    {active ? <Minimize size={18}/> : <Maximize size={18}/>}
    {failed && <span role="status" className="toast">{lang === 'ar' ? 'تعذر ملء الشاشة' : 'Fullscreen unavailable'}</span>}
  </button>
}

export function Language({ lang, change }: { lang: Lang; change: (value: Lang) => void }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const label = lang === 'ar' ? 'اللغة' : 'Language'
  useEffect(() => {
    if (!open) return
    const dismiss = (event: Event) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', dismiss)
    return () => document.removeEventListener('pointerdown', dismiss)
  }, [open])
  return <div ref={ref} className="language" onKeyDown={e => {
    if (e.key === 'Escape') { setOpen(false); button.current?.focus() }
  }} onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false) }}>
    <button ref={button} className="plain" aria-expanded={open} aria-label={label} title={label} onClick={() => setOpen(!open)}>
      <Globe2 size={18}/><span>{lang === 'en' ? 'EN' : 'عربي'}</span><ChevronDown size={14}/>
    </button>
    {open && <div className="language-options panel">
      {(['en', 'ar'] as const).map(l => <button key={l} lang={l} onClick={() => {
        change(l); setOpen(false); button.current?.focus()
      }}>{l === 'en' ? 'English' : 'العربية'}{l === lang && <Check size={16}/>}</button>)}
    </div>}
  </div>
}

export function Modal({ children, close, label, lang }: { children: ReactNode; close: () => void; label: string; lang: Lang }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return <dialog ref={ref} aria-label={label} className="modal panel" onCancel={close} onClick={e => {
    if (e.target === e.currentTarget) close()
  }}>
    <div className="modal-inner">
      <button className="round modal-close" aria-label={lang === 'en' ? 'Close' : 'إغلاق'} onClick={close}><X size={18}/></button>
      {children}
    </div>
  </dialog>
}
