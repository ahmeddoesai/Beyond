import type { Artifact } from '@beyond/shared'

/**
 * Conventions the AI's scene output is drawn with: y is up, units are arbitrary (the camera frames
 * the whole model), rotation is XYZ Euler in radians, and every shape fits a 1×1×1 cube before
 * `scale`: box 1×1×1, sphere and cylinder and cone 1 wide by 1 tall, torus 1 across lying flat,
 * plane 1×1 lying flat (a floor).
 */
export type SceneData = Extract<Artifact, { kind: 'scene' }>['data']
export { SceneView } from './SceneView'
