/** Orbit-camera maths, kept free of three.js so it is cheap to test. Angles in radians. */

export interface View {
  /** Around the vertical axis. */
  theta: number
  /** From straight up (0) to straight down (π). */
  phi: number
  distance: number
  pan: [number, number, number]
}

/** A three-quarter view from slightly above. */
export const HOME: View = { theta: 0.62, phi: 1.16, distance: 1, pan: [0, 0, 0] }

/** Distance at which a sphere of `radius` fills the narrower side of the view. */
export function fitDistance(radius: number, fovDeg: number, aspect: number) {
  const half = (fovDeg * Math.PI) / 360
  const horizontal = Math.atan(Math.tan(half) * aspect)
  return (radius / Math.sin(Math.min(half, horizontal))) * 1.04
}

export function clampView(view: View, radius: number): View {
  const [x, y, z] = view.pan
  const length = Math.hypot(x, y, z)
  const limit = radius * 2.5
  const k = length > limit ? limit / length : 1
  return {
    theta: view.theta,
    phi: Math.min(Math.PI - 0.05, Math.max(0.05, view.phi)),
    distance: Math.min(radius * 16, Math.max(radius * 0.6, view.distance)),
    pan: [x * k, y * k, z * k],
  }
}

/** Where the orbit target moves when the picture is dragged by (dx, dy) pixels. */
export function panOffset(view: View, dx: number, dy: number, height: number, fovDeg: number): View['pan'] {
  const perPixel = (2 * view.distance * Math.tan((fovDeg * Math.PI) / 360)) / Math.max(height, 1)
  const { theta, phi, pan } = view
  const right = [Math.cos(theta), 0, -Math.sin(theta)]
  const up = [-Math.cos(phi) * Math.sin(theta), Math.sin(phi), -Math.cos(phi) * Math.cos(theta)]
  return [0, 1, 2].map((i) => pan[i] + (-right[i] * dx + up[i] * dy) * perPixel) as View['pan']
}
