import { addDays, parseDateKey, parseTime, toKey, toTime } from '../calendar/dates'

export const priorities = ['low', 'medium', 'high'] as const
export type Priority = typeof priorities[number]

export type Reminder = {
  id: string
  title: string
  due?: string // 'YYYY-MM-DD' (all day) or 'YYYY-MM-DDTHH:MM', local time
  note?: string
  priority?: Priority
  done: boolean
  doneAt?: number
  created: number
  // When the due date was last set; only due times after this fire an alert.
  setAt: number
}

export type ReminderInput = { title: unknown; due?: unknown; note?: unknown; priority?: unknown }
export type ListId = 'today' | 'scheduled' | 'all' | 'completed'

export const maxTitle = 200
export const maxNote = 2000

// Normalises a local date or datetime. An explicit offset ('Z', '+04:00') is converted to local time.
export function parseDue(value: unknown): string | undefined {
  if (typeof value !== 'string') return
  const m = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{1,2}:\d{2}(?::\d{2}(?:\.\d+)?)?)(Z|[+-]\d{2}:?\d{2})?)?$/.exec(value.trim())
  if (!m) return
  const date = parseDateKey(m[1])
  if (!date || (m[2] && !parseTime(m[2].replace(/\.\d+$/, '')))) return
  if (!m[2]) return date
  if (m[3]) {
    const d = new Date(value.trim())
    return Number.isNaN(d.getTime()) ? undefined : `${toKey(d)}T${toTime(d)}`
  }
  return `${date}T${parseTime(m[2].replace(/\.\d+$/, ''))}`
}

// All-day reminders alert at 09:00, like most reminder apps.
export function dueAt(due: string): number {
  const [date = '', time = '09:00'] = due.split('T')
  const [y = 0, mo = 1, d = 1] = date.split('-').map(Number)
  const [h = 0, mi = 0] = time.split(':').map(Number)
  return new Date(y, mo - 1, d, h, mi).getTime()
}

// Timed reminders are overdue once the minute passes; all-day ones once the day ends.
export function isOverdue(r: Reminder, now = new Date()) {
  if (!r.due || r.done) return false
  return r.due.includes('T') ? dueAt(r.due) < now.getTime() : r.due < toKey(now)
}

export function cleanReminder(input: ReminderInput): Pick<Reminder, 'title' | 'due' | 'note' | 'priority'> | string {
  const title = typeof input.title === 'string' ? input.title.trim().slice(0, maxTitle) : ''
  if (!title) return 'title is required'
  let due: string | undefined
  if (input.due !== undefined && input.due !== null && input.due !== '') {
    due = parseDue(input.due)
    if (!due) return 'due must be a local date YYYY-MM-DD or datetime YYYY-MM-DDTHH:MM'
  }
  if (input.note !== undefined && typeof input.note !== 'string') return 'note must be text'
  const note = input.note?.trim().slice(0, maxNote)
  const priority = priorities.find(p => p === input.priority)
  return { title, ...(due ? { due } : {}), ...(note ? { note } : {}), ...(priority ? { priority } : {}) }
}

const isTime = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0

export function parseReminders(raw: string | null): Reminder[] {
  if (!raw) return []
  let data: unknown
  try { data = JSON.parse(raw) } catch { return [] }
  const list = data && typeof data === 'object' && 'reminders' in data && Array.isArray(data.reminders) ? data.reminders as unknown[] : []
  const seen = new Set<string>()
  return list.flatMap(item => {
    if (!item || typeof item !== 'object') return []
    const r = item as Partial<Record<keyof Reminder, unknown>>
    if (typeof r.id !== 'string' || !r.id || seen.has(r.id) || typeof r.done !== 'boolean' || !isTime(r.created)) return []
    const clean = cleanReminder({ title: r.title, due: r.due, note: r.note, priority: r.priority })
    if (typeof clean === 'string') return []
    seen.add(r.id)
    return [{
      id: r.id, ...clean, done: r.done, created: r.created,
      setAt: isTime(r.setAt) ? r.setAt : r.created,
      ...(r.done && isTime(r.doneAt) ? { doneAt: r.doneAt } : {}),
    }]
  })
}

const rank = (r: Reminder) => r.priority ? 2 - priorities.indexOf(r.priority) : 3
// Dated before undated, earliest first (all-day before timed on the same day), then higher priority, then oldest.
export function byDue(a: Reminder, b: Reminder) {
  if (a.due !== b.due) {
    if (!a.due || !b.due) return a.due ? -1 : 1
    return a.due < b.due ? -1 : 1
  }
  return rank(a) - rank(b) || a.created - b.created
}

export function inList(list: ListId, r: Reminder, today: string) {
  switch (list) {
    case 'today': return !r.done && !!r.due && r.due.slice(0, 10) <= today
    case 'scheduled': return !r.done && !!r.due
    case 'all': return !r.done
    case 'completed': return r.done
  }
}

export function filterList(list: ListId, reminders: Reminder[], now = new Date()) {
  const today = toKey(now)
  const items = reminders.filter(r => inList(list, r, today))
  return list === 'completed' ? items.sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0)) : items.sort(byDue)
}

export function counts(reminders: Reminder[], now = new Date()): Record<ListId, number> {
  const today = toKey(now)
  return {
    today: reminders.filter(r => inList('today', r, today)).length,
    scheduled: reminders.filter(r => inList('scheduled', r, today)).length,
    all: reminders.filter(r => inList('all', r, today)).length,
    completed: reminders.filter(r => inList('completed', r, today)).length,
  }
}

// Open reminders that are overdue or due within the next `days` days.
export function upcomingReminders(reminders: Reminder[], days: number, now = new Date()) {
  const last = addDays(toKey(now), Math.max(0, Math.floor(days)))
  return reminders.filter(r => !r.done && r.due && r.due.slice(0, 10) < last).sort(byDue)
}

// Reminders whose alert time has passed and that have not alerted yet. Keys change when a reminder is rescheduled.
export const alertKey = (r: Reminder) => `${r.id}|${r.due}`
export function dueNow(reminders: Reminder[], fired: ReadonlySet<string>, now: number) {
  return reminders.filter(r => {
    if (r.done || !r.due || fired.has(alertKey(r))) return false
    const at = dueAt(r.due)
    // A minute of slack lets "remind me now" fire, while reminders saved already overdue, or missed by a day, stay quiet.
    return at <= now && at > r.setAt - 60_000 && now - at < 864e5
  })
}
