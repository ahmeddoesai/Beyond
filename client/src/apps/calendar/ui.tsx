// Small glass controls shared by Calendar and Reminders: a modal sheet, segmented buttons, steppers and switches.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Minus, Plus } from 'lucide-react'
import { fromKey, intlLocale, minutesOf, type Lang } from './dates'
import './ui.css'

export function useNow(ms = 30_000) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), ms)
    return () => clearInterval(id)
  }, [ms])
  return now
}

export const reducedMotion = (el: Element | null) =>
  matchMedia('(prefers-reduced-motion: reduce)').matches || !!el?.closest('[data-reduced="true"]')

// 'Today' / 'Tomorrow' / 'Yesterday', otherwise a short date (with the year when it differs).
export function dayLabel(key: string, today: string, lang: Lang, weekday: 'short' | 'long' = 'short') {
  const locale = intlLocale(lang)
  const diff = Math.round((fromKey(key).getTime() - fromKey(today).getTime()) / 864e5)
  if (Math.abs(diff) <= 1) {
    const word = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(diff, 'day')
    return word.charAt(0).toLocaleUpperCase(locale) + word.slice(1)
  }
  const sameYear = key.slice(0, 4) === today.slice(0, 4)
  return new Intl.DateTimeFormat(locale, { weekday, day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) }).format(fromKey(key))
}

export function timeLabel(time: string, lang: Lang) {
  const m = minutesOf(time)
  return new Intl.DateTimeFormat(intlLocale(lang), { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .format(new Date(2000, 0, 1, Math.floor(m / 60), m % 60))
}

const focusable = 'button:not(:disabled), input:not(:disabled), textarea:not(:disabled), [tabindex="0"]'

export function Sheet({ label, onClose, onSubmit, children }: {
  label: string; onClose: () => void; onSubmit: () => void; children: ReactNode
}) {
  const ref = useRef<HTMLFormElement>(null)
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    ref.current?.querySelector<HTMLElement>('[data-autofocus]')?.focus()
    return () => opener?.focus()
  }, [])
  return (
    <div className="b-sheet-scrim" onPointerDown={event => { if (event.target === event.currentTarget) onClose() }}>
      <form
        ref={ref} className="b-sheet" role="dialog" aria-modal="true" aria-label={label} noValidate
        onSubmit={event => { event.preventDefault(); onSubmit() }}
        onKeyDown={event => {
          if (event.key === 'Escape') {
            event.stopPropagation()
            onClose()
          } else if (event.key === 'Tab') {
            // Keep keyboard focus inside the sheet while it is open.
            const items = [...event.currentTarget.querySelectorAll<HTMLElement>(focusable)]
            const edge = event.shiftKey ? items[0] : items.at(-1)
            if (document.activeElement === edge) {
              event.preventDefault()
              ;(event.shiftKey ? items.at(-1) : items[0])?.focus()
            }
          }
        }}
      >
        {children}
      </form>
    </div>
  )
}

export function Segmented<T extends string | number>({ label, value, options, onChange }: {
  label: string; value: T; options: { value: T; label: ReactNode; title?: string }[]; onChange: (value: T) => void
}) {
  return (
    <div className="b-seg" role="radiogroup" aria-label={label}>
      {options.map(o => (
        <button key={o.value} type="button" role="radio" aria-checked={o.value === value} aria-label={o.title} title={o.title} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Stepper({ less, more, onStep, children }: {
  less: string; more: string; onStep: (direction: -1 | 1) => void; children: ReactNode
}) {
  return (
    <div className="b-stepper">
      <button type="button" aria-label={less} title={less} onClick={() => onStep(-1)}><Minus size={16} /></button>
      {children}
      <button type="button" aria-label={more} title={more} onClick={() => onStep(1)}><Plus size={16} /></button>
    </div>
  )
}

export function Switch({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={checked} className="b-switch" onClick={() => onChange(!checked)}>
      <span>{label}</span><i aria-hidden="true" />
    </button>
  )
}
