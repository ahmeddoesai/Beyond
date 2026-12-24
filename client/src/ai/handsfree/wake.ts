import { DEFAULT_WORD } from './word'

// "Beyond" opening a sentence, as the recognisers spell it, in English or Arabic, once or repeated.
// A drawn-out name is often read with a small word in front ("A Beyond, how far…").
const WAKE = /^[\s"'“”.,…-]*(?:(?:hey|hi|ok|okay|so|um|uh|a|ah|oh|and|the|mm)[\s,.]+)?(?:(?:be-?\s?yond(?:'?s)?|بي?يوند)(?![\p{L}\p{M}])(?<gap>[^\p{L}\p{N}]*))+/iu
// Words that make it the preposition instead ("beyond the hills", "beyond what we did"): what can start a noun
// phrase (determiners, object pronouns, fixed nouns), or carry on a sentence, but hardly a question or a request.
const PREPOSITION = new RegExp(`^(?:${[
  String.raw`the|an?|this|that|these|those|my|your|our|his|her|hers|its|their|theirs|mine|yours|ours|one|every|each|both|all|any(?! (?:tips|ideas|advice|suggestions)\b)|many|most|several|such|certain`,
  String.raw`it(?!['’]?s\b)|them|him|me|us|(?:every|any|some|no)(?:thing|one|body|where)|(?:my|your|him|her|it|our|them)sel(?:f|ves)|here`,
  String.raw`there(?!['’]?s\b| (?:is|are|was|were|will|has|have)\b)`,
  'what (?:i|we|you|he|she|they|it|the|anyone|people)|where (?:i|we|you|he|she|they|it|the)|who (?:i|we|you|he|she|they)',
  'but|or|nor|of|into',
  String.raw`just(?! (?:explain|tell|show|give|make)\b)`,
  'being|mere|merely|reasonable|doubt|belief|repair|measure|comparison|words|imagination|recognition|question|control|hope|reach|help(?! (?:me|us|my|with)\\b)',
].join('|')})\\b`, 'i')

// How a question or a request starts.
const ASK = String.raw`(?:how|what|why|when|where|who|whom|whose|which|if|(?:can|could|would|should|will|is|are|am|was|were|do|does|did|has|have|may) (?:i|you|he|she|it|we|they|there|this|that|these|those)|explain|tell|show|give|make|compare|describe|define|list|find|open|close|start|stop|set|remind|add|write|draw|create|build|translate|calculate|play|turn|save|summari[sz]e|help|teach|solve|please|let)(?!\p{L})`
const ASKS = new RegExp(`^${ASK}`, 'iu')
// Other openings that sound like the name, when there is no pause after them. "Be on how do planes fly" is the name.
const ELSE = new RegExp(String.raw`^\W*(?:(?:be|we) on (?!${ASK})|beyonc\S*(?<![,.!?]) )`, 'iu')

export const sentence = (text: string) => { const t = text.trim(); return t.charAt(0).toUpperCase() + t.slice(1) }
export const wordsOf = (text: string): string[] => text.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? []

// Any other name is only a name, so the sentence just can't carry on with one of these ("Friday and Saturday").
const CARRIES_ON = /^(?:and|or|nor|but|of|than)\b/i
// Not "a", "and" or "the": "The computer is…" is about a computer.
const LEAD = /^[\s"'“”.,…-]*(?:(?:hey|hi|hello|ok|okay|so|um|uh|ah|oh|mm)[\s,.]+)?/i
const PAUSED = /[.,!?:;…،-]/

/** "Hey Atlas" is recognised by "atlas": transcripts often lose the greeting. */
const core = (word: string) => word.toLowerCase().replace(/^(?:hey|hi|hello|ok|okay) /, '')

/** Letters to change to turn one word into the other. */
export function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + Number(a[i - 1] !== b[j - 1]))
    row = next
  }
  return row[b.length]!
}

/** Where a chosen name ends at the start of a transcript, also slightly misheard ("Jervis", "at last"); 0 if it isn't there. */
function nameEnd(text: string, word: string): number {
  const name = core(word).replace(' ', ''), from = LEAD.exec(text)![0].length
  const parts = [...text.slice(from).matchAll(/[\p{L}\p{N}']+/gu)].slice(0, 4)
  let end = 0, best = Math.floor(name.length / 3) + 1
  // A greeting that is part of the name may itself be misheard ("Kay Atlas").
  for (let first = 0; first <= Number(name !== word.toLowerCase().replace(' ', '')); first++) {
    let heard = ''
    for (const part of parts.slice(first, first + 3)) {
      heard += part[0].toLowerCase()
      // "Computers are…" is about computers.
      const off = heard === `${name}s` ? best : distance(heard.replace(/['’]s$/, ''), name)
      if (off < best) { best = off; end = from + part.index + part[0].length }
    }
  }
  return end
}

/** Whether the words after the name are said to it, not "beyond the hills". A pause after the name settles it. */
export const addressed = (rest: string, paused: boolean, word = DEFAULT_WORD) =>
  paused || !(word === DEFAULT_WORD ? PREPOSITION : CARRIES_ON).test(rest)

/** The question after the wake word: '' if there is only the wake word, null if Beyond isn't being spoken to. */
export function afterWake(text: string, paused = false, word = DEFAULT_WORD): string | null {
  let end: number, gap: string
  if (word === DEFAULT_WORD) {
    const match = WAKE.exec(text)
    if (!match) return null
    end = match[0].length
    gap = match.groups!.gap!
  } else {
    end = nameEnd(text, word)
    if (!end) return null
    gap = /^[^\p{L}\p{N}]*/u.exec(text.slice(end))![0]
    end += gap.length
  }
  const rest = text.slice(end)
  return addressed(rest, paused || PAUSED.test(gap), word) ? sentence(rest) : null
}

/** Whether an opening, name included, is clearly an ordinary sentence. Two words must follow the name to tell. */
export function elsewhere(opening: string, word = DEFAULT_WORD): boolean {
  const beyond = word === DEFAULT_WORD
  if (beyond && ELSE.test(opening)) return true
  const rest = new RegExp(`\\b${core(word).replace(' ', '\\W+')}\\W+([\\p{L}\\p{N}']+\\W+[\\p{L}\\p{N}'].*)`, 'iu').exec(opening)?.[1]
  if (!rest || afterWake(opening, false, word) !== null) return false
  // A slow name is often read with a stray word in front: "It's beyond how do volcanoes erupt?" is still a question.
  return !beyond || PREPOSITION.test(rest) || !ASKS.test(rest)
}

/** The final question once the better transcript is in, or null when that shows the name wasn't being spoken to. */
export function confirm(serverText: string, localText: string, paused = false, word = DEFAULT_WORD): string | null {
  const first = wordsOf(localText)[0]
  // The pause settles it only straight after the name: "Beyond that, we should…" pauses a word later.
  const straight = paused && wordsOf(afterWake(serverText, true, word) ?? '')[0] === first
  const asked = afterWake(serverText, straight, word)
  if (asked) return asked
  if (asked === '' || !wordsOf(serverText).length) return sentence(localText) || null
  // Without on-device words (Arabic) there is nothing to compare with.
  if (!localText) return sentence(serverText)
  const named = (text: string) => ` ${wordsOf(text).join(' ')} `.includes(` ${core(word)} `)
  if (named(serverText) && !named(localText)) return null
  // The transcript misheard the name ("Leon, what is…"): start where the on-device words start.
  const beyond = word === DEFAULT_WORD
  const opening = [...serverText.matchAll(/[\p{L}\p{N}']+/gu)].slice(beyond ? 1 : 0, 4).find(part => part[0].toLowerCase() === first)
  const question = sentence(opening ? serverText.slice(opening.index) : serverText)
  // With no name in it and no pause, only something that starts like a question is asked ("Bed and breakfast is…").
  if (beyond) return paused || (!ELSE.test(serverText) && ASKS.test(question)) ? question : null
  // Other names have no such rules: the transcript must open with something close to the name, or the question itself.
  const name = core(word).replace(' ', ''), before = wordsOf(serverText.slice(0, opening?.index)).join('')
  return !opening || (before && distance(before, name) > name.length / 2) ? null : question
}
