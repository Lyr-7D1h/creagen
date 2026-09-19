import type { GeometricOptions } from './Geometry'
import { Geometry } from './Geometry'
import {
  type WebGLResources,
  arcFillVertices,
  arcStrokeVertices,
  colorToRGBA,
  createRotationMatrix,
  drawTriangles,
  multiplyMat3,
} from './webgl'

export type ArcOptions = GeometricOptions
export class Arc extends Geometry {
  constructor(
    options: GeometricOptions,
    public x: number,
    public y: number,
    public radius: number,
    public startAngle: number,
    public endAngle: number,
    public counterclockwise?: boolean,
  ) {
    super(options)
  }

  override _svg(): SVGCircleElement {
    this._dirty = false
    throw Error('Not implemented')
  }

  override _canvas(ctx: CanvasRenderingContext2D) {
    this._dirty = false
    ctx.beginPath()
    ctx.arc(
      this.x,
      this.y,
      this.radius,
      this.startAngle,
      this.endAngle,
      this.counterclockwise,
    )
    this._applyCanvasOptions(ctx)
    ctx.fill()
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

    // Adjust angles for counterclockwise
    let start = this.startAngle
    let end = this.endAngle
    if (this.counterclockwise && end > start) {
      // Swap
      ;[start, end] = [end, start]
    }

    if (this.options.fill) {
      const fillColor = colorToRGBA(this.options.fill)
      fillColor[3] = this.options.fillOpacity
      const vertices = arcFillVertices(this.x, this.y, this.radius, start, end)
      drawTriangles(gl, resources.colorShader, vertices, fillColor, localMatrix)
    } else {
      const strokeColor = colorToRGBA(this.options.stroke)
      const vertices = arcStrokeVertices(
        this.x,
        this.y,
        this.radius,
        this.options.strokeWidth,
        start,
        end,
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
