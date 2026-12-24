import type { Lang } from '../types'
import { addressed, afterWake, elsewhere, sentence, wordsOf } from './wake'
import { DEFAULT_WORD } from './word'

export const RATE = 16_000
export const FRAME = 512
const MS = FRAME * 1_000 / RATE
const frames = (ms: number) => Math.round(ms / MS)

/** The recognisers, injected so this file is pure and testable. */
export interface Ears {
  speech(frame: Float32Array): boolean
  /** Listen for the name in an utterance fed piece by piece; seconds from where the utterance began. */
  wake(audio: Float32Array, begin: boolean): { start: number; end: number } | null
  words(audio: Float32Array): string
}
export type Heard = { type: 'wake' | 'dropped' } | { type: 'heard'; text: string } | { type: 'question'; text: string; paused: boolean; audio: Float32Array }

const BREAK = frames(250) // silence that lets a new utterance begin
const PRE_ROLL = frames(640) // kept from before speech is noticed, so the first sound is never cut
const OPENING = 0.96 // seconds into an utterance (pre-roll included) by which the name must have started
const SPOT = frames(2_600) // the name can't open an utterance later than this
const NAME = frames(320) // the spotter's end is the start of the last sound: a drawn-out "…yond" runs on this long
const PAUSE = frames(130) // silence after the name that shows it was a call
const ONSET = frames(250) // speech is noticed this much after it starts
const SILENCE = new Float32Array(0.64 * RATE) // more than the spotter needs to finish a word it has heard
const SETTLE = frames(290) // silence after which the words so far are read
const WAIT = frames(5_500) // "Beyond…" and then nothing
const END = 720, END_MAX = 1_200 // silence that ends a question, in ms
const LONGEST = frames(30_000)
// With no pause, the end of the name is often heard as a word of its own: "Bey-ond", "Comput-er".
const TAIL = /^\W*(?:and|end|on|un)\b[\s,.]+(?=\w)/i
const OTHER_TAIL = /^\W*(?:and|or|er|ah|uh|oh)\b[\s,.]+(?=\w)/i
const HANGING = /(?:\b(?:and|or|but|the|an?|of|to|in|on|at|for|with|from|by|is|are|was|were|does|do|did|can|could|would|should|how|what|why|when|where|who|which|if|that|than|because|about|between|like|so|um|uh|my|your|its|explain|tell me)[.…\s]*|,\s*)$/i

function join(parts: readonly Float32Array[]): Float32Array {
  const all = new Float32Array(parts.reduce((n, part) => n + part.length, 0))
  let at = 0
  for (const part of parts) { all.set(part, at); at += part.length }
  return all
}

interface Capture {
  /** Frame where the question starts, and frames heard since the name. */
  cut: number; age: number
  /** Frames of speech in the question, and how many of them have not been read. */
  spoken: number; fresh: number; next: number
  /** There was a silence between the name and the question. */
  paused: boolean
  longest: number; text: string
}

/** Turns 32 ms microphone frames into "someone said the name" and then one finished question. */
export class Listener {
  private tail: Float32Array[] = []
  private voiced: boolean[] = []
  private quiet = BREAK
  private spotting = false
  private capture: Capture | null = null
  private ears: Ears
  private lang: Lang
  private emit: (event: Heard) => void
  private name: string

  constructor(ears: Ears, lang: Lang, emit: (event: Heard) => void, name = DEFAULT_WORD) {
    this.ears = ears
    this.lang = lang
    this.emit = emit
    this.name = name
  }

  /** Forget everything heard so far. */
  reset(): void {
    this.cancel()
    this.quiet = BREAK
  }

  /** Abandon the question. Unlike reset(), the next one needs a new utterance. */
  cancel(): void {
    this.tail = []
    this.voiced = []
    this.spotting = false
    this.capture = null
  }

  push(frame: Float32Array): void {
    const speech = this.ears.speech(frame), gap = this.quiet
    this.tail.push(frame)
    this.voiced.push(speech)
    this.quiet = speech ? 0 : gap + 1
    if (this.capture) {
      this.count(this.capture, speech, gap, this.tail.length)
      this.follow(this.capture, speech)
    } else this.wait(frame, speech && gap >= BREAK)
  }

  private wait(frame: Float32Array, begins: boolean): void {
    if (begins || !this.spotting) { this.tail = this.tail.slice(-PRE_ROLL); this.voiced = this.voiced.slice(-PRE_ROLL) }
    this.spotting ||= begins
    if (!this.spotting) return
    let word = this.ears.wake(begins ? join(this.tail) : frame, begins)
    // The spotter answers late, and words after a short pause begin a new utterance: settle this one first.
    const over = this.quiet >= BREAK
    if (!word && over) word = this.ears.wake(SILENCE, false)
    if (word && word.start <= OPENING) {
      const cut = Math.floor(word.end * RATE / FRAME)
      const c: Capture = this.capture = { cut, age: 0, spoken: 0, fresh: 0, next: frames(1_000), paused: false, longest: 0, text: '' }
      // The name is recognised a little late: catch up on what followed it.
      let gap = 0
      for (let i = cut; i < this.voiced.length; i++) { this.count(c, this.voiced[i]!, gap, i + 1); gap = this.voiced[i] ? 0 : gap + 1 }
      this.emit({ type: 'wake' })
    } else if (word || over || this.tail.length > SPOT) this.spotting = false
  }

  /** Tell the name, the pause after it and the question apart. */
  private count(c: Capture, speech: boolean, gap: number, end: number): void {
    c.age++
    if (!speech) return
    if (!c.spoken && gap >= PAUSE) { c.paused = true; c.cut = Math.max(c.cut, end - ONSET) }
    else if (c.spoken) c.longest = Math.max(c.longest, gap * MS)
    if (c.paused || c.age > NAME) { c.spoken++; c.fresh++ }
  }

  private follow(c: Capture, speech: boolean): void {
    if (speech ? c.fresh >= c.next : c.fresh && this.quiet >= SETTLE) { if (!this.read(c, !speech)) return this.drop() }
    if (!speech && c.spoken && this.quiet * MS >= this.patience(c)) return this.finish(c)
    if (!c.spoken && !speech && c.age > WAIT) return this.drop()
    if (this.tail.length >= LONGEST) this.finish(c)
  }

  /** Longer for someone who pauses, or who has clearly not finished the sentence. */
  private patience(c: Capture): number {
    return HANGING.test(c.text) ? END_MAX : Math.min(END_MAX, Math.max(END, c.longest * 1.5))
  }

  /** Read the words so far. False when it turns out to be an ordinary sentence with the name in it. */
  private read(c: Capture, settled: boolean): boolean {
    c.fresh = 0
    if (this.lang === 'ar') return true // the on-device recogniser only knows English
    const started = performance.now(), audio = join(this.tail)
    let text = this.ears.words(audio.subarray(c.cut * FRAME)).trim()
    const beyond = this.name === DEFAULT_WORD
    if (!c.paused) text = sentence((beyond ? text : afterWake(text, false, this.name) ?? text).replace(beyond ? TAIL : OTHER_TAIL, ''))
    const count = wordsOf(text).length
    if (!c.paused) {
      // A stray word or two from the end of a drawn-out name is not a question yet.
      if (count < 2 ? c.spoken < frames(500) : count < 3 && c.spoken < frames(350)) { c.spoken = 0; return true }
      // Half a sentence is easily misheard: until there is a silence, both readings must agree.
      const other = elsewhere(this.ears.words(audio.subarray(0, 4 * RATE)), this.name), preposition = beyond && !addressed(text, false)
      if (settled ? other || preposition : other && (preposition || !beyond)) return false
    }
    // On a slow machine, read less often: at most a fifth of the time goes on it.
    c.next = Math.max(frames(1_000), frames((performance.now() - started) * 4))
    if (count && text !== c.text) this.emit({ type: 'heard', text: c.text = text })
    return true
  }

  private drop(): void {
    this.cancel()
    this.emit({ type: 'dropped' })
  }

  private finish(c: Capture): void {
    const audio = join(this.tail)
    if (!c.spoken || (c.fresh && !this.read(c, true)) || (this.lang === 'en' && !c.text)) return this.drop()
    this.cancel()
    this.emit({ type: 'question', text: c.text, paused: c.paused, audio })
  }
}
