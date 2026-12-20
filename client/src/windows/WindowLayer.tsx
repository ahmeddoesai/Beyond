import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { Copy, Minus, Square, X } from 'lucide-react'
import { adjust, apps, edges, fit, type AppId, type DesktopWindow, type Handle, type Rect, type Size } from './layout'
import type { WindowManager } from './useWindows'
import './windows.css'

type LayerProps = {
  manager: WindowManager
  titleFor: (id: AppId) => string
  iconFor: (id: AppId) => ReactNode
  renderApp: (id: AppId) => ReactNode
  lang: 'en' | 'ar'
}

const labels = {
  en: {
    minimize: 'Minimize', maximize: 'Maximize', restore: 'Restore', close: 'Close',
    drag: 'Drag or use arrow keys to move. Shift and arrow keys resize. Enter maximizes or restores.',
  },
  ar: {
    minimize: 'تصغير', maximize: 'تكبير', restore: 'استعادة الحجم', close: 'إغلاق',
    drag: 'اسحب أو استخدم الأسهم للتحريك. استخدم Shift مع الأسهم لتغيير الحجم، وEnter للتكبير أو الاستعادة.',
  },
}

export function WindowLayer({ manager, ...props }: LayerProps) {
  const { layerRef, windows } = manager
  const [size, setSize] = useState<Size>({ w: 0, h: 0 })
  useLayoutEffect(() => {
    const node = layerRef.current
    if (!node) return
    function measure() {
      if (node) setSize({ w: node.clientWidth, h: node.clientHeight })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [layerRef])

  // Keep the DOM order stable so changing z-order can't blur a text input.
  return (
    <div ref={layerRef} className="bw-layer">
      {apps.map(id => {
        const z = windows.findIndex(item => item.id === id)
        const item = windows[z]
        return item && (
          <WindowFrame key={id} item={item} manager={manager} z={z} size={size} {...props}>
            {props.renderApp(id)}
          </WindowFrame>
        )
      })}
    </div>
  )
}

// The glass catches a soft light where the pointer is.
function glow(event: ReactPointerEvent<HTMLElement>) {
  const pane = event.currentTarget, box = pane.getBoundingClientRect()
  pane.style.setProperty('--px', `${event.clientX - box.left}px`)
  pane.style.setProperty('--py', `${event.clientY - box.top}px`)
  pane.style.setProperty('--lit', '1')
}

const directions: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
}

type FrameProps = Omit<LayerProps, 'renderApp'> & {
  item: DesktopWindow
  size: Size
  z: number
  children: ReactNode
}

function WindowFrame({ item, size, z, manager, iconFor, titleFor, lang, children }: FrameProps) {
  const { id, minimized, maximized } = item
  const text = labels[lang]
  const title = titleFor(id)
  const [preview, setPreview] = useState<Rect | null>(null)
  const release = useRef<(() => void) | null>(null)
  const rect = maximized ? { x: 0, y: 0, ...size } : fit(preview ?? item, size)

  // A resize, minimization or unmount can interrupt a pointer stream.
  useLayoutEffect(() => {
    setPreview(null)
    return () => release.current?.()
  }, [size.w, size.h, minimized, maximized])

  function keyboard(event: KeyboardEvent) {
    if (event.altKey || event.metaKey || event.ctrlKey) return
    if (event.key === 'Enter') {
      event.preventDefault()
      if (!event.repeat) manager.toggleMaximize(id)
      return
    }
    const delta = directions[event.key]
    if (maximized || !delta) return
    event.preventDefault()
    const [dx, dy] = delta
    manager.place(id, adjust(rect, size, event.shiftKey ? 'se' : 'move', dx * 16, dy * 16))
  }

  // Render a local preview during the gesture. Commit one position to storage at release.
  function start(event: ReactPointerEvent<HTMLElement>, handle: Handle) {
    if (maximized || event.button !== 0 || release.current) return
    const { pointerId, currentTarget, clientX, clientY } = event
    event.preventDefault()
    if (handle === 'move') currentTarget.focus({ preventScroll: true })
    // Camera pointers are synthetic and don't belong to the browser's active pointer list.
    if (event.isTrusted) currentTarget.setPointerCapture(pointerId)

    const controller = new AbortController()
    const options = { signal: controller.signal, capture: true }
    function cleanUp() {
      controller.abort()
      if (currentTarget.hasPointerCapture(pointerId)) currentTarget.releasePointerCapture(pointerId)
      release.current = null
    }
    function position(e: PointerEvent) {
      return adjust(rect, size, handle, Math.round(e.clientX - clientX), Math.round(e.clientY - clientY))
    }
    function cancel() {
      cleanUp()
      setPreview(null)
    }
    function interrupt(e: PointerEvent) {
      if (e.pointerId === pointerId) cancel()
    }
    function move(e: PointerEvent) {
      if (e.pointerId === pointerId) setPreview(position(e))
    }
    function finish(e: PointerEvent) {
      if (e.pointerId !== pointerId) return
      cancel()
      if (e.clientX !== clientX || e.clientY !== clientY) manager.place(id, position(e))
    }
    release.current = cleanUp
    window.addEventListener('pointermove', move, options)
    window.addEventListener('pointerup', finish, options)
    window.addEventListener('pointercancel', interrupt, options)
    window.addEventListener('lostpointercapture', interrupt, options)
    window.addEventListener('blur', cancel, { signal: controller.signal })
  }

  const active = manager.activeId === id
  const sizeLabel = maximized ? text.restore : text.maximize
  return (
    <section
      className="bw-window"
      aria-label={title}
      data-window-id={id}
      data-active={active}
      data-maximized={maximized}
      hidden={minimized}
      onPointerDownCapture={() => !active && manager.focus(id)}
      onFocusCapture={() => !active && manager.focus(id)}
      onPointerMove={glow}
      onPointerLeave={event => event.currentTarget.style.setProperty('--lit', '0')}
      style={{ width: rect.w, height: rect.h, transform: `translate3d(${rect.x}px,${rect.y}px,0)`, zIndex: z }}
    >
      <div className="bw-titlebar">
        <div
          className="bw-title" data-drag-handle="" tabIndex={0} role="group"
          aria-label={title} aria-description={text.drag} title={text.drag}
          onKeyDown={keyboard} onDoubleClick={() => manager.toggleMaximize(id)}
          onPointerDown={event => start(event, 'move')}
        >
          {iconFor(id)}
          <span>{title}</span>
        </div>
        <button type="button" data-gesture="" aria-label={text.minimize} title={text.minimize} onClick={() => manager.minimize(id)}>
          <Minus />
        </button>
        <button type="button" data-gesture="" aria-label={sizeLabel} title={sizeLabel} onClick={() => manager.toggleMaximize(id)}>
          {maximized ? <Copy /> : <Square />}
        </button>
        <button type="button" aria-label={text.close} title={text.close} onClick={() => manager.close(id)}>
          <X />
        </button>
      </div>
      <div className="bw-content">{children}</div>
      {!maximized && edges.map(edge => (
        <div
          key={edge} className="bw-edge" data-resize={edge} aria-hidden="true"
          style={{ cursor: edge + '-resize' }} onPointerDown={event => start(event, edge)}
        />
      ))}
    </section>
  )
}
