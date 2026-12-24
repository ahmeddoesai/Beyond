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

describe('wake word preference', () => {
  it('is Beyond unless a usable word was saved', () => {
    expect(parsePreferences('{"voice":true}').wakeWord).toBe('Beyond')
    expect(parsePreferences('{"wakeWord":"hey  atlas"}').wakeWord).toBe('Hey Atlas')
    for (const bad of ['""', '"the"', '"<b>x</b>"', '"a.*"', '7', 'null']) expect(parsePreferences(`{"wakeWord":${bad}}`).wakeWord).toBe('Beyond')
  })
})
