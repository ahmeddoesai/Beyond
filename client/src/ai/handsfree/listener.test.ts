import { describe, expect, it } from 'vitest'
import { FRAME, Listener, RATE, type Heard } from './listener'
import type { Lang } from '../types'

const MS = FRAME * 1_000 / RATE
type Script = { /** [starts, ends) in ms when the voice detector reports speech. */ speech: [number, number][]; /** How far the spotter must have listened to report the name, and where the name was. */ name?: { at: number; start: number; end: number }; total: number }

/** Play a scripted timeline. `hear` transcribes a clip given its start and end on that timeline. */
function play({ speech, name, total }: Script, hear: (from: number, to: number) => string, lang: Lang = 'en', act?: (l: Listener, ms: number) => void, word?: string) {
  const events: (Heard & { at: number })[] = []
  let now = 0, base = 0, fed = 0
  const listener = new Listener({
    speech: () => speech.some(([from, to]) => now >= from && now < to),
    wake: (audio, begin) => {
      const before = begin ? base = now + MS - audio.length / RATE * 1_000 : fed
      fed = before + audio.length / RATE * 1_000
      // Like the real one, it answers once it has been fed enough, and only for a name it heard from the start.
      return name && name.start >= base && before < name.at && fed >= name.at ? { start: (name.start - base) / 1_000, end: (name.end - base) / 1_000 } : null
    },
    // Every sample carries its own time, so a clip says which part of the timeline it is.
    words: audio => hear(audio[0]!, audio.at(-1)!),
  }, lang, event => events.push({ ...event, at: now }), word)
  for (; now < total; now += MS) {
    act?.(listener, now)
    listener.push(Float32Array.from({ length: FRAME }, (_, i) => now + i / RATE * 1_000))
  }
  return events
}
const types = (events: Heard[]) => events.map(event => event.type)
const asked = (events: (Heard & { at: number })[]) => events.find(event => event.type === 'question') as (Extract<Heard, { type: 'question' }> & { at: number }) | undefined

// The spotter's `end` is where the last sound of the name starts; "…yond" goes on after it.
const name = { at: 2_000, start: 1_000, end: 1_300 }

describe('Listener', () => {
  it('takes a question said in one breath, from before the first sound to the end', () => {
    const events = play({ speech: [[1_150, 3_600]], name, total: 6_000 }, from => from < 1_200 ? 'Beyond what is quantum computing?' : 'What is quantum computing?')
    expect(types(events)).toEqual(['wake', 'heard', 'question'])
    expect(asked(events)!.text).toBe('What is quantum computing?')
    expect(asked(events)!.audio[0]).toBeLessThan(700)
    expect(asked(events)!.at - 3_600).toBeGreaterThanOrEqual(690)
    expect(asked(events)!.at - 3_600).toBeLessThan(800)
  })

  it.each([
    ['the rest of a slow name reads as a word', 'Beyond.', 'The.', 1_700],
    ['the opening is misheard', 'Is beyond.', 'On.', 1_750],
    ['the spotter reports late, well into the pause', 'Beyond.', '', 1_600],
  ])('waits for the question after a pause when %s', (_, opening, rest, nameEnds) => {
    const hear = (from: number) => from > 3_000 ? 'Explain photosynthesis.' : from < 1_200 ? opening : rest
    const events = play({ speech: [[1_150, nameEnds], [4_000, 5_200]], name: { ...name, at: nameEnds + 350 }, total: 8_000 }, hear)
    expect(types(events)).toEqual(['wake', 'heard', 'question'])
    expect(asked(events)!.text).toBe('Explain photosynthesis.')
  })

  it.each([260, 350, 500, 700])('keeps the name when the question follows a %i ms pause', pause => {
    const events = play({ speech: [[1_150, 1_600], [1_600 + pause, 3_600]], name: { ...name, at: 2_300 }, total: 6_000 }, () => 'Make that simpler.')
    expect(types(events)).toEqual(['wake', 'heard', 'question'])
    expect(asked(events)!.audio[0]).toBeLessThan(700)
  })

  it('waits about five seconds after the name, then gives up once', () => {
    const events = play({ speech: [[1_150, 1_500]], name, total: 12_000 }, () => '')
    expect(types(events)).toEqual(['wake', 'dropped'])
    expect(events[1]!.at).toBeGreaterThan(6_000)
    expect(events[1]!.at).toBeLessThan(7_500)
  })

  it('takes any words after a pause, even ones that would make it the preposition', () => {
    const events = play({ speech: [[1_150, 1_500], [2_200, 3_600]], name, total: 6_000 }, () => 'The water cycle, explain it.')
    expect(asked(events)!.text).toBe('The water cycle, explain it.')
    expect(asked(events)!.paused).toBe(true)
  })

  it('drops an ordinary sentence that starts with “beyond”', () => {
    const events = play({ speech: [[1_150, 3_600]], name, total: 6_000 }, from => from < 1_200 ? 'Beyond the mountains there is a village.' : 'The mountains there is a village.')
    expect(types(events)).toEqual(['wake', 'dropped'])
  })

  it('leaves out the end of the name when it is heard as a word', () => {
    const events = play({ speech: [[1_150, 3_600]], name, total: 6_000 }, from => from < 1_200 ? 'The young what is quantum computing?' : 'And what is quantum computing?')
    expect(asked(events)!.text).toBe('What is quantum computing?')
  })

  it('leaves out the end of another name too, and still drops ordinary sentences about it', () => {
    const ask = (opening: string, rest: string) => play({ speech: [[1_150, 3_600]], name, total: 6_000 }, from => from < 1_200 ? opening : rest, 'en', undefined, 'Computer')
    expect(asked(ask('Computer explain the water cycle.', 'Or explain the water cycle.'))!.text).toBe('Explain the water cycle.')
    expect(types(ask('The computer is broken again.', 'Is broken again.'))).toEqual(['wake', 'dropped'])
  })

  it('ignores the name in the middle of a sentence', () => {
    expect(play({ speech: [[1_150, 4_000]], name: { at: 2_600, start: 2_000, end: 2_300 }, total: 6_000 }, () => 'It was beyond my dreams.')).toEqual([])
  })

  it('waits longer when the words are unfinished, or after an earlier pause', () => {
    const delay = (text: string, speech: [number, number][]) => asked(play({ speech, name, total: 9_000 }, () => text))!.at - speech.at(-1)![1]
    expect(delay('What is the difference between', [[1_150, 3_600]])).toBeGreaterThan(1_100)
    expect(delay('How do birds fly', [[1_150, 2_600], [3_300, 4_400]])).toBeGreaterThan(950)
    expect(delay('How do birds fly', [[1_150, 3_600]])).toBeLessThan(800)
  })

  it('sends a question that never stops after 30 seconds', () => {
    const events = play({ speech: [[1_150, 60_000]], name, total: 34_000 }, () => 'Tell me about everything')
    expect(types(events)).toContain('question')
    expect(asked(events)!.audio.length / RATE).toBeCloseTo(30, 0)
  })

  it('does not reject Arabic, which the on-device words cannot read', () => {
    const events = play({ speech: [[1_150, 3_600]], name, total: 6_000 }, () => 'The mountains', 'ar')
    expect(types(events)).toEqual(['wake', 'question'])
  })

  it('forgets a cancelled question and hears the next one', () => {
    const cancel = (listener: Listener, ms: number) => { if (ms === 2_496) listener.cancel() }
    expect(types(play({ speech: [[1_150, 3_600]], name, total: 6_000 }, () => 'What is that', 'en', cancel))).toEqual(['wake'])
    // Cancelled before the name is reported, then said again after a silence.
    const early = (listener: Listener, ms: number) => { if (ms === 1_216) listener.cancel() }
    const again = play({ speech: [[1_150, 1_250], [4_000, 6_600]], name: { at: 5_000, start: 4_000, end: 4_300 }, total: 9_000 }, () => 'What is that', 'en', early)
    expect(types(again)).toEqual(['wake', 'heard', 'question'])
  })
})
