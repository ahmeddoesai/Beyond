import { useEffect, useState } from 'react'

/** A timer request from Beyond AI. Kept until a Timer window takes it, since the window may still be opening. */
export interface TimerCommand { seconds: number; label: string; at: number }

let pending: TimerCommand | null = null
const event = 'beyond:timer'

export function startTimer(minutes: number, label = ''): TimerCommand {
  pending = { seconds: Math.round(Math.min(600, Math.max(0.1, minutes)) * 60), label: label.slice(0, 60), at: Date.now() }
  window.dispatchEvent(new CustomEvent(event))
  return pending
}

/** Delivers each command once, to the Timer that is mounted. */
export function useTimerCommand(apply: (command: TimerCommand) => void) {
  const [, rerender] = useState(0)
  useEffect(() => {
    const take = () => {
      if (!pending) return
      const command = pending
      pending = null
      apply(command)
      rerender(n => n + 1)
    }
    take()
    window.addEventListener(event, take)
    return () => window.removeEventListener(event, take)
  }, [apply])
}
