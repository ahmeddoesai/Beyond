export const DEFAULT_WORD = 'Beyond'

/** The word as it is kept: single spaces, a capital on each word. */
export const tidyWord = (text: string) =>
  text.trim().toLowerCase().split(/\s+/).map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ')

/** Interface texts quote the wake word as “Beyond” or «Beyond»; this puts the chosen one there. */
export const naming = (text: string, word: string) => text.replace(/([“«])Beyond/g, `$1${word}`)

/** Why a word can't be used, or null when it can. */
export function wordProblem(text: string): 'letters' | 'short' | 'long' | 'common' | null {
  const word = tidyWord(text), letters = word.replace(/ /g, '')
  if (!/^[a-z]+(?: [a-z]+)?$/i.test(word)) return 'letters'
  if (letters.length < MIN_LETTERS) return 'short'
  if (letters.length > 20) return 'long'
  return word.split(' ').every(part => COMMON.has(part.toLowerCase())) ? 'common' : null
}

const MIN_LETTERS = 4
// Words that open everyday sentences: listening for one would start a question all day long.
const COMMON = new Set(`the this that these those there their they then than what when where which while who whom whose why how
hey hi hello okay ok yes yeah yep nope no not now never maybe please thanks thank sorry well right just also and but or because
about after again all always another any anyone anything are around as at back be been before being below between both by can come
could did do does doing done down each even ever every everyone everything find first for from get give go going gonna good got great
had has have having he help her here him his i if in into is it its keep know last let lets like little long look made make many
may me mean might more most much must my need new next nothing of off oh on one only open other our out over people play put
really said same say see she should show since so some someone something still stop such sure take talk tell thing things
think time to today together tomorrow tonight too turn two under until up us use very wait want was way we were will with without
would yesterday you your start`.split(/\s+/))

/**
 * How the spotter's model writes a word, one line per spelling, likeliest first. Its pieces are listed from most to
 * least common, which is all a unigram tokenizer needs to rank them. Two spellings: more add false wakes, not recall.
 */
export function spellings(word: string, tokens: string, count = 2): string[] {
  const rank = new Map(tokens.trim().split('\n').map(line => { const [piece, id] = line.split(' '); return [piece!, Number(id)] }))
  type Spelling = { cost: number; pieces: string[] }
  const best = (list: Spelling[]) => list.sort((a, b) => a.cost - b.cost).slice(0, count)
  const text = word.toUpperCase().split(' ').map(part => `▁${part}`).join('')
  const upTo: Spelling[][] = [[{ cost: 0, pieces: [] }]]
  for (let end = 1; end <= text.length; end++) {
    const found: Spelling[] = []
    for (let from = 0; from < end; from++) {
      const piece = text.slice(from, end), id = rank.get(piece)
      if (id !== undefined) for (const { cost, pieces } of upTo[from]!) found.push({ cost: cost + Math.log(id + 8) + 1.7, pieces: [...pieces, piece] })
    }
    upTo.push(best(found))
  }
  return upTo.at(-1)!.map(({ pieces }) => pieces.join(' '))
}
