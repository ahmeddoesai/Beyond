import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { afterWake, confirm, elsewhere } from './wake'
import { naming, spellings, tidyWord, wordProblem } from './word'

const tokens = readFileSync(new URL('../../../public/voice/wake-tokens.txt', import.meta.url), 'utf8')

describe('choosing a wake word', () => {
  it('accepts one or two words in English letters and keeps them tidy', () => {
    for (const word of ['Beyond', 'jarvis', 'Computer', 'Nova', 'friday', ' hey   ATLAS ']) expect(wordProblem(word)).toBeNull()
    expect(tidyWord(' hey   ATLAS ')).toBe('Hey Atlas')
  })
  it('says why others do not work', () => {
    for (const word of ['', 'بيوند', 'R2D2', 'Jean-Luc', 'one two three', 'café']) expect(wordProblem(word)).toBe('letters')
    for (const word of ['Bo', 'Max', 'A B']) expect(wordProblem(word)).toBe('short')
    for (const word of ['okay', 'Hello', 'hey you', 'What']) expect(wordProblem(word)).toBe('common')
    expect(wordProblem('Supercalifragilistic Computer')).toBe('long')
  })
  it('puts the word where the interface quotes it, and nowhere else', () => {
    expect(naming('Say “Beyond” to Beyond AI. “Beyond, why?” قل «Beyond»', 'Nova')).toBe('Say “Nova” to Beyond AI. “Nova, why?” قل «Nova»')
  })
})

describe('spelling a word for the spotter', () => {
  it('keeps the two tested spellings of Beyond', () => {
    expect(spellings('Beyond', tokens)).toEqual(['▁BE Y ON D', '▁BE Y O ND'])
  })
  it('spells other words with pieces the model has', () => {
    const pieces = new Set(tokens.split('\n').map(line => line.split(' ')[0]))
    expect(spellings('Jarvis', tokens)[0]).toBe('▁JA R VI S')
    expect(spellings('Hey Atlas', tokens)[0]).toBe('▁HE Y ▁AT LA S')
    for (const word of ['Quartz', 'Zyxwvu', 'Phoenix']) for (const line of spellings(word, tokens)) expect(line.split(' ').every(piece => pieces.has(piece))).toBe(true)
  })
})

describe('questions to a chosen name', () => {
  it.each([
    ['Jarvis, how does a black hole work?', 'Jarvis', 'How does a black hole work?'],
    ['Jervis what is quantum computing?', 'Jarvis', 'What is quantum computing?'],
    ['Oh Nova, what is the time?', 'Nova', 'What is the time?'],
    ['Hey Atlas, explain the water cycle.', 'Hey Atlas', 'Explain the water cycle.'],
    ['Atlas explain the water cycle.', 'Hey Atlas', 'Explain the water cycle.'],
    ['Kay Atlas, explain the water cycle.', 'Hey Atlas', 'Explain the water cycle.'],
    ['Hey, at last explain the water cycle.', 'Hey Atlas', 'Explain the water cycle.'],
    ['Fry day, the water cycle, explain it.', 'Friday', 'The water cycle, explain it.'],
  ])('takes the name off “%s”', (text, word, question) => { expect(afterWake(text, word)).toBe(question) })

  it('leaves out ordinary sentences it can tell', () => {
    expect(afterWake('Friday and Saturday are booked.', 'Friday')).toBeNull()
    expect(elsewhere('Friday and Saturday are booked.', 'Friday')).toBe(true)
    expect(afterWake('Computers are getting faster.', 'Computer')).toBeNull()
    expect(elsewhere('We met on Friday after the game.', 'Friday')).toBe(true)
    expect(elsewhere('Friday, is it going to rain?', 'Friday')).toBe(false)
    expect(elsewhere('The computer is broken again.', 'Computer')).toBe(true)
    expect(confirm('The computer is broken again.', 'Is broken again', 'Computer')).toBeNull()
  })
  it('does not borrow the rules or the name of Beyond', () => {
    expect(afterWake('Nova the water cycle, explain it.', 'Nova')).toBe('The water cycle, explain it.')
    expect(afterWake('Beyond, what is gravity?', 'Nova')).toBeNull()
  })
  it('asks only when the transcript opens with the name, something close to it, or the question', () => {
    expect(confirm('Jarvis, how does a black hole work?', 'How does a black hole work?', 'Jarvis')).toBe('How does a black hole work?')
    expect(confirm('Travis how does a black hole work?', 'How does a black hole work?', 'Jarvis')).toBe('How does a black hole work?')
    expect(confirm('How does a black hole work?', 'How does a black hole work?', 'Jarvis')).toBe('How does a black hole work?')
    expect(confirm('Good morning everyone, did you sleep well?', 'Did you sleep well?', 'Jarvis')).toBeNull()
    expect(confirm('I will ask Jarvis what he thinks.', 'What he thinks', 'Jarvis')).toBeNull()
    expect(confirm('جارفيس، كيف يعمل الثقب الأسود؟', '', 'Jarvis')).toContain('كيف يعمل الثقب الأسود')
  })
})
