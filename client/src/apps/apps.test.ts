import { describe, expect, it } from 'vitest'
import { calculate, initialCalculation } from './calculation'
import { countdown, formattedTime, tick, toggleTimer } from './countdown'

const press = (input: string) => [...input].reduce(calculate, initialCalculation)

describe('calculator', () => {
  it.each([
    ['7+3×4=', '19'],
    ['2×3−4÷2=', '4'],
    ['2+3=×4=', '20'],
    ['2+3=4', '4'],
    ['80+10%=', '88'],
    ['80−10%=', '72'],
    ['20×50%=', '10'],
    ['3+×5=', '15'],
    ['±5×12=', '-60'],
    ['0.1+.2=', '0.3'],
    ['99999999999999+2=', '100000000000001'],
    ['0.00001%.2=', '0.2'],
    ['7..5×12⌫=', '7.5'],
    ['22+⌫×2=', '44'],
  ])('%s', (input, expected) => {
    expect(press(input).entry).toBe(expected)
  })

  it('recovers from errors and handles clear', () => {
    expect(press('7÷0=').error).toBe('divideByZero')
    expect(press('7÷0=5+1=').entry).toBe('6')
    expect(calculate(press('34÷8'), 'AC')).toEqual(initialCalculation)
    expect(calculate(press('34÷8'), 'junk')).toEqual(press('34÷8'))
  })
})

describe('countdown', () => {
  it('uses elapsed wall time, even after a long background delay', () => {
    const started = toggleTimer(countdown(70), 100)
    expect(formattedTime(tick(started, 7101).remaining)).toBe('01:03')
    const done = tick(started, 100000)
    expect(done.remaining).toBe(0)
    expect(done.deadline).toBeNull()
    expect(toggleTimer(done, 101000).remaining).toBe(70000)
  })

  it('preserves fractional seconds through pause and resume', () => {
    const started = toggleTimer(countdown(5), 1000)
    const paused = toggleTimer(started, 4950)
    expect(paused.remaining).toBe(1050)
    expect(tick(paused, 9000)).toBe(paused)
    const resumed = toggleTimer(paused, 9000)
    expect(formattedTime(tick(resumed, 9050).remaining)).toBe('00:01')
    expect(formattedTime(tick(resumed, 10050).remaining)).toBe('00:00')
  })
})
