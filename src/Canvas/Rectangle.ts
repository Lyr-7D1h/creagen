import type { GeometricOptions } from './Geometry'
import { Geometry } from './Geometry'
import {
  type WebGLResources,
  colorToRGBA,
  createRotationMatrix,
  drawTriangles,
  multiplyMat3,
  rectFillVertices,
  rectStrokeVertices,
} from './webgl'

export type RectangleOptions = GeometricOptions

export class Rectangle extends Geometry<RectangleOptions> {
  x: number
  y: number
  width: number
  height: number

  constructor(
    x: number,
    y: number,
    width: number,
    height: number,
    opts: RectangleOptions,
  ) {
    super(opts)
    this.x = x
    this.y = y
    this.width = width
    this.height = height
  }

  _svg() {
    this._dirty = false
    const element = document.createElementNS(
      'http://www.w3.org/2000/svg',
      'rect',
    )
    element.setAttribute('width', this.width.toString())
    element.setAttribute('height', this.height.toString())
    element.setAttribute('x', this.x.toString())
    element.setAttribute('y', this.y.toString())

    if (this.options.rotation !== 0) {
      const cx = this.x + this.width / 2
      const cy = this.y + this.height / 2
      const degrees = (this.options.rotation * 180) / Math.PI
      element.setAttribute('transform', `rotate(${degrees} ${cx} ${cy})`)
    }

    super._applySvgOptions(element)
    return element
  }

  _canvas(ctx: CanvasRenderingContext2D) {
    this._dirty = false

    if (this.options.rotation !== 0) {
      ctx.save()
      const cx = this.x + this.width / 2
      const cy = this.y + this.height / 2
      ctx.translate(cx, cy)
      ctx.rotate(this.options.rotation)
      ctx.translate(-cx, -cy)
    }

    this._applyCanvasOptions(ctx)
    ctx.fillRect(this.x, this.y, this.width, this.height)

    if (this.options.rotation !== 0) {
      ctx.restore()
    }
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
      const cx = this.x + this.width / 2
      const cy = this.y + this.height / 2
      const rotMat = createRotationMatrix(this.options.rotation, cx, cy)
      localMatrix = multiplyMat3(matrix, rotMat)
    }

    resources.colorShader.use(gl)

    if (this.options.fill) {
      const fillColor = colorToRGBA(this.options.fill)
      fillColor[3] = this.options.fillOpacity
      const vertices = rectFillVertices(this.x, this.y, this.width, this.height)
      drawTriangles(gl, resources.colorShader, vertices, fillColor, localMatrix)
    } else {
      const strokeColor = colorToRGBA(this.options.stroke)
      const vertices = rectStrokeVertices(
        this.x,
        this.y,
        this.width,
        this.height,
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
