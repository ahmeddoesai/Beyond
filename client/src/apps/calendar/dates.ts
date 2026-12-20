// Pure local-date helpers shared by Calendar and Reminders. Keys are local calendar days ('YYYY-MM-DD').
export type Lang = 'en' | 'ar'

const pad = (n: number) => String(n).padStart(2, '0')

export const toKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const toTime = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`

export function fromKey(key: string): Date {
  const [y = 0, m = 1, d = 1] = key.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export const addDays = (key: string, days: number) => {
  const d = fromKey(key)
  d.setDate(d.getDate() + days)
  return toKey(d)
}

// Returns the key only when it names a real day, so '2026-02-30' is rejected.
export function parseDateKey(value: unknown): string | undefined {
  if (typeof value !== 'string') return
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim())
  if (!m) return
  const key = `${m[1]}-${m[2]}-${m[3]}`
  return toKey(fromKey(key)) === key ? key : undefined
}

// Accepts 'H:MM', 'HH:MM' and 'HH:MM:SS'; returns 'HH:MM'.
export function parseTime(value: unknown): string | undefined {
  if (typeof value !== 'string') return
  const m = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(value.trim())
  if (!m) return
  const h = Number(m[1]), min = Number(m[2])
  return h < 24 && min < 60 ? `${pad(h)}:${pad(min)}` : undefined
}

export const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))

export function shiftTime(time: string, delta: number) {
  const total = (((minutesOf(time) + delta) % 1440) + 1440) % 1440
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`
}

// Weeks start on the locale's first day (0 = Sunday). Falls back to Sunday for English, Saturday for Arabic.
export function firstWeekday(lang: Lang): number {
  const fallback = lang === 'ar' ? 6 : 0
  try {
    const locale = new Intl.Locale(lang) as Intl.Locale & { getWeekInfo?: () => { firstDay?: unknown }; weekInfo?: { firstDay?: unknown } }
    const day = (locale.getWeekInfo?.() ?? locale.weekInfo)?.firstDay
    return typeof day === 'number' && day >= 1 && day <= 7 ? day % 7 : fallback
  } catch {
    return fallback
  }
}

export type GridDay = { key: string; day: number; inMonth: boolean }

// Whole weeks covering the month, starting on firstDay. RTL only mirrors the layout, not this order.
export function monthGrid(year: number, month: number, firstDay: number): GridDay[][] {
  const first = new Date(year, month, 1)
  const lead = (first.getDay() - firstDay + 7) % 7
  const days = new Date(year, month + 1, 0).getDate()
  const weeks: GridDay[][] = []
  for (let i = 0; i < Math.ceil((lead + days) / 7) * 7; i++) {
    const d = new Date(year, month, 1 - lead + i)
    if (i % 7 === 0) weeks.push([])
    weeks.at(-1)!.push({ key: toKey(d), day: d.getDate(), inMonth: d.getMonth() === month })
  }
  return weeks
}

export const intlLocale = (lang: Lang) => lang === 'ar' ? 'ar-u-ca-gregory' : 'en-u-ca-gregory'

export function newId() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`
}

// Tells open apps (and the AI context) that a store changed.
export function announce(store: 'calendar' | 'reminders') {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('beyond:data-changed', { detail: { store } }))
}

// A tiny localStorage-backed store with a memory fallback for private browsing, usable with useSyncExternalStore.
export function localStore<T>(key: string, store: 'calendar' | 'reminders', parse: (raw: string | null) => T) {
  let memory: string | null = null
  let cache: { raw: string | null; value: T } | undefined
  const read = () => {
    try { return localStorage.getItem(key) } catch { return memory }
  }
  return {
    get(): T {
      const raw = read()
      if (!cache || cache.raw !== raw) cache = { raw, value: parse(raw) }
      return cache.value
    },
    // false when storage refused the write (full or blocked); the caller reports it.
    set(value: unknown): boolean {
      const raw = JSON.stringify(value)
      let ok = true
      try { localStorage.setItem(key, raw) } catch {
        try { localStorage.getItem(key); ok = false } catch { memory = raw }
      }
      if (ok) announce(store)
      return ok
    },
    subscribe(onChange: () => void) {
      const changed = (e: Event) => {
        if (e instanceof StorageEvent ? e.key === key || e.key === null : (e as CustomEvent<{ store?: string }>).detail?.store === store) onChange()
      }
      window.addEventListener('beyond:data-changed', changed)
      window.addEventListener('storage', changed)
      return () => {
        window.removeEventListener('beyond:data-changed', changed)
        window.removeEventListener('storage', changed)
      }
    },
  }
}
