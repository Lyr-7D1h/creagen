import { CREAGEN_PRECISION } from '../constants'
import type { GeometricOptions } from './Geometry'
import { Geometry } from './Geometry'
import {
  type WebGLResources,
  circleFillVertices,
  circleStrokeVertices,
  colorToRGBA,
  createRotationMatrix,
  drawTriangles,
  multiplyMat3,
} from './webgl'

export type CircleOptions = GeometricOptions
export class Circle extends Geometry {
  constructor(
    public x: number,
    public y: number,
    public radius: number,
    opts: CircleOptions,
  ) {
    super(opts)
  }

  override _svg(): SVGCircleElement {
    this._dirty = false
    const element = document.createElementNS(
      'http://www.w3.org/2000/svg',
      'circle',
    )
    element.setAttribute('r', this.radius.toFixed(CREAGEN_PRECISION))
    element.setAttribute('cx', this.x.toFixed(CREAGEN_PRECISION))
    element.setAttribute('cy', this.y.toFixed(CREAGEN_PRECISION))
    super._applySvgOptions(element)

    return element
  }

  override _canvas(ctx: CanvasRenderingContext2D) {
    this._dirty = false
    ctx.beginPath()
    ctx.arc(this.x, this.y, this.radius, 0, 2 * Math.PI)
    this._applyCanvasOptions(ctx)
    ctx.closePath()
  }

  _webgl(
    gl: WebGL2RenderingContext,
    resources: WebGLResources,
    matrix: Float32Array,
  ) {
    this._dirty = false

    // Build local matrix: base × rotation (if any)
    let localMatrix = matrix
    if (this.options.rotation !== 0) {
      const rotMat = createRotationMatrix(this.options.rotation, this.x, this.y)
      localMatrix = multiplyMat3(matrix, rotMat)
    }

    resources.colorShader.use(gl)

    if (this.options.fill) {
      const fillColor = colorToRGBA(this.options.fill)
      fillColor[3] = this.options.fillOpacity
      const vertices = circleFillVertices(this.x, this.y, this.radius)
      drawTriangles(gl, resources.colorShader, vertices, fillColor, localMatrix)
    } else {
      const strokeColor = colorToRGBA(this.options.stroke)
      const vertices = circleStrokeVertices(
        this.x,
        this.y,
        this.radius,
        this.options.strokeWidth,
      )
      drawTriangles(
        gl,
        resources.colorShader,
        vertices,
        strokeColor,
        localMatrix,
      )
    }
  }
}
