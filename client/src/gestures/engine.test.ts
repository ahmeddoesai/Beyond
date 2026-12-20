import { describe, expect, it } from 'vitest'
import { nearTarget } from './engine'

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
