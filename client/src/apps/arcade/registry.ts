import type { GameCard } from './types'
import { pongCard } from './pong'
import { hockeyCard } from './hockey'
import { basketballCard } from './basketball'
import { bubblesCard } from './bubbles'

/** Every game in the Arcade. Adding one is an import and an entry. */
export const games: GameCard[] = [pongCard, basketballCard, bubblesCard, hockeyCard]
