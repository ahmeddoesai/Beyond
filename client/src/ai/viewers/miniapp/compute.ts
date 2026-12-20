import { evaluateFormula, type Artifact } from '@beyond/shared'

export type MiniAppData = Extract<Artifact, { kind: 'mini_app' }>['data']
export type Control = MiniAppData['controls'][number]
export type Ranged = Extract<Control, { min: number }>
export type Values = Record<string, number>
export interface Result { id: string; label: string; unit: string | undefined; formula: string; value: number | null; text: string }

/** Starting values; toggles read as 1/0 in formulas. */
export const defaults = (controls: Control[]): Values =>
  Object.fromEntries(controls.map(c => [c.id, c.type === 'toggle' ? Number(c.default) : c.default]))

/** Clamp into range and onto the step grid counted from `min`, without float noise; the ends are always reachable. */
export function snap(v: number, c: Pick<Ranged, 'min' | 'max' | 'step'>): number {
  if (!Number.isFinite(v) || v <= c.min) return c.min
  if (v >= c.max) return c.max
  return Math.min(c.max, parseFloat((c.min + Math.round((v - c.min) / c.step) * c.step).toPrecision(12)))
}

/** Grouped number with fixed decimals when given, else up to 2 (4 below 1). */
export function formatNumber(v: number, decimals?: number): string {
  if (!Number.isFinite(v)) return '—'
  if (Math.abs(v) >= 1e15) return v.toExponential(3)
  const max = decimals ?? (Number.isInteger(v) ? 0 : Math.abs(v) < 1 ? 4 : 2)
  return new Intl.NumberFormat('en', { minimumFractionDigits: decimals ?? 0, maximumFractionDigits: max }).format(v + 0)
}

/** Live outputs. Bad or non-finite results show a dash instead of breaking the app. */
export function compute(outputs: MiniAppData['outputs'], values: Values): Result[] {
  return outputs.map(o => {
    let value: number | null = null
    try {
      const r = evaluateFormula(o.formula, values)
      value = Number.isFinite(r) ? r : null
    } catch { value = null }
    return { id: o.id, label: o.label, unit: o.unit, formula: o.formula, value, text: value === null ? '—' : formatNumber(value, o.decimals) }
  })
}
