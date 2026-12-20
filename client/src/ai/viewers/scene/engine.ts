import {
  Box3, CanvasTexture, Color, ConeGeometry, CylinderGeometry, DirectionalLight, DoubleSide, FrontSide, Group, HemisphereLight,
  Mesh, MeshBasicMaterial, MeshPhysicalMaterial, NeutralToneMapping, PerspectiveCamera, PlaneGeometry,
  PCFShadowMap, PMREMGenerator, Scene, ShadowMaterial, Sphere, SphereGeometry, TorusGeometry, Vector3, WebGLRenderer, type BufferGeometry,
} from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { HOME, clampView, fitDistance, panOffset, type View } from './camera'
import type { SceneData } from './index'

/**
 * The WebGL half of SceneView, loaded on demand so three.js stays in its own chunk.
 * It owns its canvas (a fresh one per mount, so a lost context never leaks into the next),
 * the render loop, and all pointer, wheel and keyboard input on the host element.
 */

export interface SceneOptions {
  reduced: boolean
  /** Spin speed in radians per second, and whether to start spinning. */
  autoRotate: number
  rotating: boolean
  accent: string
  /** Label elements by primitive index; the engine positions them every frame. */
  labels: () => readonly (HTMLElement | null)[]
  onInteract: () => void
  onLost: () => void
  onRestored: () => void
}

export interface SceneHandle {
  resize: (width: number, height: number) => void
  setActive: (active: boolean) => void
  setAutoRotate: (on: boolean) => void
  zoom: (factor: number) => void
  reset: () => void
  capture: (labels: boolean) => Promise<Blob | null>
  dispose: () => void
}

const FOV = 35

/** Every primitive fits a unit cube at its position before scaling. Planes and tori lie flat. */
function geometries(): Record<SceneData['primitives'][number]['shape'], BufferGeometry> {
  return {
    box: new RoundedBoxGeometry(1, 1, 1, 4, 0.045),
    sphere: new SphereGeometry(0.5, 64, 40),
    cylinder: new CylinderGeometry(0.5, 0.5, 1, 64, 1),
    cone: new ConeGeometry(0.5, 1, 64, 1),
    torus: new TorusGeometry(0.38, 0.12, 32, 112).rotateX(Math.PI / 2),
    plane: new PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
  }
}

/** A soft round shadow, drawn once on a small canvas: no shadow maps needed. */
function shadowTexture() {
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
    g.addColorStop(0, 'rgba(0,0,0,0.62)')
    g.addColorStop(0.45, 'rgba(0,0,0,0.3)')
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, size, size)
  }
  return new CanvasTexture(canvas)
}

export function mountScene(host: HTMLElement, data: SceneData, options: SceneOptions): SceneHandle {
  const canvas = document.createElement('canvas')
  canvas.className = 'scene-canvas'
  const attributes: WebGLContextAttributes = { alpha: true, antialias: true, depth: true, stencil: false, premultipliedAlpha: true, powerPreference: 'high-performance' }
  // Ask for the context ourselves so a device without WebGL 2 fails quietly; the caller shows its fallback.
  const context = canvas.getContext('webgl2', attributes)
  if (!context) throw new Error('WebGL 2 is unavailable')
  const renderer = new WebGLRenderer({ canvas, context, ...attributes })
  host.prepend(canvas)
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.setClearColor(0x000000, 0)
  renderer.toneMapping = NeutralToneMapping
  renderer.toneMappingExposure = 1.05

  const scene = new Scene()
  const pmrem = new PMREMGenerator(renderer)
  const room = new RoomEnvironment()
  const environment = pmrem.fromScene(room, 0.04).texture
  room.dispose()
  scene.environment = environment
  scene.environmentIntensity = 0.6

  const accent = /^#[0-9a-f]{6}$/i.test(options.accent) ? options.accent : '#9cc8ff'
  // Key light from front-left above casts the only shadow; a cool rim tinted by the theme accent
  // traces the silhouette from behind.
  const key = new DirectionalLight(0xfff3e6, 2.4)
  const rim = new DirectionalLight(new Color(accent).lerp(new Color(0xbfdcff), 0.45), 2.1)
  scene.add(new HemisphereLight(0xe6efff, 0x2b241d, 0.8), key, rim)

  // Shared geometry per shape and material per colour: 200 primitives stay cheap.
  const shapes = geometries()
  const materials = new Map<string, MeshPhysicalMaterial>()
  const material = (hex: string, plane: boolean) => {
    const id = hex.toLowerCase() + (plane ? '|plane' : '')
    let m = materials.get(id)
    if (!m) {
      // Planes are usually floors: matte, so they never flare.
      m = new MeshPhysicalMaterial(plane
        ? { color: new Color(id.slice(0, 7)), roughness: 0.85, metalness: 0, side: DoubleSide }
        : { color: new Color(id.slice(0, 7)), roughness: 0.4, metalness: 0.04, clearcoat: 0.55, clearcoatRoughness: 0.22, side: FrontSide })
      materials.set(id, m)
    }
    return m
  }

  const model = new Group()
  const meshes = data.primitives.map((p) => {
    const mesh = new Mesh(shapes[p.shape], material(p.color, p.shape === 'plane'))
    mesh.position.set(...p.position)
    if (p.rotation) mesh.rotation.set(...p.rotation)
    if (p.scale) mesh.scale.set(...p.scale)
    mesh.castShadow = mesh.receiveShadow = true
    model.add(mesh)
    return mesh
  })
  scene.add(model)

  // Re-centre the model on the origin so huge coordinates keep their float precision.
  model.updateMatrixWorld(true)
  const bounds = new Box3().setFromObject(model)
  const centre = bounds.getCenter(new Vector3())
  model.position.sub(centre)
  model.updateMatrixWorld(true)
  bounds.translate(centre.clone().negate())
  const radius = Math.max(bounds.getBoundingSphere(new Sphere()).radius, 1e-3)

  const anchors = meshes.map((mesh) => {
    const box = new Box3().setFromObject(mesh)
    return new Vector3((box.min.x + box.max.x) / 2, box.max.y + radius * 0.025, (box.min.z + box.max.z) / 2)
  })

  const blob = shadowTexture()
  const shadow = new Mesh(
    new PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false, toneMapped: false }),
  )
  const size = bounds.getSize(new Vector3())
  shadow.scale.set(Math.max(size.x, size.y * 0.5, radius * 0.4) * 1.7, 1, Math.max(size.z, size.y * 0.5, radius * 0.4) * 1.7)
  shadow.position.set(0, bounds.min.y - radius * 0.004, 0)
  shadow.renderOrder = -2

  // A transparent floor that only shows the key light's shadow. Lights and camera are fixed to the
  // model, so the shadow map is drawn once rather than every frame.
  const catcher = new Mesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new ShadowMaterial({ opacity: 0.3, depthWrite: false }))
  catcher.scale.setScalar(radius * 6)
  catcher.position.y = bounds.min.y - radius * 0.002
  catcher.receiveShadow = true
  catcher.renderOrder = -1
  scene.add(shadow, catcher)
  key.position.set(-0.45, 0.85, 0.6).normalize().multiplyScalar(radius * 3)
  rim.position.set(0.55, 0.35, -0.8).multiplyScalar(radius * 3)
  key.castShadow = true
  Object.assign(key.shadow.camera, { left: -radius * 2, right: radius * 2, top: radius * 2, bottom: -radius * 2, near: radius * 0.5, far: radius * 6 })
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.mapSize.set(2048, 2048)
  key.shadow.radius = 5
  key.shadow.bias = -0.0004
  key.shadow.normalBias = radius * 0.006
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFShadowMap
  renderer.shadowMap.autoUpdate = false
  renderer.shadowMap.needsUpdate = true

  const camera = new PerspectiveCamera(FOV, 1, 0.01, 100)
  const home: View = { ...HOME, distance: fitDistance(radius, FOV, 1) }
  const goal: View = { ...home }
  const view: View = options.reduced ? { ...home } : { ...home, theta: home.theta - 0.9, phi: home.phi - 0.32, distance: home.distance * 2.3 }
  let width = 1
  let height = 1
  let touched = false
  let active = true
  let auto = options.rotating
  const autoSpeed = options.autoRotate || 0.35
  let spin = { theta: 0, phi: 0 }
  let raf = 0
  let last = 0

  const eye = new Vector3()
  const target = new Vector3()
  const toEye = new Vector3()
  const projected = new Vector3()

  const sizes = new WeakMap<HTMLElement, { w: number; h: number }>()
  const taken: { l: number; t: number; r: number; b: number }[] = []
  const toAnchor = new Vector3()

  /** Project each tag to its part's top; nearer tags win, and a tag that would overlap one is lifted above it. */
  function place() {
    const labels = options.labels()
    toEye.copy(eye).sub(target).normalize()
    const shown: { el: HTMLElement; x: number; y: number; z: number; far: boolean }[] = []
    for (let i = 0; i < anchors.length; i++) {
      const el = labels[i]
      if (!el) continue
      projected.copy(anchors[i]).project(camera)
      const visible = projected.z < 1 && Math.abs(projected.x) < 1.2 && Math.abs(projected.y) < 1.2
      el.style.visibility = visible ? 'visible' : 'hidden'
      if (!visible) continue
      const far = toAnchor.copy(anchors[i]).sub(target).dot(toEye) < -radius * 0.15
      shown.push({ el, x: ((projected.x + 1) / 2) * width, y: ((1 - projected.y) / 2) * height, z: projected.z, far })
    }
    shown.sort((a, b) => a.z - b.z)
    taken.length = 0
    for (const { el, x, y, far } of shown) {
      let size = sizes.get(el)
      if (!size?.w) sizes.set(el, (size = { w: el.offsetWidth, h: el.offsetHeight }))
      const box = { l: x - size.w / 2 - 2, r: x + size.w / 2 + 2, b: y - 9, t: y - 9 - size.h - 2 }
      let lift = 0
      for (let tries = 0; tries < 12; tries++) {
        const hit = taken.find((o) => box.l < o.r && box.r > o.l && box.t - lift < o.b && box.b - lift > o.t)
        if (!hit) break
        lift = box.b - hit.t
      }
      taken.push({ ...box, t: box.t - lift, b: box.b - lift })
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${(y - lift).toFixed(1)}px, 0) translate(-50%, -100%)`
      el.style.setProperty('--lead', `${(7 + lift).toFixed(1)}px`)
      // Tags on the far side of the model dim, as a depth cue.
      el.style.opacity = far ? '0.5' : '1'
    }
  }

  function draw() {
    const { theta, phi, distance, pan } = view
    target.set(pan[0], pan[1], pan[2])
    eye.set(Math.sin(phi) * Math.sin(theta), Math.cos(phi), Math.sin(phi) * Math.cos(theta)).multiplyScalar(distance).add(target)
    camera.position.copy(eye)
    camera.near = Math.max(distance - radius * 3, distance * 0.02, radius * 1e-4)
    camera.far = distance + radius * 6
    camera.updateProjectionMatrix()
    camera.lookAt(target)
    renderer.render(scene, camera)
    place()
  }

  function frame(now: number) {
    raf = 0
    const dt = last ? Math.min((now - last) / 1000, 0.1) : 1 / 60
    last = now
    let moving = false
    if (auto && pointers.size === 0) {
      goal.theta += autoSpeed * dt
      view.theta += autoSpeed * dt
      moving = true
    }
    if (Math.abs(spin.theta) + Math.abs(spin.phi) > 1e-5) {
      Object.assign(goal, clampView({ ...goal, theta: goal.theta + spin.theta, phi: goal.phi + spin.phi }, radius))
      view.theta = goal.theta
      view.phi = goal.phi
      const decay = Math.exp(-dt * 4.5)
      spin = { theta: spin.theta * decay, phi: spin.phi * decay }
      moving = true
    }
    const k = options.reduced ? 1 : 1 - Math.exp(-dt * 9)
    const ease = (a: number, b: number) => {
      if (Math.abs(b - a) > 1e-5 * Math.max(1, Math.abs(b))) moving = true
      return a + (b - a) * k
    }
    view.theta = ease(view.theta, goal.theta)
    view.phi = ease(view.phi, goal.phi)
    view.distance = ease(view.distance, goal.distance)
    view.pan = [ease(view.pan[0], goal.pan[0]), ease(view.pan[1], goal.pan[1]), ease(view.pan[2], goal.pan[2])]
    draw()
    if (moving) kick()
    else last = 0
  }

  function kick() {
    if (!raf && active) raf = requestAnimationFrame(frame)
  }

  function interact() {
    spin = { theta: 0, phi: 0 }
    if (!touched) {
      touched = true
      options.onInteract()
    }
  }

  function move(change: Partial<View>, immediate: boolean) {
    Object.assign(goal, clampView({ ...goal, ...change }, radius))
    if (immediate) Object.assign(view, { theta: goal.theta, phi: goal.phi, pan: goal.pan })
    kick()
  }

  function orbitBy(dx: number, dy: number) {
    move({ theta: goal.theta - (dx / Math.max(width, 1)) * Math.PI * 1.6, phi: goal.phi - (dy / Math.max(height, 1)) * Math.PI }, true)
  }
  function panBy(dx: number, dy: number) {
    move({ pan: panOffset(goal, dx, dy, height, FOV) }, true)
  }
  function zoom(factor: number) {
    move({ distance: goal.distance * factor }, false)
  }

  // ----- Input: mouse, touch, pen and the shell's synthetic hand pointers (never captured) -----

  interface Tracked { x: number; y: number; pan: boolean }
  const pointers = new Map<number, Tracked>()
  let pair: { distance: number; angle: number; x: number; y: number } | null = null
  let velocity = { theta: 0, phi: 0, time: 0 }

  const measure = () => {
    const [a, b] = [...pointers.values()]
    return { distance: Math.hypot(b.x - a.x, b.y - a.y), angle: Math.atan2(b.y - a.y, b.x - a.x), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
  }

  function down(event: PointerEvent) {
    if (pointers.size >= 2 || (event.pointerType === 'mouse' && event.button !== 0 && event.button !== 1 && event.button !== 2)) return
    event.preventDefault()
    host.focus({ preventScroll: true })
    interact()
    const pan = event.button === 2 || event.button === 1 || event.shiftKey || event.ctrlKey || event.metaKey
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY, pan })
    pair = pointers.size === 2 ? measure() : null
    velocity = { theta: 0, phi: 0, time: performance.now() }
    host.dataset.dragging = 'true'
    if (pointers.size === 1) {
      window.addEventListener('pointermove', pointerMove)
      window.addEventListener('pointerup', up)
      window.addEventListener('pointercancel', up)
      window.addEventListener('blur', drop)
    }
  }

  /** Focus left the page mid-drag: a release may never arrive, so let go of everything. */
  function drop() {
    pointers.clear()
    pair = null
    delete host.dataset.dragging
    stopListening()
    kick()
  }

  function pointerMove(event: PointerEvent) {
    const p = pointers.get(event.pointerId)
    if (!p) return
    const dx = event.clientX - p.x
    const dy = event.clientY - p.y
    p.x = event.clientX
    p.y = event.clientY
    if (pointers.size === 2 && pair) {
      // Two hands or two fingers: spread to zoom, move together to pan, twist to turn.
      const next = measure()
      if (next.distance > 4 && pair.distance > 4) move({ distance: goal.distance * (pair.distance / next.distance) }, false)
      let twist = next.angle - pair.angle
      if (twist > Math.PI) twist -= 2 * Math.PI
      if (twist < -Math.PI) twist += 2 * Math.PI
      panBy(next.x - pair.x, next.y - pair.y)
      move({ theta: goal.theta - twist }, true)
      pair = next
      return
    }
    if (p.pan) return panBy(dx, dy)
    const before = { theta: goal.theta, phi: goal.phi }
    orbitBy(dx, dy)
    const now = performance.now()
    const blend = Math.min(1, (now - velocity.time) / 50)
    velocity = {
      theta: velocity.theta * (1 - blend) + (goal.theta - before.theta) * blend,
      phi: velocity.phi * (1 - blend) + (goal.phi - before.phi) * blend,
      time: now,
    }
  }

  function up(event: PointerEvent) {
    if (!pointers.delete(event.pointerId)) return
    pair = pointers.size === 2 ? measure() : null
    if (pointers.size > 0) return
    delete host.dataset.dragging
    stopListening()
    // A flick keeps turning and glides to rest.
    if (!options.reduced && event.type === 'pointerup' && performance.now() - velocity.time < 80) {
      spin = { theta: velocity.theta, phi: velocity.phi }
    }
    kick()
  }

  function stopListening() {
    window.removeEventListener('pointermove', pointerMove)
    window.removeEventListener('pointerup', up)
    window.removeEventListener('pointercancel', up)
    window.removeEventListener('blur', drop)
  }

  function wheel(event: WheelEvent) {
    event.preventDefault()
    interact()
    const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1)
    zoom(Math.exp(Math.max(-1, Math.min(1, delta * 0.0016))))
  }

  function keydown(event: KeyboardEvent) {
    const step = 0.14
    const panStep = 40
    const actions: Record<string, () => void> = {
      ArrowLeft: () => (event.shiftKey ? panBy(panStep, 0) : move({ theta: goal.theta - step }, false)),
      ArrowRight: () => (event.shiftKey ? panBy(-panStep, 0) : move({ theta: goal.theta + step }, false)),
      ArrowUp: () => (event.shiftKey ? panBy(0, panStep) : move({ phi: goal.phi - step }, false)),
      ArrowDown: () => (event.shiftKey ? panBy(0, -panStep) : move({ phi: goal.phi + step }, false)),
      '+': () => zoom(0.8),
      '=': () => zoom(0.8),
      '-': () => zoom(1.25),
      _: () => zoom(1.25),
      '0': reset,
      Home: reset,
    }
    const action = actions[event.key]
    if (!action || event.altKey || event.ctrlKey || event.metaKey) return
    event.preventDefault()
    interact()
    action()
  }

  const noMenu = (event: Event) => event.preventDefault()

  function reset() {
    spin = { theta: 0, phi: 0 }
    Object.assign(goal, { ...home, pan: [0, 0, 0] })
    kick()
  }

  let contextLost = false
  function lost(event: Event) {
    event.preventDefault()
    contextLost = true
    cancelAnimationFrame(raf)
    raf = 0
    options.onLost()
  }
  const restored = () => options.onRestored()

  host.addEventListener('pointerdown', down)
  host.addEventListener('wheel', wheel, { passive: false })
  host.addEventListener('keydown', keydown)
  host.addEventListener('contextmenu', noMenu)
  host.addEventListener('dblclick', reset)
  canvas.addEventListener('webglcontextlost', lost)
  canvas.addEventListener('webglcontextrestored', restored)

  return {
    resize(w, h) {
      width = Math.max(1, Math.round(w))
      height = Math.max(1, Math.round(h))
      renderer.setSize(width, height, false)
      camera.aspect = width / height
      home.distance = fitDistance(radius, FOV, camera.aspect)
      // Until someone moves the camera, keep the whole model framed as the window changes shape.
      if (!touched) goal.distance = home.distance
      draw()
      kick()
    },
    setActive(on) {
      active = on
      if (!on) {
        cancelAnimationFrame(raf)
        raf = 0
        last = 0
      } else kick()
    },
    setAutoRotate(on) {
      auto = on
      kick()
    },
    zoom(factor) {
      interact()
      zoom(factor)
    },
    reset,
    capture(withLabels) {
      draw()
      const out = document.createElement('canvas')
      out.width = canvas.width
      out.height = canvas.height
      const ctx = out.getContext('2d')
      if (!ctx) return Promise.resolve(null)
      const g = ctx.createRadialGradient(out.width * 0.5, out.height * 0.42, 0, out.width * 0.5, out.height * 0.5, Math.hypot(out.width, out.height) * 0.6)
      g.addColorStop(0, '#2a3140')
      g.addColorStop(1, '#0d1016')
      ctx.fillStyle = g
      ctx.fillRect(0, 0, out.width, out.height)
      ctx.drawImage(canvas, 0, 0)
      if (withLabels) {
        const scale = out.width / width
        ctx.font = `500 ${12 * scale}px Inter, system-ui, sans-serif`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        options.labels().forEach((el) => {
          if (!el || el.style.visibility === 'hidden') return
          const box = el.getBoundingClientRect()
          const root = host.getBoundingClientRect()
          const text = el.textContent ?? ''
          const x = (box.left - root.left + box.width / 2) * scale
          const y = (box.top - root.top + box.height / 2) * scale
          const w = ctx.measureText(text).width + 18 * scale
          const h = 22 * scale
          ctx.globalAlpha = Number(el.style.opacity || 1)
          ctx.fillStyle = '#1c2029d9'
          ctx.beginPath()
          ctx.roundRect(x - w / 2, y - h / 2, w, h, h / 2)
          ctx.fill()
          ctx.strokeStyle = '#ffffff40'
          ctx.lineWidth = scale
          ctx.stroke()
          ctx.fillStyle = '#fff'
          ctx.fillText(text, x, y + scale * 0.5)
        })
        ctx.globalAlpha = 1
      }
      return new Promise((resolve) => out.toBlob(resolve, 'image/png'))
    },
    dispose() {
      cancelAnimationFrame(raf)
      stopListening()
      host.removeEventListener('pointerdown', down)
      host.removeEventListener('wheel', wheel)
      host.removeEventListener('keydown', keydown)
      host.removeEventListener('contextmenu', noMenu)
      host.removeEventListener('dblclick', reset)
      canvas.removeEventListener('webglcontextlost', lost)
      canvas.removeEventListener('webglcontextrestored', restored)
      delete host.dataset.dragging
      canvas.remove()
      // A lost context already took every GPU resource with it; releasing them again only raises errors.
      if (contextLost) return
      for (const g of Object.values(shapes)) g.dispose()
      for (const m of materials.values()) m.dispose()
      shadow.geometry.dispose()
      shadow.material.dispose()
      catcher.geometry.dispose()
      catcher.material.dispose()
      key.shadow.dispose()
      blob.dispose()
      environment.dispose()
      pmrem.dispose()
      renderer.dispose()
      // Free the GPU context now; browsers cap how many may live at once.
      renderer.forceContextLoss()
    },
  }
}
