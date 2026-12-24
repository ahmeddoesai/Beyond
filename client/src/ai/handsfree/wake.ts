// "Beyond" opening a sentence, as the recognisers spell it, in English or Arabic, once or repeated.
// A drawn-out name is often read with a small word in front ("A Beyond, how far…").
const WAKE = /^[\s"'“”.,…-]*(?:(?:hey|hi|ok|okay|so|um|uh|a|ah|oh|and|the|mm)[\s,.]+)?(?:(?:be-?\s?yond(?:'?s)?|بي?يوند)(?![\p{L}\p{M}])(?<gap>[^\p{L}\p{N}]*))+/iu
// Words that make it the preposition instead ("beyond the hills", "beyond what we did"): what can start a noun
// phrase (determiners, object pronouns, fixed nouns), or carry on a sentence, but hardly a question or a request.
const PREPOSITION = new RegExp(`^(?:${[
  'the|an?|this|that|these|those|my|your|our|his|her|hers|its|their|theirs|mine|yours|ours|one|every|each|both|all|any|many|most|several|such|certain',
  String.raw`it(?!['’]?s\b)|them|him|me|us|(?:every|any|some|no)(?:thing|one|body|where)|(?:my|your|him|her|it|our|them)sel(?:f|ves)|here`,
  String.raw`there(?!['’]?s\b| (?:is|are|was|were|will|has|have)\b)`,
  'what (?:i|we|you|he|she|they|it|the|anyone|people)|where (?:i|we|you|he|she|they|it|the)|who (?:i|we|you|he|she|they)',
  'but|or|nor|of|into',
  'being|just|mere|merely|reasonable|doubt|belief|repair|measure|comparison|words|imagination|recognition|question|control|hope|reach|help(?! (?:me|us|my|with)\\b)',
].join('|')})\\b`, 'i')

// Other openings that sound like the name, when there is no pause after them.
const ELSE = /^\W*(?:(?:be|we) on |beyonc\S*(?<![,.!?]) )/i

export const sentence = (text: string) => { const t = text.trim(); return t.charAt(0).toUpperCase() + t.slice(1) }
export const wordsOf = (text: string): string[] => text.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? []

/** Whether the words after the name are said to Beyond, not "beyond the hills". A pause after the name settles it. */
export const addressed = (rest: string, paused: boolean) => paused || !PREPOSITION.test(rest)

/** The question after the wake word: '' if there is only the wake word, null if Beyond isn't being spoken to. */
export function afterWake(text: string): string | null {
  const match = WAKE.exec(text)
  if (!match) return null
  const rest = text.slice(match[0].length)
  return addressed(rest, /[.,!?:;…،-]/.test(match.groups!.gap!)) ? sentence(rest) : null
}

/** Whether an opening, name included, is clearly an ordinary sentence. Two words must follow the name to tell. */
export const elsewhere = (opening: string) =>
  ELSE.test(opening) || (/\bbeyond\W+[\p{L}\p{N}']+\W+[\p{L}\p{N}']+/iu.test(opening) && afterWake(opening) === null)

/**
 * The final question once the better transcript is in. The wake word was already heard on the device, so
 * this is null only when the transcript clearly shows an ordinary sentence containing "beyond".
 */
export function confirm(serverText: string, localText: string): string | null {
  const asked = afterWake(serverText)
  if (asked) return asked
  if (asked === '' || !wordsOf(serverText).length) return sentence(localText) || null
  const beyond = (text: string) => wordsOf(text).includes('beyond')
  // Without on-device words (Arabic) there is nothing to compare with.
  if (localText && ((beyond(serverText) && !beyond(localText)) || ELSE.test(serverText))) return null
  // The transcript misheard the name ("Leon, what is…"): start where the on-device words start.
  const first = wordsOf(localText)[0]
  const opening = [...serverText.matchAll(/[\p{L}\p{N}']+/gu)].slice(1, 4).find(word => word[0].toLowerCase() === first)
  return sentence(opening ? serverText.slice(opening.index) : serverText)
}
