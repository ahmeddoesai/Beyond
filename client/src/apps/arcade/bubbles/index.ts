import { Bubbles } from 'lucide-react'
import { BubblePop, from, to } from './BubblePop'

export { BubblePop }

export const bubblesCard = {
  id: 'bubbles',
  en: 'Bubble Pop',
  ar: 'فقّاعات',
  blurbEn: 'Pop drifting bubbles with both hands. Chase golden combos.',
  blurbAr: 'افقع الفقاعات الطافية بكلتا يديك، وطارد السلاسل الذهبية.',
  icon: Bubbles,
  from,
  to,
  component: BubblePop,
} as const
