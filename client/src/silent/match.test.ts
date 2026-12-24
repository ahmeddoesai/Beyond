import { describe, expect, it } from 'vitest'
import { difference, Phrase, recognize, train, type Library, type Pattern } from './match'

// Synthetic test observations, in the same eye-span units as face.worker.
// Leave slight lip separation at rest and move the lower lip more than the upper.
function mouth(open = .008, width = .49) {
  return [open, width, open / width, open * .79, open * .82,
    .061 + open * .2, .084 + open * .8, .01 + open * .3]
}

type Shape = [open: number, width: number]
const notes: Shape[] = [
  [.05, .43], [.1, .37], [.16, .34], [.14, .35], [.08, .4],
  [.01, .49], [.06, .49], [.105, .52], [.07, .52], [.02, .49],
  [.008, .49], [.01, .49], // brief closure between “open” and “notes”
  [.07, .46], [.14, .39], [.18, .34], [.15, .35], [.09, .41], [.045, .47],
]
const different: Shape[] = [
  [.09, .53], [.17, .56], [.21, .59], [.17, .57], [.14, .57],
  [.08, .56], [.1, .55], [.13, .54], [.17, .56], [.18, .58], [.08, .53],
]

function ready(phrase: Phrase, time = 0) {
  for (let i = 0; i < 9; i++) phrase.push(mouth(), time + 50 * i)
  expect(phrase.phase).toBe('ready')
  return time + 450
}

function record(shapes: Shape[], step = 50, scale = 1, phrase = new Phrase(), start = 0) {
  let time = ready(phrase, start)
  for (const [open, width] of shapes) {
    expect(phrase.push(mouth(open * scale, width), time)).toBeUndefined()
    time += step
  }
  expect(phrase.phase).toBe('moving')
  for (let i = 0; i < 12; i++, time += 50) {
    const pattern = phrase.push(mouth(), time)
    if (pattern) return { pattern, end: time }
  }
  throw new Error('Expected a complete phrase after trailing rest')
}

function examples() {
  return [record(notes).pattern, record(notes, 45, .97).pattern, record(notes, 54, 1.04).pattern]
}

describe('silent phrase segmentation', () => {
  it('waits for a closed-mouth baseline and preserves multiple peaks across brief closures', () => {
    const phrase = new Phrase()
    for (let t = 0; t < 600; t += 50) phrase.push(mouth(.13, .37), t)
    expect(phrase.phase).toBe('rest')
    const { pattern } = record(notes, 50, 1, phrase, 600)
    expect(pattern.duration).toBe(notes.length * 50)
    expect(pattern.samples).toHaveLength(28)
    const gaps = pattern.samples.map(sample => sample[0])
    const peaks = gaps.filter((g, i) => g > .08 && g > gaps[i - 1] && g >= gaps[i + 1])
    expect(peaks).toHaveLength(3)
    expect(gaps.at(-1)).toBeCloseTo(0)
    expect(phrase.phase).toBe('cooldown')
  })

  it('ignores repeat detections through cooldown and requires a fresh resting baseline', () => {
    const phrase = new Phrase()
    const { end } = record(notes, 50, 1, phrase)
    for (let t = 50; t < 450; t += 50) {
      expect(phrase.push(mouth(.14, .35), end + t)).toBeUndefined()
      expect(phrase.phase).toBe('cooldown')
    }
    expect(phrase.push(mouth(.14, .35), end + 450)).toBeUndefined()
    expect(phrase.phase).toBe('rest')
    expect(record(notes, 50, 1, phrase, end + 500).pattern.samples).toHaveLength(28)
  })

  it.each([undefined, [], [NaN, ...mouth().slice(1)]])('discards a partial command after invalid input %#', features => {
    const phrase = new Phrase()
    let time = ready(phrase)
    for (const [open, width] of notes.slice(0, 8)) {
      phrase.push(mouth(open, width), time)
      time += 50
    }
    expect(phrase.phase).toBe('moving')
    expect(phrase.push(features, time)).toBeUndefined()
    expect(phrase.phase).toBe('lost')
    for (let i = 1; i <= 12; i++) expect(phrase.push(mouth(), time + i * 50)).toBeUndefined()
    expect(phrase.phase).toBe('ready')
  })

  it.each([0, -10, 300])('invalidates tracking on a %d ms frame interval', interval => {
    const phrase = new Phrase()
    const time = ready(phrase)
    phrase.push(mouth(.14, .37), time)
    expect(phrase.phase).toBe('moving')
    expect(phrase.push(mouth(), time + interval)).toBeUndefined()
    expect(phrase.phase).toBe('rest')
  })

  it('rejects one width spike followed by small tracking drift', () => {
    const phrase = new Phrase()
    const time = ready(phrase)
    phrase.push(mouth(.008, .62), time)
    for (let i = 1; i <= 7; i++) phrase.push(mouth(.008, .54), time + i * 50)
    for (let i = 8; i <= 17; i++) expect(phrase.push(mouth(), time + i * 50)).toBeUndefined()
    expect(phrase.phase).toBe('retry')
  })

  it('keeps distinct peaks sampled at 150 ms intervals', () => {
    const sparse = notes.filter((_, i) => i % 3 === 0)
    expect(record(sparse, 150).pattern.duration).toBe(900)
  })

  it('rejects a momentary lip twitch and a sustained open mouth', () => {
    const phrase = new Phrase()
    let time = ready(phrase)
    phrase.push(mouth(.13, .41), time)
    for (let i = 1; i <= 10; i++) expect(phrase.push(mouth(), time + i * 50)).toBeUndefined()
    expect(phrase.phase).toBe('retry')
    phrase.reset(time + 1000)
    time = ready(phrase, time + 1000)
    for (let i = 0; i <= 73; i++) expect(phrase.push(mouth(.12, .43), time + i * 50)).toBeUndefined()
    expect(phrase.phase).toBe('retry')
  })
})

describe('personal command patterns', () => {
  it('accepts three consistent examples and recognizes a slower repeat with a lengthened vowel', () => {
    const library: Library = { notes: [] }
    const [first, second, third] = examples()
    const attempt = record([...notes.slice(0, 3), notes[2], ...notes.slice(3)], 58, 1.02).pattern
    for (const example of [first, second, third]) {
      expect(recognize(library, attempt)).toBeNull()
      expect(train(library, 'notes', example)).toBe('ok')
      library.notes!.push(example)
    }
    expect(difference(first, first)).toBe(0)
    expect(recognize(library, attempt)).toBe('notes')
  })

  it('rejects incompatible motions, extreme duration and a single accidental match', () => {
    const library = { notes: examples() }
    const other = record(different).pattern
    expect(train(library, 'notes', other)).toBe('inconsistent')
    expect(recognize(library, other)).toBeNull()
    const long: Pattern = { ...library.notes[0], duration: library.notes[0].duration * 2.5 }
    expect(difference(library.notes[0], long)).toBe(Infinity)
    expect(recognize(library, long)).toBeNull()
    expect(recognize({ notes: [other, ...library.notes.slice(1)] }, other)).toBeNull()
  })

  it('prevents confusable command training and refuses an ambiguous library', () => {
    const library = { notes: examples() }
    const attempt = record(notes, 48, 1.02).pattern
    expect(train(library, 'timer', attempt)).toBe('similar')
    expect(train(library, 'timer', record(different).pattern)).toBe('ok')
    const similar = [47, 49, 53].map(step => record(notes, step, 1.01).pattern)
    expect(recognize({ ...library, timer: similar }, attempt)).toBeNull()
  })
})
