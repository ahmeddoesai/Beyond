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

/** Whether the words after the name are said to Beyond, not "beyond the hills". A pause after the name settles it. */
export const addressed = (rest: string, paused: boolean) => paused || !PREPOSITION.test(rest)

/** The question after the wake word: '' if there is only the wake word, null if Beyond isn't being spoken to. */
export function afterWake(text: string, paused = false): string | null {
  const match = WAKE.exec(text)
  if (!match) return null
  const rest = text.slice(match[0].length)
  return addressed(rest, paused || /[.,!?:;…،-]/.test(match.groups!.gap!)) ? sentence(rest) : null
}

/** Whether an opening, name included, is clearly an ordinary sentence. Two words must follow the name to tell. */
export function elsewhere(opening: string): boolean {
  if (ELSE.test(opening)) return true
  const rest = /\bbeyond\W+([\p{L}\p{N}']+\W+[\p{L}\p{N}'].*)/iu.exec(opening)?.[1]
  if (!rest || afterWake(opening) !== null) return false
  // A slow name is often read with a stray word in front: "It's beyond how do volcanoes erupt?" is still a question.
  return PREPOSITION.test(rest) || !ASKS.test(rest)
}

/** The final question once the better transcript is in, or null when that shows Beyond wasn't being spoken to. */
export function confirm(serverText: string, localText: string, paused = false): string | null {
  const first = wordsOf(localText)[0]
  // The pause settles it only straight after the name: "Beyond that, we should…" pauses a word later.
  const straight = paused && wordsOf(afterWake(serverText, true) ?? '')[0] === first
  const asked = afterWake(serverText, straight)
  if (asked) return asked
  if (asked === '' || !wordsOf(serverText).length) return sentence(localText) || null
  // The transcript misheard the name ("Leon, what is…"): start where the on-device words start.
  const opening = [...serverText.matchAll(/[\p{L}\p{N}']+/gu)].slice(1, 4).find(word => word[0].toLowerCase() === first)
  const question = sentence(opening ? serverText.slice(opening.index) : serverText)
  // Without on-device words (Arabic) there is nothing to compare with.
  if (!localText) return question
  const beyond = (text: string) => wordsOf(text).includes('beyond')
  if (beyond(serverText) && !beyond(localText)) return null
  // With no name in it and no pause, only something that starts like a question is asked ("Bed and breakfast is…").
  return paused || (!ELSE.test(serverText) && ASKS.test(question)) ? question : null
}
