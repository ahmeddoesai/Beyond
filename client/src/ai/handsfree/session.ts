import { AiError, errorMessage, type AiErrorCode } from '../api'
import type { Lang } from '../types'
import { missedMessage } from '../voice'
import { confirm } from './wake'

// The better transcript is worth a short wait; after that the on-device words will do.
export const TRANSCRIBE_MS = 8_000

// 'cancelled' is our own time limit running out.
const NO_TRANSCRIPT = new Set<AiErrorCode>(['network', 'timeout', 'cancelled', 'provider_unavailable', 'unsupported_device', 'bad_response'])

type Plan = { text: string } | { notice: string }

/** What to do with the transcript: ask it, say that nothing was heard, or (null) let an ordinary sentence pass. */
export function heard(transcript: string, guess: string, lang: Lang, paused: boolean, word?: string): Plan | null {
  const text = confirm(transcript, guess, paused, word)
  // With on-device words, null means they turned out not to be for Beyond. Without any, there was nothing to ask.
  return text ? { text } : guess ? null : { notice: missedMessage(lang) }
}

/** After transcription failed: ask with the on-device words where that is fair, otherwise say what went wrong. */
export function rescue(error: unknown, guess: string, lang: Lang): Plan {
  const code = error instanceof AiError ? error.code : 'network'
  if (guess && NO_TRANSCRIPT.has(code)) return { text: guess }
  return { notice: errorMessage(code === 'cancelled' ? new AiError('timeout') : error, lang) }
}
