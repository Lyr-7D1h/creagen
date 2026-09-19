import type { WebGLResources } from './webgl'

export abstract class Renderable {
  // TODO: make implementation detail
  abstract _svg(): SVGElement
  abstract _canvas(ctx: CanvasRenderingContext2D): void
  abstract _webgl(
    gl: WebGL2RenderingContext,
    resources: WebGLResources,
    matrix: Float32Array,
  ): void
  _dirty: boolean = true
}
