import { useReducer, type KeyboardEvent } from 'react'
import { Delete } from 'lucide-react'
import { calculate, expression, initialCalculation } from './calculation'

const keys = [
  'AC', '±', '%', '÷',
  '7', '8', '9', '×',
  '4', '5', '6', '−',
  '1', '2', '3', '+',
  '0', '.', '⌫', '=',
]

const aliases: Record<string, string> = {
  Backspace: '⌫', Delete: 'AC', c: 'AC', C: 'AC', '/': '÷', '*': '×', '-': '−',
  Enter: '=', ',': '.', '٫': '.', '٪': '%',
}

const labels: Record<string, [string, string]> = {
  AC: ['Clear all', 'مسح الكل'], '±': ['Change sign', 'تبديل الإشارة'], '%': ['Percent', 'نسبة مئوية'],
  '÷': ['Divide', 'قسمة'], '×': ['Multiply', 'ضرب'], '−': ['Subtract', 'طرح'], '+': ['Add', 'جمع'],
  '.': ['Decimal point', 'فاصلة عشرية'], '⌫': ['Backspace', 'حذف رقم'], '=': ['Equals', 'يساوي'],
  divideByZero: ['Cannot divide by zero', 'لا يمكن القسمة على صفر'], overflow: ['Limit reached', 'تم تجاوز الحد'],
}

export function Calculator({ lang }: { lang: 'en' | 'ar' }) {
  const [state, press] = useReducer(calculate, initialCalculation)
  const label = (key: string) => labels[key]?.[lang === 'ar' ? 1 : 0] ?? key
  const display = state.error ? label(state.error) : state.entry || String(state.terms.at(-1)?.value ?? '0')

  function handleKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey) return
    if (event.key === 'Enter' && event.currentTarget !== event.target) return
    const normalized = event.key.replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 1632))
    const key = aliases[normalized] ?? normalized
    if (!keys.includes(key)) return
    event.preventDefault()
    event.stopPropagation()
    event.currentTarget.focus({ preventScroll: true })
    press(key)
  }

  return (
    <div
      className="b-local b-calc" dir="ltr" role="group"
      aria-label={lang === 'ar' ? 'الآلة الحاسبة' : 'Calculator'}
      tabIndex={0} onKeyDown={handleKey}
    >
      <div className="b-calc-grid">
        <div className="b-calc-display">
          <div className="b-calc-history"><bdi dir="ltr">{state.result ?? expression(state)}</bdi></div>
          <output
            dir={state.error ? 'auto' : 'ltr'}
            className={state.error ? 'is-error' : ''}
            style={state.error ? undefined : { fontSize: `min(16cqw, 15cqh, ${139 / display.length}cqw, ${720 / display.length}px, 76px)` }}
          >{display}</output>
        </div>
        {keys.map((key, index) => (
          <button
            type="button" data-gesture=""
            key={key}
            className={key === '=' ? 'b-local-primary' : index % 4 === 3 ? 'b-op' : index < 3 ? 'b-fn' : ''}
            aria-label={label(key)}
            onClick={() => press(key)}
          >
            {key === '⌫' ? <Delete size={21} aria-hidden /> : key}
          </button>
        ))}
      </div>
    </div>
  )
}
