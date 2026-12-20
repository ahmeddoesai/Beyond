import { useSyncExternalStore } from 'react'
import { localStore, newId } from './dates'
import { cleanEvent, parseEvents, upcoming, type CalendarEvent, type EventInput, type Result } from './events'

const store = localStore('beyond.calendar.v1', 'calendar', parseEvents)
const save = (events: CalendarEvent[]) => store.set({ version: 1, events })
const failed = { ok: false, error: 'storage is full or blocked' } as const

export const useEvents = () => useSyncExternalStore(store.subscribe, store.get)

// Creates the event, or updates it when `id` names an existing one.
export function saveEvent(input: EventInput, id?: string): Result {
  const clean = cleanEvent(input)
  if (typeof clean === 'string') return { ok: false, error: clean }
  const events = store.get()
  const event = { id: id && events.some(e => e.id === id) ? id : newId(), ...clean }
  return save([...events.filter(e => e.id !== event.id), event]) ? { ok: true, id: event.id } : failed
}

export function deleteEvent(id: string): boolean {
  return save(store.get().filter(e => e.id !== id))
}

/** For the AI agent: works while the app is closed. */
export function addEvent(input: { title: string; date: string; time?: string; durationMin?: number }): Result {
  if (!input || typeof input !== 'object') return { ok: false, error: 'input must be an object' }
  return saveEvent({ title: input.title, date: input.date, time: input.time, durationMin: input.durationMin })
}

/** For the AI agent: events that have not ended, from now through the next `days` days (max 366). */
export function listUpcoming(days: number): CalendarEvent[] {
  const span = Number.isFinite(days) ? Math.min(366, Math.max(1, days)) : 7
  return upcoming(store.get(), span).map(e => ({ ...e }))
}
