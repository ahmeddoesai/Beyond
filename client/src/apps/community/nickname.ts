import { useEffect, useState } from 'react'
import { validNickname } from './api'

const key = 'beyond.nickname.v1'
const event = 'beyond-nickname'

function read(): string {
  try {
    return validNickname(localStorage.getItem(key) ?? '') ?? ''
  } catch {
    return '' // storage blocked
  }
}

/** The locally saved community nickname ('' until set). `save` returns false for a nickname that isn't allowed. */
export function useNickname(): [string, (value: string) => boolean] {
  const [nickname, setNickname] = useState(read)
  useEffect(() => {
    // Keep every open app (Community, Arcade, Studio) in sync.
    const sync = () => setNickname(read())
    window.addEventListener(event, sync)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener(event, sync)
      window.removeEventListener('storage', sync)
    }
  }, [])
  function save(value: string) {
    const valid = validNickname(value)
    if (!valid) return false
    try {
      localStorage.setItem(key, valid)
      window.dispatchEvent(new Event(event))
    } catch {
      // Storage blocked: still usable in this app for this session.
    }
    setNickname(valid)
    return true
  }
  return [nickname, save]
}
