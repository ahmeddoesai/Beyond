import { Basketball, Flame, Hand, MoveUpRight } from 'lucide-react'
import { Court } from './court'
import { GameFrame, type Lang } from './frame'

const steps = [
  { icon: Hand, text: ['Pinch over the ball to grab it, or press with the mouse.', 'اقرص فوق الكرة لالتقاطها، أو اضغط بالفأرة.'] },
  { icon: MoveUpRight, text: ['Flick up and let go to shoot. Clean swishes score 3.', 'اقذفها للأعلى وأفلتها للتسديد. الرمية النظيفة بثلاث نقاط.'] },
  { icon: Flame, text: ['Score in a row to multiply points. Then the hoop starts moving.', 'سجّل متتاليًا لمضاعفة النقاط، ثم تبدأ السلة بالتحرك.'] },
] as const

export const from = '#fb923c'
export const to = '#f472b6'

export function AirBasketball({ lang, onExit }: { lang: Lang; onExit: () => void }) {
  return (
    <GameFrame
      lang={lang} onExit={onExit} id="basketball" icon={Basketball} from={from} to={to}
      title={['Air Basketball', 'كرة السلة الهوائية']}
      tagline={['60 seconds. Shoot from the glowing zone and keep the streak alive.', '60 ثانية. سدّد من المنطقة المضيئة وحافظ على سلسلتك.']}
      steps={steps} multiplier={['Streak', 'سلسلة']}
      create={sound => new Court(sound, lang)}
    />
  )
}
