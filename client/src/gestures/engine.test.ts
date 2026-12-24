import { describe, expect, it } from 'vitest'
import { assignSides, nearTarget, toScreen } from './engine'
import type { DetectedHand } from './hand.worker'

it('keeps both cursors on the same wrists through label changes and a missing hand', () => {
  const last = { left: { x: .8, y: .5 }, right: { x: .2, y: .5 } }
  const left: DetectedHand = { points: [[.79, .52]], label: 'Left', score: .9 }
  const right: DetectedHand = { points: [[.19, .48]], label: 'Right', score: .9 }
  expect(assignSides([right, left], last)).toEqual({ left, right })
  expect(assignSides([left], last)).toEqual({ left })
  expect(assignSides([left, right], { left: last.left })).toEqual({ left, right })
})

it('can reach a screen edge while the pinch stays inside the camera view', () => {
  const screen = { w: 1280, h: 720 }
  expect(toScreen([.92,.5], screen, screen, .84).x).toBeCloseTo(0)
  expect(toScreen([.92,.5], screen, screen).x).toBeCloseTo(102.4)
})

// Just enough of an element for the aim assist: `closest` answers like the real thing would.
const empty = { closest: () => null } as unknown as Element
const button = { closest: (sel: string) => sel.includes('button') && !sel.includes('data-no-hand') ? button : null } as unknown as HTMLElement

describe('aim assist', () => {
  it('picks a button just beside the pointer, not one far away', () => {
    const at = (p: { x: number }) => p.x >= 120 ? button : empty
    expect(nearTarget({ x: 100, y: 50 }, at)).toBe(button) // 20 px away
    expect(nearTarget({ x: 80, y: 50 }, at)).toBeNull() // 40 px away
  })
  it('leaves a pointer that is already on a target alone', () => {
    expect(nearTarget({ x: 0, y: 0 }, () => button)).toBeNull()
  })
})
