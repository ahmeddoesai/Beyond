import { describe, expect, it } from 'vitest'
import { AiError } from '../api'
import { heard, rescue } from './session'

describe('when the transcript is in', () => {
  it('asks the question without the wake word', () => {
    expect(heard('Beyond, what is gravity?', 'what is gravity', 'en', false)).toEqual({ text: 'What is gravity?' })
  })
  it('says so when nothing was heard, instead of going quiet (mostly Arabic)', () => {
    for (const nothing of ['', ' … ', 'Beyond.']) expect(heard(nothing, '', 'ar', false)).toEqual({ notice: 'لم أسمع شيئًا. حاول مرة أخرى.' })
  })
  it('lets an ordinary sentence pass without a word', () => {
    expect(heard('We went beyond the hills yesterday.', 'the hills yesterday', 'en', false)).toBeNull()
  })
})

describe('when the question cannot be transcribed', () => {
  it('asks with the on-device words if the service is out of reach', () => {
    for (const code of ['network', 'timeout', 'cancelled', 'provider_unavailable'] as const) {
      expect(rescue(new AiError(code), 'What is gravity?', 'en')).toEqual({ text: 'What is gravity?' })
    }
  })
  it('says so when credits have run out, even with words to ask', () => {
    expect(rescue(new AiError('quota_exceeded'), 'What is gravity?', 'en')).toEqual({ notice: expect.stringContaining('credits') })
  })
  it('never invents a question without on-device words (Arabic)', () => {
    expect(rescue(new AiError('cancelled'), '', 'ar')).toEqual({ notice: expect.stringContaining('وقتًا طويلًا') })
  })
})
