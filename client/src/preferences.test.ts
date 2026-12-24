import { describe, expect, it } from 'vitest'
import { parsePreferences } from './preferences'

describe('voice activation preference', () => {
  it('stays off unless it was turned on, also for settings saved before it existed', () => {
    expect(parsePreferences(null).voice).toBe(false)
    expect(parsePreferences('{"lang":"ar","sounds":false}').voice).toBe(false)
    expect(parsePreferences('{"voice":"yes"}').voice).toBe(false)
    expect(parsePreferences('{"voice":true}').voice).toBe(true)
  })
})
