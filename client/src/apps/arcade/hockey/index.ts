import { lazy } from 'react'
import { IceHockey } from 'lucide-react'
import type { GameCard } from '../types'

export const hockeyCard: GameCard = {
  id: 'hockey', en: 'Air Hockey', ar: 'هوكي الهواء',
  blurbEn: 'Your hand is the mallet. Bank shots off the rails and beat the computer to 7.',
  blurbAr: 'يدك هي المضرب. ارتد بالقرص عن الحواف وتغلّب على الكمبيوتر حتى 7.',
  icon: IceHockey, from: '#5ef3ff', to: '#ff8a5c',
  component: lazy(() => import('./Hockey')),
}
