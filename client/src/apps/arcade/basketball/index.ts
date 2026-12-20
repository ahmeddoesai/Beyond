import { Basketball } from 'lucide-react'
import { AirBasketball, from, to } from './AirBasketball'

export { AirBasketball }

export const basketballCard = {
  id: 'basketball',
  en: 'Air Basketball',
  ar: 'كرة السلة الهوائية',
  blurbEn: 'Pinch, flick and swish. Streaks set the hoop in motion.',
  blurbAr: 'اقرص واقذف وسجّل. السلاسل تجعل السلة تتحرك.',
  icon: Basketball,
  from,
  to,
  component: AirBasketball,
} as const
