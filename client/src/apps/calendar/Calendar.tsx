import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import { CalendarPlus, ChevronLeft, ChevronRight, Clock, Plus, Trash2 } from 'lucide-react'
import { addDays, firstWeekday, fromKey, intlLocale, monthGrid, shiftTime, toKey, toTime, type Lang } from './dates'
import { colorIds, colors, endTime, eventsByDay, upcoming, type CalendarEvent, type ColorId } from './events'
import { deleteEvent, saveEvent, useEvents } from './store'
import { Segmented, Sheet, Stepper, Switch, dayLabel, timeLabel, useNow } from './ui'
import './calendar.css'

type Draft = { id?: string; title: string; date: string; time?: string; durationMin: number; color: ColorId }

const colorNames: Record<ColorId, [string, string]> = {
  blue: ['Blue', 'أزرق'], green: ['Green', 'أخضر'], yellow: ['Yellow', 'أصفر'],
  orange: ['Orange', 'برتقالي'], pink: ['Pink', 'وردي'], purple: ['Purple', 'بنفسجي'],
}
const durations = [15, 30, 60, 90, 120, 180]
const tone = (c: ColorId) => ({ '--tone': colors[c] }) as CSSProperties

// The next quarter hour, so a new event starts at a sensible time.
const nextSlot = (now: Date) => shiftTime(toTime(now), 15 - (now.getMinutes() % 15))

export function Calendar({ lang }: { lang: Lang }) {
  const ar = lang === 'ar'
  const t = (en: string, arabic: string) => ar ? arabic : en
  const locale = intlLocale(lang)
  const events = useEvents()
  const now = useNow()
  const today = toKey(now)
  const [selected, setSelected] = useState(today)
  const [view, setView] = useState(() => ({ year: now.getFullYear(), month: now.getMonth() }))
  const [draft, setDraft] = useState<Draft>()
  const [error, setError] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const gridRef = useRef<HTMLDivElement>(null)
  const agendaRef = useRef<HTMLElement>(null)
  const focusDay = useRef(false)
  const swipe = useRef<{ x: number; y: number }>(undefined)

  const firstDay = firstWeekday(lang)
  const weeks = useMemo(() => monthGrid(view.year, view.month, firstDay), [view, firstDay])
  const byDay = useMemo(() => eventsByDay(events), [events])
  const next = upcoming(events, 60, now).slice(0, 3)
  const dayEvents = byDay.get(selected) ?? []
  const number = new Intl.NumberFormat(locale)
  const monthParts = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).formatToParts(new Date(view.year, view.month, 1))
  const weekdays = weeks[0]!.map(d => fromKey(d.key))
  const durationFormat = (min: number) => min < 60
    ? new Intl.NumberFormat(locale, { style: 'unit', unit: 'minute', unitDisplay: 'narrow' }).format(min)
    : new Intl.NumberFormat(locale, { style: 'unit', unit: 'hour', unitDisplay: 'narrow', maximumFractionDigits: 1 }).format(min / 60)
  const range = (e: CalendarEvent) => e.time
    ? `${timeLabel(e.time, lang)} – ${timeLabel(shiftTime(e.time, e.durationMin), lang)}`
    : t('All day', 'طوال اليوم')

  useEffect(() => {
    if (!focusDay.current) return
    focusDay.current = false
    gridRef.current?.querySelector<HTMLElement>(`[data-key="${selected}"]`)?.focus()
  }, [selected, view])

  function select(key: string, focus = false) {
    const d = fromKey(key)
    focusDay.current = focus
    setSelected(key)
    setView(v => v.year === d.getFullYear() && v.month === d.getMonth() ? v : { year: d.getFullYear(), month: d.getMonth() })
  }

  function shiftMonth(delta: number) {
    const d = new Date(view.year, view.month + delta, 1)
    setView({ year: d.getFullYear(), month: d.getMonth() })
  }

  function onGridKey(event: KeyboardEvent) {
    const side = ar ? -1 : 1
    const moves: Record<string, number> = {
      ArrowRight: side, ArrowLeft: -side, ArrowDown: 7, ArrowUp: -7,
      Home: -((fromKey(selected).getDay() - firstDay + 7) % 7), End: 6 - ((fromKey(selected).getDay() - firstDay + 7) % 7),
    }
    if (event.key in moves) {
      select(addDays(selected, moves[event.key]!), true)
    } else if (event.key === 'PageUp' || event.key === 'PageDown') {
      const d = fromKey(selected)
      const target = new Date(d.getFullYear(), d.getMonth() + (event.key === 'PageUp' ? -1 : 1), 1)
      target.setDate(Math.min(d.getDate(), new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate()))
      select(toKey(target), true)
    } else if (event.key === 'Enter') {
      const agenda = agendaRef.current
      ;(agenda?.querySelector<HTMLElement>('li button') ?? agenda?.querySelector<HTMLElement>('button'))?.focus()
    } else return
    event.preventDefault()
  }

  function onSwipeEnd(event: PointerEvent) {
    const start = swipe.current
    swipe.current = undefined
    if (!start) return
    const dx = event.clientX - start.x
    if (Math.abs(dx) > 70 && Math.abs(dx) > 2 * Math.abs(event.clientY - start.y)) shiftMonth((dx < 0 ? 1 : -1) * (ar ? -1 : 1))
  }

  function open(next: Draft) {
    setError('')
    setConfirmDelete(false)
    setDraft(next)
  }

  function submit() {
    if (!draft) return
    const result = saveEvent(draft, draft.id)
    if (!result.ok) {
      setError(result.error.startsWith('storage')
        ? t('Couldn’t save. Storage is full or blocked.', 'تعذّر الحفظ. مساحة التخزين ممتلئة أو محظورة.')
        : t('Check the title, date and time.', 'تحقّق من العنوان والتاريخ والوقت.'))
      return
    }
    select(draft.date)
    setDraft(undefined)
  }

  function remove() {
    if (!draft?.id) return
    if (!confirmDelete) return setConfirmDelete(true)
    if (deleteEvent(draft.id)) setDraft(undefined)
    else setError(t('Couldn’t delete. Storage is blocked.', 'تعذّر الحذف. التخزين محظور.'))
  }

  const blank = (date: string): Draft => ({ title: '', date, time: date === today ? nextSlot(now) : '09:00', durationMin: 60, color: 'blue' })
  const addLabel = t('New event', 'حدث جديد')

  return (
    <section className="b-local b-cal" dir={ar ? 'rtl' : 'ltr'}>
      <div className="b-cal-inner">
        <header className="b-cal-head">
          <h2 aria-live="polite">
            {monthParts.map((p, i) => p.type === 'month' ? <strong key={i}>{p.value}</strong> : <span key={i}>{p.value}</span>)}
          </h2>
          <div className="b-cal-nav">
            <button type="button" aria-label={t('Previous month', 'الشهر السابق')} title={t('Previous month', 'الشهر السابق')} onClick={() => shiftMonth(-1)}>
              <ChevronLeft className="b-cal-flip" size={18} />
            </button>
            <button type="button" className="b-cal-today" onClick={() => select(today)}>{t('Today', 'اليوم')}</button>
            <button type="button" aria-label={t('Next month', 'الشهر التالي')} title={t('Next month', 'الشهر التالي')} onClick={() => shiftMonth(1)}>
              <ChevronRight className="b-cal-flip" size={18} />
            </button>
          </div>
          <button type="button" className="b-local-primary b-cal-add" aria-label={addLabel} title={addLabel} onClick={() => open(blank(selected))}>
            <Plus size={20} />
          </button>
        </header>

        {next.length > 0 && (
          <ol className="b-cal-next" aria-label={t('Up next', 'التالي')}>
            {next.map(e => (
              <li key={e.id}>
                <button type="button" style={tone(e.color)} onClick={() => select(e.date)}>
                  <span dir="auto">{e.title}</span>
                  <small>{dayLabel(e.date, today, lang)} · {e.time ? timeLabel(e.time, lang) : t('All day', 'طوال اليوم')}</small>
                </button>
              </li>
            ))}
          </ol>
        )}

        <div className="b-cal-body">
          <div
            ref={gridRef} key={`${view.year}-${view.month}`} className="b-cal-month" role="grid"
            aria-label={monthParts.map(p => p.value).join('')} onKeyDown={onGridKey}
            onPointerDown={event => { swipe.current = { x: event.clientX, y: event.clientY } }}
            onPointerUp={onSwipeEnd} onPointerCancel={() => { swipe.current = undefined }}
          >
            <div role="row" className="b-cal-weekdays">
              {weekdays.map(d => (
                <span role="columnheader" key={d.getDay()} aria-label={d.toLocaleDateString(locale, { weekday: 'long' })}>
                  <span className="b-cal-wk-short">{d.toLocaleDateString(locale, { weekday: 'short' })}</span>
                  <span className="b-cal-wk-narrow">{d.toLocaleDateString(locale, { weekday: 'narrow' })}</span>
                </span>
              ))}
            </div>
            {weeks.map(week => (
              <div role="row" className="b-cal-week" key={week[0]!.key}>
                {week.map(day => {
                  const list = byDay.get(day.key) ?? []
                  const full = fromKey(day.key).toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
                  return (
                    <button
                      key={day.key} type="button" role="gridcell" data-key={day.key}
                      className="b-cal-day" data-out={!day.inMonth} data-today={day.key === today}
                      aria-selected={day.key === selected} tabIndex={day.key === selected ? 0 : -1}
                      aria-label={list.length ? `${full}${t(', ', '، ')}${t(list.length === 1 ? '1 event' : `${list.length} events`, `عدد الأحداث: ${number.format(list.length)}`)}` : full}
                      onClick={() => select(day.key)} onDoubleClick={() => open(blank(day.key))}
                    >
                      <span className="b-cal-num">{number.format(day.day)}</span>
                      {list.length > 0 && (
                        <span className="b-cal-dots" aria-hidden="true">
                          {list.slice(0, 3).map(e => <i key={e.id} style={{ background: colors[e.color] }} />)}
                        </span>
                      )}
                      {list.length > 0 && (
                        <span className="b-cal-chips" aria-hidden="true">
                          {list.slice(0, 2).map(e => (
                            <span key={e.id} dir="auto" style={tone(e.color)}>{e.title}</span>
                          ))}
                          {list.length > 2 && <small>+{number.format(list.length - 2)}</small>}
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
            ))}
          </div>

          <section ref={agendaRef} className="b-cal-agenda" aria-label={t('Agenda', 'جدول اليوم')}>
            <header>
              <div>
                <strong>{dayLabel(selected, today, lang, 'long')}</strong>
                <span>{fromKey(selected).toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' })}</span>
              </div>
              <button type="button" aria-label={t('Add event on this day', 'إضافة حدث في هذا اليوم')} title={addLabel} onClick={() => open(blank(selected))}>
                <CalendarPlus size={18} />
              </button>
            </header>
            {dayEvents.length ? (
              <ul>
                {dayEvents.map(e => {
                  const past = selected < today || (selected === today && endTime(e) <= now.getHours() * 60 + now.getMinutes())
                  return (
                    <li key={e.id}>
                      <button
                        type="button" data-past={past} style={tone(e.color)}
                        onClick={() => open({ ...e })} aria-label={`${e.title}, ${range(e)}. ${t('Edit', 'تعديل')}`}
                      >
                        <strong dir="auto">{e.title}</strong>
                        <span><Clock size={13} aria-hidden="true" />{range(e)}</span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            ) : (
              <div className="b-cal-empty">
                <p>{t('Nothing planned', 'لا توجد خطط')}</p>
                <button type="button" onClick={() => open(blank(selected))}><Plus size={16} />{t('Add event', 'إضافة حدث')}</button>
              </div>
            )}
          </section>
        </div>
      </div>

      {draft && (
        <Sheet label={draft.id ? t('Edit event', 'تعديل الحدث') : addLabel} onClose={() => setDraft(undefined)} onSubmit={submit}>
          <h3>{draft.id ? t('Edit event', 'تعديل الحدث') : addLabel}</h3>
          <input
            data-autofocus className="b-field b-sheet-title" dir="auto" maxLength={200} enterKeyHint="done"
            aria-label={t('Title', 'العنوان')} placeholder={t('Title', 'العنوان')}
            value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })}
          />
          <div className="b-sheet-row">
            <span>{t('Date', 'التاريخ')}</span>
            <Stepper less={t('Previous day', 'اليوم السابق')} more={t('Next day', 'اليوم التالي')} onStep={d => setDraft({ ...draft, date: addDays(draft.date, d) })}>
              <input
                type="date" className="b-field" aria-label={t('Date', 'التاريخ')} required
                value={draft.date} onChange={e => { if (e.target.value) setDraft({ ...draft, date: e.target.value }) }}
              />
            </Stepper>
          </div>
          <Switch
            label={t('All day', 'طوال اليوم')} checked={!draft.time}
            onChange={allDay => setDraft({ ...draft, time: allDay ? undefined : draft.date === today ? nextSlot(now) : '09:00' })}
          />
          {draft.time && (
            <>
              <div className="b-sheet-row">
                <span>{t('Starts', 'يبدأ')}</span>
                <Stepper less={t('15 minutes earlier', 'قبل ١٥ دقيقة')} more={t('15 minutes later', 'بعد ١٥ دقيقة')} onStep={d => setDraft({ ...draft, time: shiftTime(draft.time ?? '09:00', d * 15) })}>
                  <input
                    type="time" className="b-field" aria-label={t('Start time', 'وقت البدء')} step={300}
                    value={draft.time} onChange={e => { if (e.target.value) setDraft({ ...draft, time: e.target.value }) }}
                  />
                </Stepper>
              </div>
              <div className="b-sheet-row">
                <span>{t('Duration', 'المدة')}</span>
                <Segmented
                  label={t('Duration', 'المدة')} value={draft.durationMin} onChange={durationMin => setDraft({ ...draft, durationMin })}
                  options={(durations.includes(draft.durationMin) ? durations : [...durations, draft.durationMin].sort((a, b) => a - b))
                    .map(min => ({ value: min, label: durationFormat(min) }))}
                />
              </div>
            </>
          )}
          <div className="b-sheet-row">
            <span>{t('Colour', 'اللون')}</span>
            <div className="b-swatches" role="radiogroup" aria-label={t('Colour', 'اللون')}>
              {colorIds.map(c => (
                <button
                  key={c} type="button" role="radio" aria-checked={draft.color === c} style={tone(c)}
                  aria-label={t(...colorNames[c])} title={t(...colorNames[c])} onClick={() => setDraft({ ...draft, color: c })}
                />
              ))}
            </div>
          </div>
          {error && <p role="alert" className="b-sheet-error">{error}</p>}
          <footer>
            {draft.id && (
              <button type="button" className="b-sheet-delete" data-confirm={confirmDelete} onClick={remove}>
                <Trash2 size={16} />{confirmDelete ? t('Confirm delete', 'تأكيد الحذف') : t('Delete', 'حذف')}
              </button>
            )}
            <button type="button" onClick={() => setDraft(undefined)}>{t('Cancel', 'إلغاء')}</button>
            <button type="submit" className="b-local-primary" disabled={!draft.title.trim()}>{t('Save', 'حفظ')}</button>
          </footer>
        </Sheet>
      )}
    </section>
  )
}
