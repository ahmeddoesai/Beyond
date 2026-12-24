import { AiError, errorMessage, type AiErrorCode } from '../api'
import type { Lang } from '../types'

// The better transcript is worth a short wait; after that the on-device words will do.
export const TRANSCRIBE_MS = 8_000

// 'cancelled' is our own time limit running out.
const NO_TRANSCRIPT = new Set<AiErrorCode>(['network', 'timeout', 'cancelled', 'provider_unavailable', 'unsupported_device', 'bad_response'])

/** After transcription failed: ask with the on-device words where that is fair, otherwise say what went wrong. */
export function rescue(error: unknown, guess: string, lang: Lang): { text: string } | { notice: string } {
  const code = error instanceof AiError ? error.code : 'network'
  if (guess && NO_TRANSCRIPT.has(code)) return { text: guess }
  return { notice: errorMessage(code === 'cancelled' ? new AiError('timeout') : error, lang) }
}
