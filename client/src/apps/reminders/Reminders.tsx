import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { CalendarClock, CheckCheck, Clock, Inbox, Plus, SlidersHorizontal, Sun, Trash2, type LucideIcon } from 'lucide-react'
import { addDays, shiftTime, toKey, toTime, type Lang } from '../calendar/dates'
import { Segmented, Sheet, Stepper, Switch, dayLabel, reducedMotion, timeLabel, useNow } from '../calendar/ui'
import { counts, filterList, isOverdue, type ListId, type Priority, type Reminder } from './model'
import { deleteReminder, saveReminder, setDone, useReminders } from './store'
import './reminders.css'

type Draft = { id?: string; title: string; date: string; time: string; note: string; priority: Priority | '' }

const lists: { id: ListId; icon: LucideIcon; tone: string; en: string; ar: string; empty: [string, string] }[] = [
  { id: 'today', icon: Sun, tone: '#5ac8fa', en: 'Today', ar: 'اليوم', empty: ['Nothing due today', 'لا شيء مستحق اليوم'] },
  { id: 'scheduled', icon: CalendarClock, tone: '#ff7a6b', en: 'Scheduled', ar: 'المجدولة', empty: ['No scheduled reminders', 'لا توجد تذكيرات مجدولة'] },
  { id: 'all', icon: Inbox, tone: '#c9cfd8', en: 'All', ar: 'الكل', empty: ['All clear', 'لا توجد تذكيرات'] },
  { id: 'completed', icon: CheckCheck, tone: '#5fe3a1', en: 'Completed', ar: 'المكتملة', empty: ['No completed reminders yet', 'لا توجد تذكيرات مكتملة بعد'] },
]
const marks = { low: '!', medium: '!!', high: '!!!' }
const priorityNames: Record<Priority, [string, string]> = { low: ['Low', 'منخفضة'], medium: ['Medium', 'متوسطة'], high: ['High', 'عالية'] }
const nextSlot = (now: Date) => shiftTime(toTime(now), 15 - (now.getMinutes() % 15))

export function Reminders({ lang }: { lang: Lang }) {
  const ar = lang === 'ar'
  const t = (en: string, arabic: string) => ar ? arabic : en
  const reminders = useReminders()
  const now = useNow()
  const today = toKey(now)
  const [list, setList] = useState<ListId>('today')
  const [quick, setQuick] = useState('')
  const [draft, setDraft] = useState<Draft>()
  const [completing, setCompleting] = useState<ReadonlySet<string>>(new Set())
  const [error, setError] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const timers = useRef(new Map<string, number>())

  const current = lists.find(l => l.id === list)!
  const count = counts(reminders, now)
  const items = filterList(list, reminders, now)
  const groups = list !== 'scheduled' ? [{ key: '', items }] : items.reduce<{ key: string; items: Reminder[] }[]>((acc, r) => {
    const day = r.due!.slice(0, 10)
    const key = day < today ? 'overdue' : day
    if (acc.at(-1)?.key === key) acc.at(-1)!.items.push(r)
    else acc.push({ key, items: [r] })
    return acc
  }, [])
  const storageError = t('Couldn’t save. Storage is full or blocked.', 'تعذّر الحفظ. مساحة التخزين ممتلئة أو محظورة.')
  const report = (ok: boolean) => setError(ok ? '' : storageError)

  // Completing animates first; anything still pending when the app closes is saved, not lost.
  useEffect(() => {
    const pending = timers.current
    return () => {
      for (const [id, timer] of pending) {
        clearTimeout(timer)
        setDone(id, true)
      }
      pending.clear()
    }
  }, [])

  function finish(id: string) {
    timers.current.delete(id)
    setCompleting(s => new Set([...s].filter(x => x !== id)))
    report(setDone(id, true))
  }

  function toggle(r: Reminder, el: Element) {
    if (r.done) return report(setDone(r.id, false))
    const pending = timers.current.get(r.id)
    if (pending !== undefined) {
      clearTimeout(pending)
      timers.current.delete(r.id)
      setCompleting(s => new Set([...s].filter(x => x !== r.id)))
    } else if (reducedMotion(el)) {
      report(setDone(r.id, true))
    } else {
      setCompleting(s => new Set(s).add(r.id))
      timers.current.set(r.id, window.setTimeout(() => finish(r.id), 850))
    }
  }

  function addQuick() {
    const title = quick.trim()
    if (!title) return
    const result = saveReminder({ title, due: list === 'all' ? undefined : today })
    report(result.ok)
    if (result.ok) setQuick('')
  }

  function open(next: Draft) {
    setError('')
    setConfirmDelete(false)
    setDraft(next)
  }

  function submit() {
    if (!draft) return
    const result = saveReminder({
      title: draft.title, note: draft.note, priority: draft.priority || undefined,
      due: draft.date ? draft.date + (draft.time ? `T${draft.time}` : '') : undefined,
    }, draft.id)
    if (!result.ok) {
      setError(result.error.startsWith('storage') ? storageError : t('Check the title, date and time.', 'تحقّق من العنوان والتاريخ والوقت.'))
      return
    }
    if (!draft.id && quick.trim() === draft.title.trim()) setQuick('')
    setDraft(undefined)
  }

  function remove() {
    if (!draft?.id) return
    if (!confirmDelete) return setConfirmDelete(true)
    if (deleteReminder(draft.id)) setDraft(undefined)
    else setError(storageError)
  }

  const edit = (r: Reminder) => open({
    id: r.id, title: r.title, note: r.note ?? '', priority: r.priority ?? '',
    date: r.due?.slice(0, 10) ?? '', time: r.due?.slice(11, 16) ?? '',
  })
  // Under a day heading, only the time is new information.
  const dueText = (due: string, withDay: boolean) => [withDay && dayLabel(due.slice(0, 10), today, lang), due.length > 10 && timeLabel(due.slice(11), lang)]
    .filter(Boolean).join(t(', ', '، '))
  const number = (n: number) => n.toLocaleString(ar ? 'ar' : 'en')
  const newLabel = t('New reminder', 'تذكير جديد')

  return (
    <section className="b-local b-rem" dir={ar ? 'rtl' : 'ltr'} style={{ '--tone': current.tone } as CSSProperties}>
      <div className="b-rem-inner">
        <nav className="b-rem-lists" aria-label={t('Lists', 'القوائم')}>
          {lists.map(({ id, icon: Icon, tone, en, ar: arabic }) => (
            <button
              key={id} type="button" className="b-rem-tile" aria-pressed={id === list} style={{ '--tone': tone } as CSSProperties}
              aria-label={`${t(en, arabic)}, ${number(count[id])}`} onClick={() => setList(id)}
            >
              <span className="b-rem-icon"><Icon size={16} strokeWidth={2.4} /></span>
              <strong>{number(count[id])}</strong>
              <span className="b-rem-name">{t(en, arabic)}</span>
            </button>
          ))}
        </nav>

        <section className="b-rem-main" aria-label={t(current.en, current.ar)}>
          <header>
            <h2>{t(current.en, current.ar)}</h2>
            <span aria-hidden="true">{number(count[list])}</span>
          </header>

          {list !== 'completed' && (
            <form className="b-rem-quick" onSubmit={event => { event.preventDefault(); addQuick() }}>
              <button type="submit" aria-label={t('Add reminder', 'إضافة تذكير')} title={t('Add reminder', 'إضافة تذكير')} disabled={!quick.trim()}>
                <Plus size={18} />
              </button>
              <input
                className="b-field" dir="auto" maxLength={200} enterKeyHint="done" value={quick} onChange={e => setQuick(e.target.value)}
                aria-label={newLabel} placeholder={list === 'all' ? newLabel : t('New reminder for today', 'تذكير جديد لليوم')}
              />
              <button
                type="button" aria-label={t('Add with details', 'إضافة مع التفاصيل')} title={t('Add with details', 'إضافة مع التفاصيل')}
                onClick={() => open({ title: quick.trim(), note: '', priority: '', date: list === 'all' ? '' : today, time: '' })}
              >
                <SlidersHorizontal size={17} />
              </button>
            </form>
          )}

          {error && <p role="alert" className="b-rem-error">{error}</p>}

          {items.length ? groups.map(group => (
            <div key={group.key} className="b-rem-group">
              {group.key && (
                <h3 data-overdue={group.key === 'overdue'}>
                  {group.key === 'overdue' ? t('Overdue', 'متأخرة') : dayLabel(group.key, today, lang, 'long')}
                </h3>
              )}
              <ul>
                {group.items.map(r => {
                  const pending = completing.has(r.id)
                  const checked = r.done || pending
                  return (
                    <li key={r.id} className="b-rem-item" data-completing={pending} data-done={r.done}>
                      <button
                        type="button" role="checkbox" aria-checked={checked} className="b-rem-check" data-priority={r.priority}
                        aria-label={r.done ? t(`Mark “${r.title}” as not done`, `إلغاء إكمال «${r.title}»`) : t(`Complete “${r.title}”`, `إكمال «${r.title}»`)}
                        onClick={event => toggle(r, event.currentTarget)}
                      >
                        <svg viewBox="0 0 24 24" aria-hidden="true">
                          <circle cx="12" cy="12" r="10" />
                          <path d="M7.4 12.4l3.1 3.1 6.1-6.4" />
                        </svg>
                      </button>
                      <button type="button" className="b-rem-body" title={t('Edit', 'تعديل')} onClick={() => edit(r)}>
                        <span className="b-rem-title">
                          {r.priority && <><b aria-hidden="true">{marks[r.priority]}</b><span className="b-rem-sr">{t('Priority', 'الأولوية')}: {t(...priorityNames[r.priority])}. </span></>}
                          <span dir="auto">{r.title}</span>
                        </span>
                        {r.note && <span className="b-rem-note" dir="auto">{r.note}</span>}
                        {r.due && (group.key === '' || group.key === 'overdue' || r.due.length > 10) && (
                          <span className="b-rem-due" data-overdue={isOverdue(r, now)}>
                            <Clock size={12} aria-hidden="true" />{dueText(r.due, group.key === '' || group.key === 'overdue')}
                          </span>
                        )}
                      </button>
                    </li>
                  )
                })}
              </ul>
            </div>
          )) : (
            <div className="b-rem-empty">
              <current.icon size={34} strokeWidth={1.6} aria-hidden="true" />
              <p>{t(...current.empty)}</p>
            </div>
          )}
        </section>
      </div>

      {draft && (
        <Sheet label={draft.id ? t('Edit reminder', 'تعديل التذكير') : newLabel} onClose={() => setDraft(undefined)} onSubmit={submit}>
          <h3>{draft.id ? t('Edit reminder', 'تعديل التذكير') : newLabel}</h3>
          <input
            data-autofocus className="b-field b-sheet-title" dir="auto" maxLength={200} enterKeyHint="done"
            aria-label={t('Title', 'العنوان')} placeholder={t('Title', 'العنوان')}
            value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })}
          />
          <textarea
            className="b-field" dir="auto" maxLength={2000} rows={2}
            aria-label={t('Notes', 'ملاحظات')} placeholder={t('Notes', 'ملاحظات')}
            value={draft.note} onChange={e => setDraft({ ...draft, note: e.target.value })}
          />
          <Switch label={t('Date', 'التاريخ')} checked={!!draft.date} onChange={on => setDraft({ ...draft, date: on ? today : '', time: '' })} />
          {draft.date && (
            <Stepper less={t('Previous day', 'اليوم السابق')} more={t('Next day', 'اليوم التالي')} onStep={d => setDraft({ ...draft, date: addDays(draft.date, d) })}>
              <input
                type="date" className="b-field" aria-label={t('Date', 'التاريخ')}
                value={draft.date} onChange={e => { if (e.target.value) setDraft({ ...draft, date: e.target.value }) }}
              />
            </Stepper>
          )}
          {draft.date && (
            <Switch
              label={t('Time', 'الوقت')} checked={!!draft.time}
              onChange={on => setDraft({ ...draft, time: on ? (draft.date === today ? nextSlot(now) : '09:00') : '' })}
            />
          )}
          {draft.date && draft.time && (
            <Stepper less={t('15 minutes earlier', 'قبل ١٥ دقيقة')} more={t('15 minutes later', 'بعد ١٥ دقيقة')} onStep={d => setDraft({ ...draft, time: shiftTime(draft.time, d * 15) })}>
              <input
                type="time" className="b-field" aria-label={t('Time', 'الوقت')} step={300}
                value={draft.time} onChange={e => { if (e.target.value) setDraft({ ...draft, time: e.target.value }) }}
              />
            </Stepper>
          )}
          <div className="b-sheet-row">
            <span>{t('Priority', 'الأولوية')}</span>
            <Segmented
              label={t('Priority', 'الأولوية')} value={draft.priority} onChange={priority => setDraft({ ...draft, priority })}
              options={[
                { value: '', label: t('None', 'بلا') },
                ...(['low', 'medium', 'high'] as const).map(p => ({ value: p, label: t(...priorityNames[p]) })),
              ]}
            />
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
