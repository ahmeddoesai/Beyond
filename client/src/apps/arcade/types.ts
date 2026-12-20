import type { ComponentType, LazyExoticComponent } from 'react'
import type { LucideIcon } from 'lucide-react'

export interface GameProps { lang: 'en' | 'ar'; onExit: () => void }

export interface GameCard {
  id: 'pong' | 'hockey' | 'basketball' | 'bubbles' | string
  en: string
  ar: string
  blurbEn: string
  blurbAr: string
  icon: LucideIcon
  /** Two colours for the card's orb, e.g. '#62f3ff'. */
  from: string
  to: string
  component: LazyExoticComponent<ComponentType<GameProps>> | ComponentType<GameProps>
}
