import { describe, expect, it } from 'vitest'
import { MiniAppData as Schema } from '@beyond/shared'
import { compute, defaults, formatNumber, snap, type MiniAppData } from './compute'

const loan: MiniAppData = Schema.parse({
  controls: [
    { id: 'principal', type: 'number', label: 'Loan amount', min: 1000, max: 5000000, step: 1000, default: 250000, unit: 'AED' },
    { id: 'rate', type: 'slider', label: 'Interest rate', min: 0.5, max: 15, step: 0.1, default: 4.5, unit: '%' },
    { id: 'years', type: 'slider', label: 'Term', min: 1, max: 30, step: 1, default: 25, unit: 'years' },
    { id: 'insured', type: 'toggle', label: 'Add insurance', default: false },
  ],
  outputs: [
    { id: 'monthly', label: 'Monthly payment', unit: 'AED', decimals: 2,
      formula: 'principal * (rate/1200) / (1 - (1 + rate/1200) ^ -(years*12)) + insured * 45' },
    { id: 'total', label: 'Total paid', unit: 'AED', decimals: 0, formula: '(principal * (rate/1200) / (1 - (1 + rate/1200) ^ -(years*12)) + insured * 45) * years * 12' },
    { id: 'broken', label: 'Ratio', formula: 'principal / (insured * 0)' },
  ],
})

describe('mini-app glue', () => {
  it('starts from the defaults, toggles as 0/1', () => {
    expect(defaults(loan.controls)).toEqual({ principal: 250000, rate: 4.5, years: 25, insured: 0 })
  })
  it('computes a loan payment with the shared evaluator', () => {
    const [monthly, total] = compute(loan.outputs, defaults(loan.controls))
    expect(monthly!.value).toBeCloseTo(1389.58, 2)
    expect(monthly!.text).toBe('1,389.58')
    expect(total!.text).toBe('416,874')
    const insured = compute(loan.outputs, { ...defaults(loan.controls), insured: 1 })
    expect(insured[0]!.value! - monthly!.value!).toBeCloseTo(45)
  })
  it('shows a dash for non-finite or failing formulas', () => {
    expect(compute(loan.outputs, defaults(loan.controls))[2]!.text).toBe('—')
    expect(compute(loan.outputs, { principal: 1 })[0]!.text).toBe('—') // missing variables
  })
  it('snaps to the step grid and clamps', () => {
    const rate = { min: 0.5, max: 15, step: 0.1 }
    expect(snap(4.56, rate)).toBe(4.6)
    expect(snap(0.3, rate)).toBe(0.5)
    expect(snap(99, rate)).toBe(15)
    expect(snap(NaN, rate)).toBe(0.5)
    expect(snap(9.6, { min: 0, max: 10, step: 3 })).toBe(9)
    expect(snap(0.1 + 0.2, { min: 0, max: 1, step: 0.1 })).toBe(0.3)
  })
  it('formats numbers', () => {
    expect(formatNumber(1234567.891, 2)).toBe('1,234,567.89')
    expect(formatNumber(2, 2)).toBe('2.00')
    expect(formatNumber(0.123456)).toBe('0.1235')
    expect(formatNumber(-0)).toBe('0')
    expect(formatNumber(1e20)).toBe('1.000e+20')
  })
})
