import { lazy } from 'react'
import { TableTennis } from 'lucide-react'
import type { GameCard } from '../types'

export const pongCard: GameCard = {
  id: 'pong', en: 'Ping Pong', ar: 'بينغ بونغ',
  blurbEn: 'Curl shots past the computer, or play a friend: one hand, one paddle.',
  blurbAr: 'سدّد كرات ملتوية لتتغلب على الكمبيوتر، أو العب مع صديق: لكل يد مضرب.',
  icon: TableTennis, from: '#62f3ff', to: '#ff73d8',
  component: lazy(() => import('./Pong')),
}
