import { describe, expect, it } from 'vitest'
import { addDays, firstWeekday, fromKey, monthGrid, parseDateKey, parseTime, shiftTime } from './dates'
import { cleanEvent, eventsByDay, parseEvents, upcoming, type CalendarEvent } from './events'

describe('month grid', () => {
  it.each([
    [0, '2026-11-29', '2027-01-02'], // Sunday first (en)
    [1, '2026-11-30', '2027-01-03'], // Monday first
    [6, '2026-11-28', '2027-01-01'], // Saturday first (ar)
  ])('starts weeks on day %i', (firstDay, start, end) => {
    const weeks = monthGrid(2026, 11, firstDay)
    expect(weeks).toHaveLength(5)
    expect(weeks.every(w => w.length === 7 && fromKey(w[0]!.key).getDay() === firstDay)).toBe(true)
    expect(weeks[0]![0]!.key).toBe(start)
    expect(weeks.at(-1)!.at(-1)!.key).toBe(end)
    const inMonth = weeks.flat().filter(d => d.inMonth)
    expect(inMonth.map(d => d.day)).toEqual(Array.from({ length: 31 }, (_, i) => i + 1))
  })

  it('uses only the weeks it needs', () => {
    expect(monthGrid(2026, 1, 0)).toHaveLength(4) // Feb 2026 starts on Sunday
    expect(monthGrid(2026, 1, 1)).toHaveLength(5)
    expect(monthGrid(2026, 7, 0)).toHaveLength(6) // Aug 2026 starts on Saturday
  })

  it('reads the locale first weekday', () => {
    expect(firstWeekday('en')).toBe(0)
    expect(firstWeekday('ar')).toBe(6)
  })
})

describe('dates', () => {
  it('validates real days and times', () => {
    expect(parseDateKey('2026-12-31')).toBe('2026-12-31')
    expect(parseDateKey(' 2028-02-29 ')).toBe('2028-02-29')
    for (const bad of ['2026-02-29', '2026-13-01', '2026-2-3', '20261201', '', 5, null]) expect(parseDateKey(bad)).toBeUndefined()
    expect(parseTime('9:05')).toBe('09:05')
    expect(parseTime('23:59:30')).toBe('23:59')
    for (const bad of ['24:00', '12:60', '9', 'noon', 900]) expect(parseTime(bad)).toBeUndefined()
  })

  it('shifts across day and month edges', () => {
    expect(shiftTime('23:50', 15)).toBe('00:05')
    expect(shiftTime('00:05', -15)).toBe('23:50')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
  })
})

describe('events', () => {
  it('validates untrusted input', () => {
    expect(cleanEvent({ title: '  Demo  ', date: '2026-12-21', time: '9:30' }))
      .toEqual({ title: 'Demo', date: '2026-12-21', time: '09:30', durationMin: 60, color: 'blue' })
    expect(cleanEvent({ title: 'Trip', date: '2026-12-21', time: '', durationMin: 90.4, color: 'pink' }))
      .toEqual({ title: 'Trip', date: '2026-12-21', durationMin: 90, color: 'pink' })
    expect(cleanEvent({ title: ' ', date: '2026-12-21' })).toBe('title is required')
    expect(cleanEvent({ title: 'x', date: 'tomorrow' })).toMatch(/date/)
    expect(cleanEvent({ title: 'x', date: '2026-12-21', time: '25:00' })).toMatch(/time/)
    expect(cleanEvent({ title: 'x', date: '2026-12-21', durationMin: 0 })).toMatch(/durationMin/)
    expect(cleanEvent({ title: 'x', date: '2026-12-21', durationMin: '30' })).toMatch(/durationMin/)
  })

  it('keeps valid stored events and drops damaged ones', () => {
    expect(parseEvents('{oops')).toEqual([])
    expect(parseEvents('[1,2]')).toEqual([])
    const raw = JSON.stringify({ version: 1, events: [
      { id: 'a', title: 'Ok', date: '2026-12-21', durationMin: 30, color: 'green' },
      { id: 'a', title: 'Duplicate', date: '2026-12-21', durationMin: 30, color: 'green' },
      { id: 'b', title: 'Bad day', date: '2026-02-31', durationMin: 30, color: 'green' },
      { title: 'No id', date: '2026-12-21', durationMin: 30 },
      null,
    ] })
    expect(parseEvents(raw)).toEqual([{ id: 'a', title: 'Ok', date: '2026-12-21', durationMin: 30, color: 'green' }])
  })

  it('lists what has not ended yet', () => {
    const e = (id: string, date: string, time?: string, durationMin = 60): CalendarEvent => ({ id, title: id, date, time, durationMin, color: 'blue' })
    const events = [e('later', '2026-12-25'), e('ended', '2026-12-20', '09:00'), e('running', '2026-12-20', '12:30'),
      e('allday', '2026-12-20'), e('past', '2026-12-19'), e('far', '2026-12-28')]
    const now = new Date(2026, 11, 20, 13, 0)
    expect(upcoming(events, 7, now).map(x => x.id)).toEqual(['allday', 'running', 'later'])
    expect(upcoming(events, 1, now).map(x => x.id)).toEqual(['allday', 'running'])
    expect(eventsByDay(events).get('2026-12-20')!.map(x => x.id)).toEqual(['allday', 'ended', 'running'])
  })
})
