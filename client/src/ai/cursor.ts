import './cursor.css'

type Point = { x: number; y: number }

let cursor: { root: HTMLDivElement; ring: HTMLDivElement; label: HTMLDivElement } | null = null
let at: Point | null = null
let hide = 0

function reducedMotion(): boolean {
  return matchMedia('(prefers-reduced-motion: reduce)').matches || document.querySelector('[data-reduced="true"]') !== null
}

function mount() {
  if (cursor?.root.isConnected) return cursor
  const part = (name: string) => Object.assign(document.createElement('div'), { className: `ai-cursor-${name}` })
  const root = part('root')
  root.classList.add('ai-cursor')
  root.setAttribute('aria-hidden', 'true')
  const ring = part('ring'), label = part('label')
  root.append(ring, part('dot'), label)
  // Inside the shell so it picks up --accent; position: fixed keeps it on the viewport.
  ;(document.querySelector('.beyond') ?? document.body).append(root)
  cursor = { root, ring, label }
  return cursor
}

const place = (el: HTMLElement, p: Point) => { el.style.transform = `translate(${p.x}px, ${p.y}px)` }

/**
 * Glide the glowing AI cursor to `target` along a gentle curve, pulse, then fade out a moment
 * later. Resolves on arrival so the caller can act while the pulse plays. Decorative only.
 */
export async function flyTo(target: Element | Point, label?: string): Promise<void> {
  const { root, ring, label: bubble } = mount()
  let to: Point
  if (target instanceof Element) {
    const box = target.getBoundingClientRect()
    to = { x: box.left + box.width / 2, y: box.top + box.height / 2 }
  } else to = target
  const from = at ?? { x: innerWidth / 2, y: innerHeight - 90 }
  at = to
  clearTimeout(hide)
  bubble.textContent = label ?? ''
  bubble.hidden = !label
  root.toggleAttribute('data-flip', to.x > innerWidth - 260)
  root.classList.add('visible')

  const dx = to.x - from.x, dy = to.y - from.y, distance = Math.hypot(dx, dy)
  if (!reducedMotion() && distance > 2 && typeof root.animate === 'function') {
    // Quadratic Bézier bowed to one side, sampled into keyframes; easing applies to the whole path.
    const bend = Math.min(140, distance * 0.28)
    const c = { x: (from.x + to.x) / 2 - (dy / distance) * bend, y: (from.y + to.y) / 2 + (dx / distance) * bend }
    const frames = Array.from({ length: 17 }, (_, i) => {
      const t = i / 16, u = 1 - t
      return { transform: `translate(${u * u * from.x + 2 * u * t * c.x + t * t * to.x}px, ${u * u * from.y + 2 * u * t * c.y + t * t * to.y}px)` }
    })
    const flight = root.animate(frames, { duration: 450, easing: 'cubic-bezier(.3,.6,.2,1)' })
    place(root, to)
    // Background tabs may never finish animations: don't let a hidden tab stall the agent.
    await Promise.race([flight.finished.catch(() => undefined), new Promise(r => setTimeout(r, 650))])
    ring.animate([{ transform: 'scale(.5)', opacity: 0.95 }, { transform: 'scale(2.6)', opacity: 0 }], { duration: 560, easing: 'ease-out' })
  } else place(root, to)

  hide = window.setTimeout(() => root.classList.remove('visible'), 1100)
}
