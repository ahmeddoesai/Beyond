import { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react'
import { front, update, type AppId, type Rect } from './layout'

import { loadLayout, saveLayout, snapshot } from './storage'

export function useWindows(start: Awaited<ReturnType<typeof loadLayout>>, accent: string, assistant: boolean) {
  const [windows, dispatch] = useReducer(update, start.windows)
  const version = useRef(start.version)
  const [storageUnavailable, setStorageUnavailable] = useState(false)
  const layerRef = useRef<HTMLDivElement>(null)
  const focusTitle = useRef(false)
  const activeId = front(windows)

  useEffect(() => {
    let current = true
    try {
      const data = snapshot(windows, ++version.current, accent, assistant)
      void saveLayout(data).then(ok => { if (current) setStorageUnavailable(!ok) })
    } catch { setStorageUnavailable(true) }
    return () => { current = false }
  }, [windows, accent, assistant])

  useLayoutEffect(() => {
    if (!focusTitle.current) return
    focusTitle.current = false
    // A window opened by voice or by Beyond AI must not take the keyboard from someone who is typing.
    const field = document.activeElement
    if (field?.matches('input, textarea, select') && !field.closest('[hidden]')) return
    if (activeId) {
      layerRef.current?.querySelector<HTMLElement>(
        `[data-window-id="${activeId}"] [data-drag-handle]`,
      )?.focus({ preventScroll: true })
    }
  }, [windows, activeId])

  function show(type: 'open' | 'toggle', id: AppId) {
    const layer = layerRef.current
    const size = { w: layer?.clientWidth || window.innerWidth, h: layer?.clientHeight || window.innerHeight }
    focusTitle.current = true
    dispatch({ type, id, size })
  }

  function hide(type: 'close' | 'minimize', id: AppId) {
    focusTitle.current = true
    dispatch({ type, id })
  }

  return {
    windows, layerRef, activeId, storageUnavailable,
    open: (id: AppId) => show('open', id),
    toggle: (id: AppId) => show('toggle', id),
    focus: (id: AppId) => dispatch({ type: 'focus', id }),
    minimize: (id: AppId) => hide('minimize', id),
    close: (id: AppId) => hide('close', id),
    toggleMaximize: (id: AppId) => dispatch({ type: 'maximize', id }),
    place: (id: AppId, rect: Rect) => dispatch({ type: 'place', id, rect }),
  }
}

export type WindowManager = ReturnType<typeof useWindows>
