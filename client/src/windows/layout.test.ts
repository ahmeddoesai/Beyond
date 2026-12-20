import { describe, expect, it } from 'vitest'
import { adjust, decodeLayout, edges, fit, front, update, type DesktopWindow } from './layout'

const size = { w: 1200, h: 740 }
const box = { x: 120, y: 64, w: 480, h: 352 }

describe('window geometry', () => {
  it('clamps movement to each edge', () => {
    expect(adjust(box, size, 'move', -800, -500)).toEqual({ ...box, x: 0, y: 0 })
    expect(adjust(box, size, 'move', 900, 900)).toEqual({ ...box, x: 720, y: 388 })
  })

  it('holds the opposite side fixed through corner resizes', () => {
    expect(adjust(box, size, 'nw', -800, -500)).toEqual({ x: 0, y: 0, w: 600, h: 416 })
    expect(adjust(box, size, 'nw', 900, 900)).toEqual({ x: 320, y: 120, w: 280, h: 296 })
    expect(adjust(box, size, 'se', 900, 900)).toEqual({ ...box, w: 1080, h: 676 })
  })

  it('keeps all handles bounded on small or rotated screens', () => {
    for (const area of [size, { w: 260, h: 140 }, { w: 340, h: 680 }]) {
      const start = fit(box, area)
      for (const handle of edges) {
        for (const delta of [2000, -2000]) {
          const result = adjust(start, area, handle, delta, delta)
          expect(fit(result, area)).toEqual(result)
        }
      }
    }
    expect(fit(box, size)).toEqual(box)
  })
})

describe('guest windows', () => {
  const notes: DesktopWindow = { ...box, id: 'notes', minimized: false, maximized: false }
  const timer: DesktopWindow = { ...box, id: 'timer', minimized: false, maximized: false }

  it('opens once, toggles the active app, restores and closes', () => {
    const open = update([], { type: 'open', id: 'notes', size })
    expect(open).toHaveLength(1)
    expect(update(open, { type: 'open', id: 'notes', size })).toEqual(open)
    const hidden = update(open, { type: 'toggle', id: 'notes', size })
    expect(front(hidden)).toBeUndefined()
    expect(update(hidden, { type: 'toggle', id: 'notes', size })).toEqual(open)
    expect(update(open, { type: 'close', id: 'notes' })).toEqual([])
  })

  it('preserves z-order and floating bounds after reload and restore', () => {
    const focused = update([notes, timer], { type: 'focus', id: 'notes' })
    const maximized = update(focused, { type: 'maximize', id: 'notes' })
    const hidden = update(maximized, { type: 'minimize', id: 'notes' })
    expect(front(hidden)).toBe('timer')
    const reloaded = decodeLayout(JSON.stringify(hidden))
    expect(reloaded).toEqual([timer, { ...notes, minimized: true, maximized: true }])
    const restored = update(reloaded, { type: 'open', id: 'notes', size })
    expect(update(restored, { type: 'maximize', id: 'notes' })).toEqual(focused)
  })

  it('ignores corrupt and unknown records without exposing arbitrary settings', () => {
    expect(decodeLayout('invalid')).toEqual([])
    expect(decodeLayout(null)).toEqual([])
    const raw = [{ ...notes, id: 'other' }, { ...timer, x: '0' }, { ...notes, extra: 1 }, notes, null]
    expect(decodeLayout(JSON.stringify(raw))).toEqual([notes])
  })
})
