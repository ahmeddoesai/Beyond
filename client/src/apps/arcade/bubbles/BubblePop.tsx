import { Bubbles, Clock, Hand, Sparkles } from 'lucide-react'
import { GameFrame, type Lang } from '../basketball/frame'
import { Field } from './field'

const steps = [
  { icon: Hand, text: ['Touch bubbles with a fingertip. Both hands count, no pinch needed.', 'المس الفقاعات بطرف إصبعك. اليدان معًا تحتسبان، بلا قرص.'] },
  { icon: Sparkles, text: ['Tiny bubbles are worth more, golden ones the most.', 'الفقاعات الصغيرة أثمن، والذهبية أثمن الكل.'] },
  { icon: Clock, text: ['Pop fast to build a combo. Green clocks add time.', 'افقع بسرعة لبناء سلسلة. الساعات الخضراء تضيف وقتًا.'] },
] as const

export const from = '#38bdf8'
export const to = '#c084fc'

export function BubblePop({ lang, onExit }: { lang: Lang; onExit: () => void }) {
  return (
    <GameFrame
      lang={lang} onExit={onExit} id="bubbles" icon={Bubbles} from={from} to={to}
      title={['Bubble Pop', 'فقّاعات']}
      tagline={['45 seconds. Pop everything that floats, with one hand or two.', '45 ثانية. افقع كل ما يطفو، بيد واحدة أو بيدين.']}
      steps={steps} multiplier={['Combo', 'سلسلة']}
      create={sound => new Field(sound, lang)}
    />
  )
}
