import type { Color } from '../Color'
import { Conversion } from '../Conversion'
import type { Vector } from '../Vector'
import { vec } from '../Vector'
import { solveTriadiagonalMatrix } from '../lin'
import * as Math from '../math'
import type { FlatBounds } from '../types'
import type { GeometricOptions } from './Geometry'
import { Geometry } from './Geometry'
import {
  type WebGLResources,
  createRotationMatrix,
  createTextureFromCanvas,
  drawTexturedQuad,
  multiplyMat3,
} from './webgl'

export interface PathOptions extends GeometricOptions {
  /** Connect the first point with the last point */
  closed: boolean
  /** Wrap the path around a certain bound */
  wrapAround: FlatBounds<2> | null
  /** Control curve tension (0.0-1.0): higher values make sharper curves */
  tension: number
}

function isSmooth(options: PathOptions): boolean {
  return options.tension < 1
}

interface PathSegment {
  points: Vector<2>[]
  options: PathOptions
}

// TODO: enable some kind of clone `new Path().clone()`
export class Path extends Geometry<PathOptions> {
  private readonly _segments: PathSegment[] = []
  /** Reference to current segment */
  currentPoints: Vector<2>[] = undefined!

  constructor(options: PathOptions) {
    super(options)
    this.newSegment()
  }

  /** Create a new path segment with a set of options */
  private newSegment(): void {
    const points: Vector<2>[] = []

    if (this.currentPoints) {
      const pointsLength = this.currentPoints.length
      // don't do anything if segment is empty
      if (pointsLength === 0) return
      // add last point from previous segment
      points.push(this.currentPoints[pointsLength - 1])
    }
    this.currentPoints = points
    this.options = { ...this.options }
    this._segments.push({
      points: points,
      options: this.options,
    })
  }

  /*
   * Set stroke width for the path
   */
  override strokeWidth(width: number): this {
    if (this.options.strokeWidth === width) return this
    this._dirty = true
    this.newSegment()
    super.strokeWidth(width)
    return this
  }

  /**
   * Set stroke color for the path
   */
  override stroke(color: Color): this {
    if (this.options.stroke === color) return this
    this._dirty = true
    this.newSegment()
    super.stroke(color)
    return this
  }

  /**
   * Set fill color for the path
   */
  override fill(color: Color | null): this {
    if (this.options.fill === color) return this
    this._dirty = true
    this.newSegment()
    super.fill(color)
    return this
  }

  /**
   * Set fill opacity for the path
   */
  override fillOpacity(opacity: number): this {
    if (this.options.fillOpacity === opacity) return this
    this._dirty = true
    this.newSegment()
    super.fillOpacity(opacity)
    return this
  }

  /**
   * Set smooth option for the path
   * @param tension Control curve tension (0.0-1.0): higher values make sharper curves, by default smooth (0)
   */
  smooth(tension: number = 0): this {
    if (this.options.tension === tension) return this
    this._dirty = true
    this.newSegment()
    this.options.tension = tension
    return this
  }

  /**
   * Set whether the path should be closed (connect first and last points)
   */
  closed(closed: boolean = true): this {
    if (this.options.closed === closed) return this
    this._dirty = true
    this.newSegment()
    this.options.closed = closed
    return this
  }

  /**
   * Set wrap around bounds for the path
   */
  wrapAround(bounds: FlatBounds<2> | null): this {
    if (this.options.wrapAround === bounds) return this
    this._dirty = true
    this.newSegment()
    this.options.wrapAround = bounds
    return this
  }

  /** Get information about current segments (for debugging) */
  segments(): ReadonlyArray<Readonly<PathSegment>> {
    return this._segments
  }

  /** Get all points in the path */
  points() {
    return this._segments.reduce(
      (a, c) => a.concat(c.points),
      [] as Vector<2>[],
    )
  }

  /** Get total number of points across all segments */
  size(): number {
    return this._segments.reduce(
      (total, segment) => total + segment.points.length,
      0,
    )
  }

  /** TODO: https://github.com/xaviergonz/js-angusj-clipper */
  // union(path: Path) {}

  add(points: ArrayLike<number>[]): this
  add(v: ArrayLike<number>): this
  add(x: number, y: number): this
  add(
    x1: number | ArrayLike<number> | ArrayLike<ArrayLike<number>>,
    x2?: number,
  ): this {
    this._dirty = true
    if (typeof x1 === 'number' && typeof x2 === 'number') {
      this.currentPoints.push(vec(x1, x2))
    } else if (Conversion.isArrayLike(x1)) {
      const vectors = Conversion.isFlatNumberArray(x1)
        ? Conversion.toVectorArray(x1, 2)
        : Conversion.toVectorArray(x1, 2)
      if (vectors.length === 1) {
        this.currentPoints.push(vectors[0])
      } else {
        this.currentPoints.push(...vectors)
      }
    } else {
      throw Error('Invalid arguments given')
    }
    return this
  }

  _svg(): SVGPathElement | SVGGElement {
    this._dirty = false
    // If all segments have the same visual options, combine them into one path
    const hasUniformOptions = this._segments.every(
      (segment) =>
        segment.options.strokeWidth === this._segments[0].options.strokeWidth &&
        segment.options.stroke === this._segments[0].options.stroke &&
        segment.options.fill === this._segments[0].options.fill &&
        segment.options.fillOpacity === this._segments[0].options.fillOpacity,
    )

    if (hasUniformOptions) {
      // Single path element
      const element = document.createElementNS(
        'http://www.w3.org/2000/svg',
        'path',
      )
      super._applySvgOptions(element)

      let combinedPath = ''
      for (const segment of this._segments) {
        if (segment.points.length === 0) continue
        const segmentPath = svgPath(segment)
        if (segmentPath) {
          combinedPath += (combinedPath ? ' ' : '') + segmentPath
        }
      }

      element.setAttribute('d', combinedPath)
      return element
    } else {
      // Multiple path elements in a group
      const group = document.createElementNS('http://www.w3.org/2000/svg', 'g')

      for (const segment of this._segments) {
        if (segment.points.length === 0) continue

        const pathElement = document.createElementNS(
          'http://www.w3.org/2000/svg',
          'path',
        )

        // Apply segment-specific options
        pathElement.setAttribute('stroke', segment.options.stroke.hex())
        pathElement.setAttribute(
          'fill',
          segment.options.fill === null ? 'none' : segment.options.fill.hex(),
        )
        pathElement.setAttribute(
          'fill-opacity',
          segment.options.fillOpacity.toString(),
        )
        pathElement.setAttribute(
          'stroke-width',
          segment.options.strokeWidth.toString(),
        )

        const segmentPath = svgPath(segment)
        if (segmentPath) {
          pathElement.setAttribute('d', segmentPath)
          group.appendChild(pathElement)
        }
      }

      return group
    }
  }

  _canvas(ctx: CanvasRenderingContext2D): void {
    this._dirty = false
    // Render each segment with its own options
    for (const segment of this._segments) {
      if (segment.points.length === 0) continue

      const path = new Path2D(svgPath(segment))
      ctx.beginPath()

      // Apply segment-specific options
      ctx.lineWidth = segment.options.strokeWidth
      ctx.strokeStyle = segment.options.stroke.hex()

      if (segment.options.fill) {
        ctx.save()
        ctx.fillStyle = segment.options.fill.hex()
        ctx.globalAlpha = ctx.globalAlpha * segment.options.fillOpacity
        ctx.fill(path)
        ctx.restore()
      }

      if (segment.options.strokeWidth > 0) {
        ctx.stroke(path)
      }
    }
  }

  private _glTexture: WebGLTexture | null = null
  private _glTextureWidth = 0
  private _glTextureHeight = 0

  _webgl(
    gl: WebGL2RenderingContext,
    resources: WebGLResources,
    matrix: Float32Array,
  ) {
    this._dirty = false

    // Determine total bounds across all segments
    if (this._segments.length === 0) return

    // Find the bounding box of all points
    const allPoints = this.points()
    if (allPoints.length === 0) return

    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity

    // Add padding for stroke width tension
    const maxStroke = this._segments.reduce(
      (max, s) => Math.max(max, s.options.strokeWidth),
      0,
    )
    const padding = Math.max(10, maxStroke * 2)

    for (const p of allPoints) {
      minX = Math.min(minX, p.x)
      minY = Math.min(minY, p.y)
      maxX = Math.max(maxX, p.x)
      maxY = Math.max(maxY, p.y)
    }

    const bboxW = Math.max(1, maxX - minX + padding * 2)
    const bboxH = Math.max(1, maxY - minY + padding * 2)

    // Re-render texture if needed
    if (
      !this._glTexture ||
      this._glTextureWidth !== bboxW ||
      this._glTextureHeight !== bboxH
    ) {
      // Clean up old texture
      if (this._glTexture) {
        gl.deleteTexture(this._glTexture)
        this._glTexture = null
      }

      // Create offscreen canvas at the bounding box size
      const canvas = document.createElement('canvas')
      canvas.width = Math.ceil(bboxW)
      canvas.height = Math.ceil(bboxH)
      this._glTextureWidth = Math.ceil(bboxW)
      this._glTextureHeight = Math.ceil(bboxH)

      const ctx = canvas.getContext('2d')
      if (!ctx) return

      // Transform to account for padding offset
      ctx.save()
      ctx.translate(-minX + padding, -minY + padding)

      // Render each segment
      for (const segment of this._segments) {
        if (segment.points.length === 0) continue

        const svgPathData = svgPath(segment)
        if (!svgPathData) continue

        const path = new Path2D(svgPathData)

        ctx.lineWidth = segment.options.strokeWidth
        ctx.strokeStyle = segment.options.stroke.hex()

        if (segment.options.fill) {
          ctx.save()
          ctx.fillStyle = segment.options.fill.hex()
          ctx.globalAlpha = segment.options.fillOpacity
          ctx.fill(path)
          ctx.restore()
        }

        if (segment.options.strokeWidth > 0) {
          ctx.stroke(path)
        }
      }

      ctx.restore()

      this._glTexture = createTextureFromCanvas(gl, canvas)
    }

    if (!this._glTexture) return

    // Build local matrix: base × rotation (if any)
    let localMatrix = matrix
    if (this.options.rotation !== 0) {
      const cx = (minX + maxX) / 2
      const cy = (minY + maxY) / 2
      const rotMat = createRotationMatrix(this.options.rotation, cx, cy)
      localMatrix = multiplyMat3(matrix, rotMat)
    }

    resources.textureShader.use(gl)

    drawTexturedQuad(
      gl,
      resources.textureShader,
      this._glTexture,
      minX - padding,
      minY - padding,
      bboxW,
      bboxH,
      localMatrix,
    )
  }
}

// https://stackoverflow.com/questions/22556381/approximating-data-with-a-multi-segment-cubic-bezier-curve-and-a-distance-as-wel/22582447#22582447
// https://github.com/paperjs/paper.js/blob/92775f5279c05fb7f0a743e9e7fa02cd40ec1e70/src/path/Segment.js#L428
// https://www.particleincell.com/2012/bezier-splines/
// Closed loop: https://www.jacos.nl/jacos_html/spline/circular/index.html, https://www.jacos.nl/jacos_html/spline/theory/theory_1.html
// https://en.wikipedia.org/wiki/Centripetal_Catmull%E2%80%93Rom_spline
/** Calculate the control point coordinates for a given `index` */
function computeControlPoints(
  points: Vector<2>[],
  index: number,
  /** Tension, number in range [0,1] */
  tension: number = 0,
): [number[], number[]] {
  // all the knots
  const K = points
  const n = points.length - 1
  // stores all equations
  // [P_(1,i-1), P_(1,i), P_(1,i+1)]
  const A: Array<[number, number, number]> = Array.from({ length: n }, () => [
    0, 0, 0,
  ])
  // right hand side of all equations
  const b = new Array(n) as number[]

  // First segment equation
  // 2 * P_(1,0) + P_(1,1) = K_0 + 2 * K_1
  //
  // In array form:
  // [0, 2 * P_(1,0), P_(1,1), K_0 + 2 * K_1]
  // A[0][0] = 0
  A[0][1] = 2
  A[0][2] = 1
  b[0] = K[0][index] + 2 * K[1][index]

  // Interal segments
  for (let i = 1; i < n - 1; i++) {
    A[i][0] = 1
    A[i][1] = 4
    A[i][2] = 1
    b[i] = 4 * K[i][index] + 2 * K[i + 1][index]
  }

  A[n - 1][0] = 2
  A[n - 1][1] = 7
  // A[n - 1][2] = 0
  b[n - 1] = 8 * K[n - 1][index] + K[n][index]

  const p1 = solveTriadiagonalMatrix(A, b)
  const p2 = new Array(n) as number[]
  for (let i = 0; i < n - 1; i++) {
    p2[i] = 2 * K[i + 1][index] - p1[i + 1]
  }

  p2[n - 1] = 0.5 * (K[n][index] + p1[n - 1])

  // linearily interpolate control points to the knots to reduce smoothness
  const p1x = new Array(n) as number[]
  const p2x = new Array(n) as number[]
  for (let i = 0; i < n; i++) {
    p1x[i] = (1 - tension) * p1[i] + tension * K[i][index]
    p2x[i] = (1 - tension) * p2[i] + tension * K[i + 1][index]
  }

  return [p1x, p2x]
}

/** Get direction of where x,y is out of bounds compared to the boxed bounds. Returns null if inside bounds */
function outsideBoundDirection(
  { x, y }: Vector<2>,
  [xmin, xmax, ymin, ymax]: FlatBounds<2>,
): Vector<2> | null {
  const direction = vec(0, 0)
  if (x < xmin) {
    direction.x = -1
  } else if (x > xmax) {
    direction.x = 1
  }
  if (y < ymin) {
    direction.y = -1
  } else if (y > ymax) {
    direction.y = 1
  }
  if (direction.x === 0 && direction.y === 0) return null
  return direction
}

function wrapAroundPoints(
  options: PathOptions,
  points: Vector<2>[],
  bounds: FlatBounds<2>,
  currentIndex: number = 0,
): Vector<2>[][] {
  const [xmin, xmax, ymin, ymax] = bounds
  let segments: Vector<2>[][] = []
  const width = xmax - xmin
  const height = ymax - ymin

  // const [ymin, ymax] = bounds[1]
  const queue: Vector<2>[] = points.map((p) => p.clone())
  for (let i = 0; i < queue.length - 1; i++) {
    currentIndex += 1
    // what direction is the first point outside of bounds
    const d1 = outsideBoundDirection(queue[i], bounds)
    // what direction is the second point outside of bounds
    const d2 = outsideBoundDirection(queue[i + 1], bounds)
    // if both inside of bounds skip
    if (d1 === null && d2 === null) continue
    // if both outside skip
    if (d1 !== null && d2 !== null) continue

    // always one point out of bounds
    const d = (d1 || d2)!
    // if left use xmin as limit otherwise xmax
    const xm = d.x < 0 ? xmin : xmax
    // if above use ymin as limit otherwise ymax
    const ym = d.y < 0 ? ymin : ymax

    const [x1, y1] = queue[i]
    const [x2, y2] = queue[i + 1]

    // swap points to keep x1 < x2
    let a: number
    if (x1 > x2) {
      a = (y1 - y2) / (x1 - x2)
    } else {
      a = (y2 - y1) / (x2 - x1)
    }

    // if diagonal
    if (d.x !== 0 && d.y !== 0) {
      // distance in x from outside point to xm boundry
      const dx1 = Math.abs(xm - x1)
      // distance in x from outside point to ym boundry
      const dx2 = Math.abs(ym - y1) / Math.abs(a)

      if (dx1 < dx2) {
        // xm boundry is closer
        d.y = 0
      } else if (dx1 > dx2) {
        // ym boundry is closer
        d.x = 0
      }
    }

    let ix: number
    // if y is within bounds or it is diagonal bounds with x being closer it should limit the intersection point to the boundry
    if (d.y === 0) {
      ix = xm
    } else {
      ix = x1 + (ym - y1) / a
    }
    let iy: number
    if (d.x === 0) {
      iy = ym
    } else {
      iy = y1 + a * (xm - x1)
    }

    const intersection = vec(ix, iy)

    let outsideSegment: Vector<2>[]
    if (d1 === null) {
      // starting points are inside
      outsideSegment = [
        intersection,
        ...queue.splice(
          i + 1,
          queue.length - i + 2,
          ...(!isSmooth(options) ? [intersection] : []),
        ),
      ]

      // add inside point and the two outside points
      if (isSmooth(options)) {
        if (typeof outsideSegment[currentIndex + 2] === 'undefined') {
          if (points[currentIndex - 1] !== queue[queue.length - 2]) {
            queue.splice(queue.length - 2, 0, points[currentIndex - 1])
          }
          queue.push(points[currentIndex + 1])
        } else {
          queue.push(points[currentIndex + 1])
          queue.push(points[currentIndex + 2])
        }
        i += 2
      }
      // should be in the end of queue now
      if (CREAGEN_ASSERTS) assert(queue.length - 1 === i)
    } else {
      // starting points are outside
      outsideSegment = queue.splice(0, i + 1, intersection)
      if (isSmooth(options)) {
        outsideSegment.push(intersection)
      }
      i = -1
    }

    // if intersection and next point are the same, remove the intersection
    // if (intersection.equals(queue[1])) queue.shift()

    const outsideSegments = wrapAroundPoints(options, outsideSegment, [
      xmin + d.x * width,
      xmax + d.x * width,
      ymin + d.y * width,
      ymax + d.y * width,
    ])

    // console.log(outsideSegments)
    for (const s of outsideSegments) {
      for (const p of s) {
        p.x += d.x * -1 * width
        p.y += d.y * -1 * height
      }
    }

    segments = segments.concat(outsideSegments)
    continue
  }

  if (queue.length > 0) {
    const d = outsideBoundDirection(queue[0], bounds)

    if (d !== null) {
      //  if whole queue is outside bounds, wrap around on first point
      const outsideSegments = wrapAroundPoints(options, queue, [
        xmin + d.x * width,
        xmax + d.x * width,
        ymin + d.y * width,
        ymax + d.y * width,
      ])
      for (const s of outsideSegments) {
        for (const p of s) {
          p.x += d.x * -1 * width
          p.y += d.y * -1 * height
        }
      }
      segments = segments.concat(outsideSegments)
    } else {
      segments.push(queue)
    }
  }
  return segments
}

function svgPath({ points, options }: PathSegment): string {
  if (points.length === 1) return ''

  let segments = [points]
  if (options.wrapAround) {
    segments = wrapAroundPoints(options, points, options.wrapAround).filter(
      (s) => s.length > 1,
    )
  }

  if (isSmooth(options)) {
    let path = ''
    for (const segment of segments) {
      if (segment.length < 2) {
        continue
      }

      path += `M${segment[0][0]} ${segment[0][1]}`

      // If only two points, draw a simple line
      if (segment.length === 2) {
        path += `L${segment[1][0]} ${segment[1][1]}`
        continue
      }

      const [p1x, p2x] = computeControlPoints(segment, 0, options.tension || 0)
      const [p1y, p2y] = computeControlPoints(segment, 1, options.tension || 0)
      for (let i = 0; i < p1x.length; i++) {
        path += `C${p1x[i]} ${p1y[i]}, ${p2x[i]} ${p2y[i]}, ${segment[i + 1][0]} ${segment[i + 1][1]}`
      }

      if (options.closed) {
        path += 'Z'
      }
    }
    return path
  }

  let path = ''
  for (const segment of segments) {
    if (segment.length < 2) continue

    // add to path
    path += segment
      .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x} ${p.y}`)
      .join(' ')

    if (options.closed) {
      path += 'Z'
    }
    continue
  }
  return path
}
