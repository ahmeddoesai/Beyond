type Operator = '+' | '−' | '×' | '÷'
type Term = { value: number; operator: Operator }

export type Calculation = {
  terms: Term[]
  entry: string
  result?: string
  error?: 'divideByZero' | 'overflow'
}

export const initialCalculation: Calculation = { terms: [], entry: '0' }

export function expression({ terms }: Calculation) {
  return terms.map(({ value, operator }) => `${value} ${operator}`).join(' ')
}

// Finish products and quotients before folding each signed term into the sum.
function evaluate(terms: Term[], last: number) {
  let total = 0
  let product = terms[0]?.value ?? last
  for (const [index, { operator }] of terms.entries()) {
    const next = terms[index + 1]?.value ?? last
    if (operator === '×') product *= next
    else if (operator === '÷') {
      if (next === 0) return 'divideByZero'
      product /= next
    } else {
      total += product
      product = operator === '+' ? next : -next
    }
  }
  const result = total + product
  return Number.isFinite(result) ? result : 'overflow'
}

function rounded(value: number) {
  if (Number.isSafeInteger(value)) return String(value)
  const compact = Number(value.toPrecision(15))
  return String(Number.isFinite(compact) ? compact : value)
}

export function calculate(state: Calculation, key: string): Calculation {
  if (key === 'AC') return initialCalculation
  if (state.error) state = initialCalculation
  const { entry, terms, result } = state
  const last = terms.at(-1)
  if (/^[0-9.]$/.test(key)) {
    const previous = result || entry.includes('e') ? '' : entry
    if (previous.length >= 14 || (key === '.' && previous.includes('.'))) return state
    if (key === '.') return { terms, entry: (previous || '0') + '.' }
    return { terms, entry: previous.replace(/^(-?)0$/, '$1') + key }
  }
  if (key === '⌫') {
    if (result) return initialCalculation
    if (entry === '' && last) return { terms: terms.slice(0, -1), entry: String(last.value) }
    const shortened = entry.slice(0, -1)
    return { terms, entry: /e/.test(entry) || !shortened || shortened === '-' ? '0' : shortened }
  }
  if (key === '±') {
    return { terms, entry: entry.startsWith('-') ? entry.slice(1) : '-' + (entry || '0') }
  }
  if (key === '%') {
    if (!entry) return state
    // Percent after + or − means a fraction of the subtotal, as on a desk calculator.
    const base = last && (last.operator === '+' || last.operator === '−')
      ? evaluate(terms.slice(0, -1), last.value)
      : 1
    if (typeof base === 'string') return { ...initialCalculation, error: base }
    const value = Number(entry) / 100 * base
    if (!Number.isFinite(value)) return { ...initialCalculation, error: 'overflow' }
    return { terms, entry: rounded(value) }
  }
  if (key === '+' || key === '−' || key === '×' || key === '÷') {
    if (last && !entry) return { terms: [...terms.slice(0, -1), { ...last, operator: key }], entry: '' }
    if (terms.length >= 64) return { ...initialCalculation, error: 'overflow' }
    return { terms: [...terms, { value: Number(entry), operator: key }], entry: '' }
  }
  if (key === '=' && entry && last) {
    const value = evaluate(terms, Number(entry))
    return typeof value === 'string'
      ? { ...initialCalculation, error: value }
      : { terms: [], entry: rounded(value), result: `${expression(state)} ${entry} =` }
  }
  return state
}
