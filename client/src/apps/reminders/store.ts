import { useSyncExternalStore } from 'react'
import { localStore, newId } from '../calendar/dates'
import { cleanReminder, isOverdue, parseReminders, upcomingReminders, type Reminder, type ReminderInput } from './model'

export type Result = { ok: true; id: string } | { ok: false; error: string }

export const store = localStore('beyond.reminders.v1', 'reminders', parseReminders)
const save = (reminders: Reminder[]) => store.set({ version: 1, reminders })
const failed = { ok: false, error: 'storage is full or blocked' } as const

export const useReminders = () => useSyncExternalStore(store.subscribe, store.get)

// Creates the reminder, or updates it when `id` names an existing one (keeping its completion state).
export function saveReminder(input: ReminderInput, id?: string): Result {
  const clean = cleanReminder(input)
  if (typeof clean === 'string') return { ok: false, error: clean }
  const all = store.get()
  const old = all.find(r => r.id === id)
  const now = Date.now()
  const reminder: Reminder = {
    ...clean,
    id: old?.id ?? newId(),
    done: old?.done ?? false,
    ...(old?.doneAt ? { doneAt: old.doneAt } : {}),
    created: old?.created ?? now,
    setAt: old && old.due === clean.due ? old.setAt : now,
  }
  const next = old ? all.map(r => r.id === old.id ? reminder : r) : [...all, reminder]
  return save(next) ? { ok: true, id: reminder.id } : failed
}

export function setDone(id: string, done: boolean): boolean {
  return save(store.get().map(r => r.id !== id ? r : done ? { ...r, done, doneAt: Date.now() } : { ...r, done, doneAt: undefined }))
}

export function deleteReminder(id: string): boolean {
  return save(store.get().filter(r => r.id !== id))
}

/** For the AI agent: works while the app is closed. `due` is a local ISO date or datetime. */
export function addReminder(input: { title: string; due?: string; note?: string }): Result {
  if (!input || typeof input !== 'object') return { ok: false, error: 'input must be an object' }
  return saveReminder({ title: input.title, due: input.due, note: input.note })
}

/** For the AI agent: open reminders that are overdue or due within the next `days` days (max 366). */
export function listUpcoming(days: number) {
  const span = Number.isFinite(days) ? Math.min(366, Math.max(1, days)) : 7
  const now = new Date()
  return upcomingReminders(store.get(), span, now).map(r => ({
    id: r.id, title: r.title, due: r.due, overdue: isOverdue(r, now),
    ...(r.note ? { note: r.note } : {}), ...(r.priority ? { priority: r.priority } : {}),
  }))
}
