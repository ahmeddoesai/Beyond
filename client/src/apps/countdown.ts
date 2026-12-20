export type Countdown = { duration: number; remaining: number; deadline: number | null }

export function countdown(seconds: number): Countdown {
  return { duration: seconds * 1000, remaining: seconds * 1000, deadline: null }
}

export function tick(timer: Countdown, now: number): Countdown {
  if (timer.deadline === null) return timer
  const remaining = Math.max(0, Math.min(timer.remaining, timer.deadline - now))
  return { ...timer, remaining, deadline: remaining ? timer.deadline : null }
}

export function toggleTimer(timer: Countdown, now: number): Countdown {
  if (timer.deadline !== null) return { ...tick(timer, now), deadline: null }
  const remaining = timer.remaining || timer.duration
  return { ...timer, remaining, deadline: now + remaining }
}

export function formattedTime(remaining: number) {
  const seconds = Math.ceil(remaining / 1000)
  return [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, '0')).join(':')
}
