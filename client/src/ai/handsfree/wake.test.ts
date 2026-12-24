import { describe, expect, it } from 'vitest'
import { afterWake, confirm, elsewhere } from './wake'

describe('afterWake', () => {
  it.each([
    ['Beyond, how does a black hole work?', 'How does a black hole work?'],
    ['beyond what is quantum computing', 'What is quantum computing'],
    ['Beyond... Explain photosynthesis.', 'Explain photosynthesis.'],
    ['Hey Beyond, make that simpler', 'Make that simpler'],
    ['Beyond, the capital of Japan?', 'The capital of Japan?'],
    ['Beyond. Beyond, what is DNS?', 'What is DNS?'],
    ['بيوند، ما هو الثقب الأسود؟', 'ما هو الثقب الأسود؟'],
    ['Beyond', ''],
    ['Beyond…', ''],
  ])('%s', (text, question) => expect(afterWake(text)).toBe(question))

  it.each([
    'Beyond the mountains there is a small village.', 'Beyond that, we should check the budget.', 'Beyond what we did last year',
    'Beyond a doubt, that was the best one.', 'The answer lies beyond the horizon.', 'Beyoncé released a new album.',
    'Be on time tomorrow.', 'What is the capital of Japan?', '',
  ])('ignores: %s', text => expect(afterWake(text)).toBeNull())
})

describe('confirm', () => {
  it('prefers the better transcript', () => {
    expect(confirm('Beyond, how does DNS work?', 'how does tea and S work')).toBe('How does DNS work?')
  })
  it('keeps the question when only the name was misheard', () => {
    expect(confirm('Leon, what is quantum computing?', 'what is quantum computing')).toBe('What is quantum computing?')
    expect(confirm('Bjorn, what lies beyond the solar system?', 'what lies beyond the solar system')).toBe('What lies beyond the solar system?')
    expect(confirm('How do vaccines work?', 'how do vaccines work')).toBe('How do vaccines work?')
  })
  it('drops ordinary sentences that contain the word', () => {
    expect(confirm('The answer lies beyond the horizon.', 'the horizon')).toBeNull()
    expect(confirm('Beyond the mountains there is a village.', 'the mountains there is a village')).toBeNull()
    expect(confirm('Be on time tomorrow morning, please.', 'time tomorrow morning please')).toBeNull()
    expect(confirm('Beyoncé released a new album.', 'say released a new album')).toBeNull()
    expect(confirm('Beyoncé, how does a black hole work?', 'how does a black hole work')).toBe('How does a black hole work?')
  })
  it('falls back to the on-device words when the transcript is empty', () => {
    expect(confirm('', 'explain gravity')).toBe('Explain gravity')
    expect(confirm('Beyond.', '')).toBeNull()
    // Arabic has no on-device words to compare with, so a name in Latin letters must not end the question.
    expect(confirm('يا Beyond، كيف يعمل الثقب الأسود؟', '')).toContain('كيف يعمل الثقب الأسود')
  })
})

describe('a small word read in front of the name', () => {
  it('still counts as being spoken to', () => {
    expect(afterWake('A Beyond How far away is the moon?')).toBe('How far away is the moon?')
    expect(elsewhere('A Beyond How far away is the moon?')).toBe(false)
    expect(elsewhere('It’s beyond how do volcanoes erupt?')).toBe(false)
    for (const text of ['It was beyond my wildest dreams.', 'It is beyond what we expected.', 'The view goes on beyond the river.']) expect(elsewhere(text)).toBe(true)
  })
  it('does not let ordinary sentences through', () => {
    for (const text of ['And beyond that, we should check the budget.', 'The beyond the mountains road is closed.', 'Go beyond what we did last year.', 'It was beyond my wildest dreams.']) expect(afterWake(text)).toBeNull()
  })
})

describe('confirm, knowing about the pause', () => {
  it('keeps a question asked after a pause, whatever word it starts with', () => {
    expect(confirm('Beyond my laptop is slow, what should I do?', 'My laptop is slow, what should I do?', true)).toBe('My laptop is slow, what should I do?')
    expect(confirm('Beyond my laptop is slow, what should I do?', 'My laptop is slow, what should I do?')).toBeNull()
  })
  it('does not count a pause that comes a word later', () => {
    expect(confirm('Beyond that we should check the budget.', 'We should check the budget.', true)).toBeNull()
  })
  it('asks nothing when the name is missing and the rest is no question', () => {
    for (const [server, local] of [['Bed and breakfast is included in the price.', 'Breakfast is included in the price.'], ['Be honest with me, did you like it?', 'With me, did you like it?'], ['Bianca is coming to dinner tonight.', 'Is coming to dinner tonight.']] as const)
      expect(confirm(server, local)).toBeNull()
    expect(confirm('Leon, is it going to rain?', 'is it going to rain')).toBe('Is it going to rain?')
  })
  it('takes “be on” before a question as the name', () => {
    expect(elsewhere('Be on how do airplanes fly?')).toBe(false)
    expect(elsewhere('Be on time tomorrow morning')).toBe(true)
    expect(confirm('Be on how do airplanes fly?', 'How do airplanes fly?')).toBe('How do airplanes fly?')
  })
})
