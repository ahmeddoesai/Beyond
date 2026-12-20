import { describe, expect, it } from 'vitest'
import { cleanReminder, counts, dueAt, dueNow, filterList, isOverdue, parseDue, parseReminders, upcomingReminders, type Reminder } from './model'

const at = (d: number, h = 0, m = 0) => new Date(2026, 11, d, h, m)
const r = (id: string, extra: Partial<Reminder> = {}): Reminder =>
  ({ id, title: id, done: false, created: at(1).getTime(), setAt: at(1).getTime(), ...extra })

describe('due dates', () => {
  it('parses local dates and datetimes', () => {
    expect(parseDue('2026-12-21')).toBe('2026-12-21')
    expect(parseDue('2026-12-21T9:05')).toBe('2026-12-21T09:05')
    expect(parseDue('2026-12-21 18:30:15.250')).toBe('2026-12-21T18:30')
    const utc = new Date(Date.UTC(2026, 11, 21, 6, 0))
    const local = `${utc.getFullYear()}-12-${String(utc.getDate()).padStart(2, '0')}T${String(utc.getHours()).padStart(2, '0')}:00`
    expect(parseDue('2026-12-21T06:00:00Z')).toBe(local)
    for (const bad of ['2026-12-32', '2026-12-21T25:00', 'tomorrow', '', 7, undefined]) expect(parseDue(bad)).toBeUndefined()
  })

  it('knows when something is overdue', () => {
    const now = at(20, 13)
    expect(isOverdue(r('a', { due: '2026-12-20T12:59' }), now)).toBe(true)
    expect(isOverdue(r('b', { due: '2026-12-20T13:01' }), now)).toBe(false)
    expect(isOverdue(r('c', { due: '2026-12-20' }), now)).toBe(false) // all day: until the day ends
    expect(isOverdue(r('d', { due: '2026-12-19' }), now)).toBe(true)
    expect(isOverdue(r('e', { due: '2026-12-19', done: true }), now)).toBe(false)
    expect(dueAt('2026-12-20')).toBe(at(20, 9).getTime())
  })

  it('fires once, when due passes, and again after rescheduling', () => {
    const now = at(20, 13).getTime()
    const list = [
      r('due', { due: '2026-12-20T12:59' }),
      r('future', { due: '2026-12-20T13:30' }),
      r('done', { due: '2026-12-20T12:00', done: true }),
      r('savedLate', { due: '2026-12-20T10:00', setAt: at(20, 11).getTime() }),
      r('now', { due: '2026-12-20T13:00', setAt: at(20, 13).getTime() + 30_000 }),
      r('undated'),
      r('stale', { due: '2026-12-19T12:00' }),
    ]
    expect(dueNow(list, new Set(), now).map(x => x.id)).toEqual(['due', 'now'])
    expect(dueNow(list, new Set(['due|2026-12-20T12:59']), now).map(x => x.id)).toEqual(['now'])
    expect(dueNow([r('due', { due: '2026-12-20T12:58' })], new Set(['due|2026-12-20T12:59']), now)).toHaveLength(1)
  })
})

describe('lists', () => {
  const now = at(20, 13)
  const list = [
    r('overdue', { due: '2026-12-18' }),
    r('today', { due: '2026-12-20T15:00', priority: 'high' }),
    r('todayAllDay', { due: '2026-12-20' }),
    r('next', { due: '2026-12-24T08:00' }),
    r('later', { due: '2027-02-01' }),
    r('loose', { priority: 'low' }),
    r('looseHigh', { priority: 'high' }),
    r('done1', { done: true, doneAt: 5 }),
    r('done2', { done: true, doneAt: 9, due: '2026-12-20' }),
  ]

  it('filters and orders smart lists', () => {
    const ids = (l: Parameters<typeof filterList>[0]) => filterList(l, list, now).map(x => x.id)
    expect(ids('today')).toEqual(['overdue', 'todayAllDay', 'today'])
    expect(ids('scheduled')).toEqual(['overdue', 'todayAllDay', 'today', 'next', 'later'])
    expect(ids('all')).toEqual(['overdue', 'todayAllDay', 'today', 'next', 'later', 'looseHigh', 'loose'])
    expect(ids('completed')).toEqual(['done2', 'done1'])
    expect(counts(list, now)).toEqual({ today: 3, scheduled: 5, all: 7, completed: 2 })
    expect(upcomingReminders(list, 7, now).map(x => x.id)).toEqual(['overdue', 'todayAllDay', 'today', 'next'])
  })
})

describe('validation', () => {
  it('cleans untrusted input', () => {
    expect(cleanReminder({ title: ' Call mum ', due: '2026-12-21T9:00', note: '  ', priority: 'urgent' }))
      .toEqual({ title: 'Call mum', due: '2026-12-21T09:00' })
    expect(cleanReminder({ title: 'x', note: 'hi', priority: 'high' })).toEqual({ title: 'x', note: 'hi', priority: 'high' })
    expect(cleanReminder({ title: '' })).toBe('title is required')
    expect(cleanReminder({ title: 'x', due: 'soon' })).toMatch(/due/)
    expect(cleanReminder({ title: 'x', note: 4 })).toMatch(/note/)
  })

  it('keeps valid stored reminders and drops damaged ones', () => {
    expect(parseReminders('nope')).toEqual([])
    const raw = JSON.stringify({ version: 1, reminders: [
      { id: 'a', title: 'Ok', done: true, doneAt: 7, created: 1, due: '2026-12-21' },
      { id: 'a', title: 'Dup', done: false, created: 1 },
      { id: 'b', title: 'No state', created: 1 },
      { id: 'c', title: 'Bad due', done: false, created: 1, due: '2026-99-01' },
      { id: 'd', title: 'Open', done: false, doneAt: 3, created: 2, setAt: 'x', priority: 'medium' },
      'junk',
    ] })
    expect(parseReminders(raw)).toEqual([
      { id: 'a', title: 'Ok', due: '2026-12-21', done: true, doneAt: 7, created: 1, setAt: 1 },
      { id: 'd', title: 'Open', priority: 'medium', done: false, created: 2, setAt: 2 },
    ])
  })
})
