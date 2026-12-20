import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Pause, Play, RotateCcw, SlidersHorizontal } from 'lucide-react'
import { countdown, formattedTime, tick, toggleTimer } from './countdown'
import { useTimerCommand, type TimerCommand } from './timerBus'

const presets = [5, 15, 25]

export function Timer({ lang }: { lang: 'en' | 'ar' }) {
  const [timer, setTimer] = useState(() => countdown(presets[0]! * 60))
  const [custom, setCustom] = useState(false)
  const [label, setLabel] = useState('')
  // Beyond AI starts timers ("set a 10 minute timer for tea").
  useTimerCommand(useCallback((command: TimerCommand) => {
    setCustom(false)
    setLabel(command.label)
    setTimer(toggleTimer(countdown(command.seconds), Date.now()))
  }, []))
  const { duration, remaining, deadline } = timer
  const running = deadline !== null
  const done = remaining === 0
  const ar = lang === 'ar'
  const t = (en: string, arabic: string) => ar ? arabic : en
  const customLabel = t('Custom duration', 'مدة مخصصة')
  const resetLabel = t('Reset timer', 'إعادة ضبط المؤقت')
  const [minutes, seconds] = formattedTime(duration).split(':')

  useEffect(() => {
    if (!running) return
    const interval = window.setInterval(() => {
      const now = Date.now()
      setTimer(previous => tick(previous, now))
    }, 200)
    return () => window.clearInterval(interval)
  }, [running])

  function setDuration(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const input = new FormData(event.currentTarget)
    const value = Number(input.get('minutes')) * 60 + Number(input.get('seconds'))
    if (!Number.isInteger(value) || value <= 0 || value >= 6000) {
      const field = event.currentTarget.elements.namedItem('seconds') as HTMLInputElement
      field.setCustomValidity(t('Choose at least one second.', 'اختر ثانية واحدة على الأقل.'))
      field.reportValidity()
      return
    }
    setTimer(countdown(value))
    setCustom(false)
  }

  return (
    <section className="b-local b-timer" dir={ar ? 'rtl' : 'ltr'}>
      {custom ? (
        <form
          className="b-timer-form" onSubmit={setDuration}
          onInput={event => {
            const field = event.currentTarget.elements.namedItem('seconds') as HTMLInputElement
            field.setCustomValidity('')
          }}
          onKeyDown={event => {
            if (event.key === 'Escape') {
              event.stopPropagation()
              setCustom(false)
            }
          }}
        >
          <strong>{customLabel}</strong>
          <div dir="ltr">
            <label>
              {t('Minutes', 'دقائق')}
              <input autoFocus name="minutes" type="number" inputMode="numeric" min={0} max={99} defaultValue={minutes} />
            </label>
            <label>
              {t('Seconds', 'ثوانٍ')}
              <input name="seconds" type="number" inputMode="numeric" min={0} max={59} defaultValue={seconds} />
            </label>
          </div>
          <div>
            <button type="button" data-gesture="" onClick={() => setCustom(false)}>{t('Cancel', 'إلغاء')}</button>
            <button className="b-local-primary" type="submit">{t('Set timer', 'ضبط المؤقت')}</button>
          </div>
        </form>
      ) : (
        <div className="b-timer-inner">
          {label && <p className="b-timer-label">{label}</p>}
          <div className="b-timer-presets">
            {presets.map(value => (
              <button
                key={value} type="button" data-gesture="" disabled={running} aria-pressed={duration === value * 60_000}
                onClick={() => setTimer(countdown(value * 60))}
              >
                {value} {t('min', 'د')}
              </button>
            ))}
            <button
              type="button" data-gesture="" aria-label={customLabel} title={customLabel} disabled={running}
              aria-pressed={!presets.includes(duration / 60_000)} onClick={() => setCustom(true)}
            >
              <SlidersHorizontal size={16} />
            </button>
          </div>
          <div className="b-timer-dial">
            <svg viewBox="0 0 100 100" aria-hidden fill="none" strokeWidth="2.4">
              <circle cx="50" cy="50" r="48" stroke="var(--line)" />
              <circle
                cx="50" cy="50" r="48" stroke="var(--accent)" strokeLinecap="round" pathLength={1}
                strokeDasharray={1} strokeDashoffset={done ? 0 : 1 - remaining / duration}
                transform="rotate(-90 50 50)"
              />
            </svg>
            <div>
              <span dir="ltr" role="timer">{formattedTime(remaining)}</span>
              <span role="status">
                {done ? t('Time’s up', 'انتهى الوقت') : !running && remaining !== duration ? t('Paused', 'متوقف مؤقتًا') : ''}
              </span>
            </div>
          </div>
          <div className="b-timer-actions">
            <button type="button" data-gesture="" className="b-local-primary" onClick={() => setTimer(toggleTimer(timer, Date.now()))}>
              {running ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}
              {running ? t('Pause', 'إيقاف مؤقت') : done ? t('Restart', 'إعادة التشغيل') :
                remaining < duration ? t('Resume', 'متابعة') : t('Start', 'بدء')}
            </button>
            <button
              type="button" data-gesture="" aria-label={resetLabel} title={resetLabel}
              onClick={() => setTimer(countdown(duration / 1000))}
            >
              <RotateCcw size={16} />
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
