import { addDays, minutesOf, parseDateKey, parseTime, toKey, toTime } from './dates'

export const colors = {
  blue: '#5ac8fa',
  green: '#5fe3a1',
  yellow: '#ffd166',
  orange: '#ff9f5a',
  pink: '#ff7eb6',
  purple: '#b79bff',
} as const
export type ColorId = keyof typeof colors
export const colorIds = Object.keys(colors) as ColorId[]

export type CalendarEvent = {
  id: string
  title: string
  date: string // YYYY-MM-DD, local
  time?: string // HH:MM; absent means all day
  durationMin: number
  color: ColorId
}

export type EventInput = { title: unknown; date: unknown; time?: unknown; durationMin?: unknown; color?: unknown }
export type Result = { ok: true; id: string } | { ok: false; error: string }

export const maxTitle = 200

// Validates untrusted input (form, AI tool call, storage). Returns the clean fields or an English error for the AI.
export function cleanEvent(input: EventInput): Omit<CalendarEvent, 'id'> | string {
  const title = typeof input.title === 'string' ? input.title.trim().slice(0, maxTitle) : ''
  if (!title) return 'title is required'
  const date = parseDateKey(input.date)
  if (!date) return 'date must be a real day as YYYY-MM-DD'
  let time: string | undefined
  if (input.time !== undefined && input.time !== null && input.time !== '') {
    time = parseTime(input.time)
    if (!time) return 'time must be HH:MM (24-hour)'
  }
  const duration = input.durationMin ?? 60
  if (typeof duration !== 'number' || !Number.isFinite(duration) || duration < 5 || duration > 1440) return 'durationMin must be between 5 and 1440'
  const color = colorIds.find(c => c === input.color) ?? 'blue'
  return { title, date, ...(time ? { time } : {}), durationMin: Math.round(duration), color }
}

// Keeps every valid stored event; a damaged entry is dropped instead of wiping the calendar.
export function parseEvents(raw: string | null): CalendarEvent[] {
  if (!raw) return []
  let data: unknown
  try { data = JSON.parse(raw) } catch { return [] }
  const list = data && typeof data === 'object' && 'events' in data && Array.isArray(data.events) ? data.events as unknown[] : []
  const seen = new Set<string>()
  return list.flatMap(item => {
    if (!item || typeof item !== 'object') return []
    const e = item as Partial<Record<keyof CalendarEvent, unknown>>
    if (typeof e.id !== 'string' || !e.id || seen.has(e.id)) return []
    const clean = cleanEvent({ title: e.title, date: e.date, time: e.time, durationMin: e.durationMin, color: e.color })
    if (typeof clean === 'string') return []
    seen.add(e.id)
    return [{ id: e.id, ...clean }]
  })
}

export const endTime = (e: CalendarEvent) => e.time ? minutesOf(e.time) + e.durationMin : 1440

// All-day first, then by start time, then title, so lists stay stable.
export const byStart = (a: CalendarEvent, b: CalendarEvent) =>
  a.date.localeCompare(b.date) || (a.time ?? '').localeCompare(b.time ?? '') || a.title.localeCompare(b.title)

export function eventsByDay(events: CalendarEvent[]) {
  const map = new Map<string, CalendarEvent[]>()
  for (const e of [...events].sort(byStart)) map.set(e.date, [...(map.get(e.date) ?? []), e])
  return map
}

// Events that have not ended yet, from now through the next `days` days.
export function upcoming(events: CalendarEvent[], days: number, now = new Date()) {
  const today = toKey(now)
  const last = addDays(today, Math.max(0, Math.floor(days)))
  const minute = minutesOf(toTime(now))
  return events
    .filter(e => e.date > today ? e.date < last : e.date === today && endTime(e) > minute)
    .sort(byStart)
}
