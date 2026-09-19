import type { ImageData } from '../ImageData'
import { Renderable } from './Renderable'
import {
  type WebGLResources,
  createTextureFromImage,
  drawTexturedQuad,
} from './webgl'

export type ImageOptions = object

export class Image extends Renderable {
  constructor(
    private readonly img: ImageData,
    public x: number,
    public y: number,
    public width: number,
    public height: number,
    _options: ImageOptions,
  ) {
    super()
  }

  data() {
    this._dirty = true
    return this.img
  }

  _svg(): SVGCircleElement {
    this._dirty = false
    throw new Error('not implemented')
  }

  private _glTexture: WebGLTexture | null = null

  _canvas(ctx: CanvasRenderingContext2D): void {
    this._dirty = false
    // TODO: make load synchronically
    void this.img.html().then((img) => {
      if (!img.complete) {
        return
      }
      ctx.save()
      ctx.drawImage(img, this.x, this.y, this.width, this.height)
      ctx.restore()
    })
  }

  _webgl(
    gl: WebGL2RenderingContext,
    resources: WebGLResources,
    matrix: Float32Array,
  ) {
    this._dirty = false

    if (!this._glTexture) {
      void this.img.html().then((img) => {
        if (!img.complete) return
        this._glTexture = createTextureFromImage(gl, img)
      })
      return
    }

    resources.textureShader.use(gl)

    drawTexturedQuad(
      gl,
      resources.textureShader,
      this._glTexture,
      this.x,
      this.y,
      this.width,
      this.height,
      matrix,
    )
  }
}
