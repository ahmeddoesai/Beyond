import { useEffect, useRef } from 'react'
import { alertKey, dueNow } from './model'
import { store } from './store'

const firedKey = 'beyond.reminders.fired.v1'

function readFired(): Set<string> {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(firedKey) ?? '[]')
    return new Set(Array.isArray(data) ? data.filter((k): k is string => typeof k === 'string') : [])
  } catch {
    return new Set()
  }
}

/** Calls `onDue` once per reminder when its due time passes: every 15 s and when the tab becomes visible. Mount once. */
export function useReminderClock(onDue: (r: { id: string; title: string }) => void) {
  const callback = useRef(onDue)
  useEffect(() => { callback.current = onDue })

  useEffect(() => {
    // Without storage, this session's memory still stops repeats.
    let session = new Set<string>()
    const check = () => {
      const reminders = store.get()
      const fired = new Set([...readFired(), ...session])
      const due = dueNow(reminders, fired, Date.now())
      if (!due.length) return
      const live = new Set(reminders.map(alertKey))
      // Remember only keys of reminders that still exist, so the list stays small.
      session = new Set([...fired, ...due.map(alertKey)].filter(k => live.has(k)))
      try { localStorage.setItem(firedKey, JSON.stringify([...session])) } catch { /* memory set still applies */ }
      for (const r of due) callback.current({ id: r.id, title: r.title })
    }
    const visible = () => { if (document.visibilityState === 'visible') check() }
    check()
    const timer = setInterval(check, 15_000)
    document.addEventListener('visibilitychange', visible)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [])
}
