import type { Color } from '../Color'

// ─── Shader Sources ──────────────────────────────────────────────

const COLOR_VS = `#version 300 es
in vec2 a_position;
uniform mat3 u_matrix;
void main() {
  gl_Position = vec4((u_matrix * vec3(a_position, 1)).xy, 0, 1);
}`

const COLOR_FS = `#version 300 es
precision highp float;
uniform vec4 u_color;
out vec4 outColor;
void main() {
  outColor = u_color;
}`

const TEX_VS = `#version 300 es
in vec2 a_position;
in vec2 a_texcoord;
uniform mat3 u_matrix;
out vec2 v_texcoord;
void main() {
  gl_Position = vec4((u_matrix * vec3(a_position, 1)).xy, 0, 1);
  v_texcoord = a_texcoord;
}`

const TEX_FS = `#version 300 es
precision highp float;
in vec2 v_texcoord;
uniform sampler2D u_texture;
out vec4 outColor;
void main() {
  outColor = texture(u_texture, v_texcoord);
}`

// ─── Shader Compilation ─────────────────────────────────────────

function compileShader(
  gl: WebGL2RenderingContext,
  type: number,
  source: string,
): WebGLShader {
  const shader = gl.createShader(type)!
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader)
    gl.deleteShader(shader)
    throw new Error(`Shader compilation error: ${info}`)
  }
  return shader
}

function createProgram(
  gl: WebGL2RenderingContext,
  vertexSource: string,
  fragmentSource: string,
): WebGLProgram {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vertexSource)
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fragmentSource)
  const program = gl.createProgram()
  gl.attachShader(program, vs)
  gl.attachShader(program, fs)
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(program)
    gl.deleteProgram(program)
    throw new Error(`Program linking error: ${info}`)
  }
  return program
}

// ─── Color Shader ───────────────────────────────────────────────

export class ColorShader {
  readonly program: WebGLProgram
  readonly positionLoc: number
  readonly matrixLoc: WebGLUniformLocation
  readonly colorLoc: WebGLUniformLocation

  constructor(gl: WebGL2RenderingContext) {
    this.program = createProgram(gl, COLOR_VS, COLOR_FS)
    this.positionLoc = gl.getAttribLocation(this.program, 'a_position')
    this.matrixLoc = gl.getUniformLocation(this.program, 'u_matrix')!
    this.colorLoc = gl.getUniformLocation(this.program, 'u_color')!
  }

  use(gl: WebGL2RenderingContext) {
    gl.useProgram(this.program)
  }
}

// ─── Texture Shader ─────────────────────────────────────────────

export class TextureShader {
  readonly program: WebGLProgram
  readonly positionLoc: number
  readonly texcoordLoc: number
  readonly matrixLoc: WebGLUniformLocation
  readonly textureLoc: WebGLUniformLocation

  constructor(gl: WebGL2RenderingContext) {
    this.program = createProgram(gl, TEX_VS, TEX_FS)
    this.positionLoc = gl.getAttribLocation(this.program, 'a_position')
    this.texcoordLoc = gl.getAttribLocation(this.program, 'a_texcoord')
    this.matrixLoc = gl.getUniformLocation(this.program, 'u_matrix')!
    this.textureLoc = gl.getUniformLocation(this.program, 'u_texture')!
  }

  use(gl: WebGL2RenderingContext) {
    gl.useProgram(this.program)
  }
}

// ─── Resources ──────────────────────────────────────────────────

export class WebGLResources {
  readonly colorShader: ColorShader
  readonly textureShader: TextureShader
  readonly projectionMatrix: Float32Array

  constructor(gl: WebGL2RenderingContext, width: number, height: number) {
    this.colorShader = new ColorShader(gl)
    this.textureShader = new TextureShader(gl)
    this.projectionMatrix = createProjectionMatrix(width, height)
  }
}

// ─── Matrix Math ────────────────────────────────────────────────

/** Create a projection matrix mapping pixel space to WebGL clip space */
export function createProjectionMatrix(
  width: number,
  height: number,
): Float32Array {
  return new Float32Array([2 / width, 0, 0, 0, -2 / height, 0, -1, 1, 1])
}

/** Create a 3×3 transform matrix from DOMMatrix-style 2D components */
export function createTransformMatrix(
  a: number,
  b: number,
  c: number,
  d: number,
  e: number,
  f: number,
): Float32Array {
  return new Float32Array([a, c, e, b, d, f, 0, 0, 1])
}

/** Multiply two 3×3 matrices (column-major) */
export function multiplyMat3(a: Float32Array, b: Float32Array): Float32Array {
  const out = new Float32Array(9)
  for (let i = 0; i < 3; i++) {
    const ia = i * 3
    for (let j = 0; j < 3; j++) {
      out[ia + j] = a[ia] * b[j] + a[ia + 1] * b[3 + j] + a[ia + 2] * b[6 + j]
    }
  }
  return out
}

/** Create a rotation matrix about a pivot point (angle in radians) */
export function createRotationMatrix(
  angle: number,
  cx: number,
  cy: number,
): Float32Array {
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  return new Float32Array([
    cos,
    -sin,
    cx - cx * cos + cy * sin,
    sin,
    cos,
    cy - cx * sin - cy * cos,
    0,
    0,
    1,
  ])
}

// ─── Color ──────────────────────────────────────────────────────

export function colorToRGBA(color: Color): [number, number, number, number] {
  const hex = color.hex()
  return [
    parseInt(hex.slice(1, 3), 16) / 255,
    parseInt(hex.slice(3, 5), 16) / 255,
    parseInt(hex.slice(5, 7), 16) / 255,
    1,
  ]
}

// ─── Drawing Primitives ─────────────────────────────────────────

/** Draw a set of triangles using the color shader */
export function drawTriangles(
  gl: WebGL2RenderingContext,
  shader: ColorShader,
  vertices: Float32Array,
  color: [number, number, number, number],
  matrix: Float32Array,
) {
  const vao = gl.createVertexArray()
  gl.bindVertexArray(vao)

  const buffer = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.DYNAMIC_DRAW)

  gl.enableVertexAttribArray(shader.positionLoc)
  gl.vertexAttribPointer(shader.positionLoc, 2, gl.FLOAT, false, 0, 0)

  gl.uniformMatrix3fv(shader.matrixLoc, false, matrix)
  gl.uniform4f(shader.colorLoc, ...color)

  gl.drawArrays(gl.TRIANGLES, 0, vertices.length / 2)

  gl.bindVertexArray(null)
  gl.deleteBuffer(buffer)
  gl.deleteVertexArray(vao)
}

/** Draw a textured quad using the texture shader */
export function drawTexturedQuad(
  gl: WebGL2RenderingContext,
  shader: TextureShader,
  texture: WebGLTexture,
  x: number,
  y: number,
  w: number,
  h: number,
  matrix: Float32Array,
) {
  const vertices = new Float32Array([
    // position     texcoord
    x,
    y,
    0,
    0,
    x + w,
    y,
    1,
    0,
    x + w,
    y + h,
    1,
    1,
    x,
    y,
    0,
    0,
    x + w,
    y + h,
    1,
    1,
    x,
    y + h,
    0,
    1,
  ])

  const vao = gl.createVertexArray()
  gl.bindVertexArray(vao)

  const buffer = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.DYNAMIC_DRAW)

  const stride = 4 * 4 // 4 floats × 4 bytes each

  gl.enableVertexAttribArray(shader.positionLoc)
  gl.vertexAttribPointer(shader.positionLoc, 2, gl.FLOAT, false, stride, 0)

  gl.enableVertexAttribArray(shader.texcoordLoc)
  gl.vertexAttribPointer(shader.texcoordLoc, 2, gl.FLOAT, false, stride, 4 * 2)

  gl.uniformMatrix3fv(shader.matrixLoc, false, matrix)
  gl.uniform1i(shader.textureLoc, 0)

  gl.activeTexture(gl.TEXTURE0)
  gl.bindTexture(gl.TEXTURE_2D, texture)

  gl.drawArrays(gl.TRIANGLES, 0, 6)

  gl.bindVertexArray(null)
  gl.deleteBuffer(buffer)
  gl.deleteVertexArray(vao)
}

/** Create a WebGL texture from an HTML canvas element */
export function createTextureFromCanvas(
  gl: WebGL2RenderingContext,
  canvas: HTMLCanvasElement | OffscreenCanvas,
): WebGLTexture | null {
  const texture = gl.createTexture()
  if (!texture) return null

  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    canvas as TexImageSource,
  )
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)

  return texture
}

/** Create a WebGL texture from an HTMLImageElement */
export function createTextureFromImage(
  gl: WebGL2RenderingContext,
  img: HTMLImageElement,
): WebGLTexture | null {
  const texture = gl.createTexture()
  if (!texture) return null

  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)

  return texture
}

// ─── Geometry Generation ────────────────────────────────────────

/** Generate vertices for a filled quad (2 triangles, 6 vertices) */
export function rectFillVertices(
  x: number,
  y: number,
  w: number,
  h: number,
): Float32Array {
  return new Float32Array([
    x,
    y,
    x + w,
    y,
    x + w,
    y + h,
    x,
    y,
    x + w,
    y + h,
    x,
    y + h,
  ])
}

/** Generate vertices for a stroked rectangle (4 side quads, 24 vertices) */
export function rectStrokeVertices(
  x: number,
  y: number,
  w: number,
  h: number,
  sw: number,
): Float32Array {
  const hw = sw / 2
  return new Float32Array([
    // Top edge
    x - hw,
    y - hw,
    x + w + hw,
    y - hw,
    x + w + hw,
    y + hw,
    x - hw,
    y - hw,
    x + w + hw,
    y + hw,
    x - hw,
    y + hw,
    // Bottom edge
    x - hw,
    y + h - hw,
    x + w + hw,
    y + h - hw,
    x + w + hw,
    y + h + hw,
    x - hw,
    y + h - hw,
    x + w + hw,
    y + h + hw,
    x - hw,
    y + h + hw,
    // Left edge
    x - hw,
    y + hw,
    x + hw,
    y + hw,
    x + hw,
    y + h - hw,
    x - hw,
    y + hw,
    x + hw,
    y + h - hw,
    x - hw,
    y + h - hw,
    // Right edge
    x + w - hw,
    y + hw,
    x + w + hw,
    y + hw,
    x + w + hw,
    y + h - hw,
    x + w - hw,
    y + hw,
    x + w + hw,
    y + h - hw,
    x + w - hw,
    y + h - hw,
  ])
}

/** Generate vertices for a filled circle (triangle fan) */
export function circleFillVertices(
  cx: number,
  cy: number,
  r: number,
  segments: number = 64,
): Float32Array {
  const verts = new Float32Array((segments + 2) * 2)
  let i = 0
  verts[i++] = cx
  verts[i++] = cy // center
  for (let j = 0; j <= segments; j++) {
    const angle = (j / segments) * 2 * Math.PI
    verts[i++] = cx + r * Math.cos(angle)
    verts[i++] = cy + r * Math.sin(angle)
  }
  return verts
}

/** Generate vertices for a stroked circle (triangular ring) */
export function circleStrokeVertices(
  cx: number,
  cy: number,
  r: number,
  sw: number,
  segments: number = 64,
): Float32Array {
  const innerR = Math.max(0, r - sw)
  const verts = new Float32Array(segments * 6 * 2) // 2 tris per segment
  let i = 0
  for (let j = 0; j < segments; j++) {
    const a1 = (j / segments) * 2 * Math.PI
    const a2 = ((j + 1) / segments) * 2 * Math.PI

    const x1o = cx + r * Math.cos(a1)
    const y1o = cy + r * Math.sin(a1)
    const x2o = cx + r * Math.cos(a2)
    const y2o = cy + r * Math.sin(a2)
    const x1i = cx + innerR * Math.cos(a1)
    const y1i = cy + innerR * Math.sin(a1)
    const x2i = cx + innerR * Math.cos(a2)
    const y2i = cy + innerR * Math.sin(a2)

    // tri 1: outer1 -> outer2 -> inner1
    verts[i++] = x1o
    verts[i++] = y1o
    verts[i++] = x2o
    verts[i++] = y2o
    verts[i++] = x1i
    verts[i++] = y1i
    // tri 2: outer2 -> inner2 -> inner1
    verts[i++] = x2o
    verts[i++] = y2o
    verts[i++] = x2i
    verts[i++] = y2i
    verts[i++] = x1i
    verts[i++] = y1i
  }
  return verts
}

/** Generate vertices for a filled arc (partial triangle fan) */
export function arcFillVertices(
  cx: number,
  cy: number,
  r: number,
  startAngle: number,
  endAngle: number,
  segments: number = 64,
): Float32Array {
  const angleRange = endAngle - startAngle
  const count = Math.max(2, Math.ceil(segments * (angleRange / (2 * Math.PI))))
  const verts = new Float32Array((count + 2) * 2)
  let i = 0
  verts[i++] = cx
  verts[i++] = cy // center
  for (let j = 0; j <= count; j++) {
    const angle = startAngle + (j / count) * angleRange
    verts[i++] = cx + r * Math.cos(angle)
    verts[i++] = cy + r * Math.sin(angle)
  }
  return verts
}

/** Generate vertices for a stroked arc (partial triangular ring) */
export function arcStrokeVertices(
  cx: number,
  cy: number,
  r: number,
  sw: number,
  startAngle: number,
  endAngle: number,
  segments: number = 64,
): Float32Array {
  const angleRange = endAngle - startAngle
  const count = Math.max(2, Math.ceil(segments * (angleRange / (2 * Math.PI))))
  const innerR = Math.max(0, r - sw)
  const verts = new Float32Array(count * 6 * 2)
  let i = 0
  for (let j = 0; j < count; j++) {
    const a1 = startAngle + (j / count) * angleRange
    const a2 = startAngle + ((j + 1) / count) * angleRange

    const x1o = cx + r * Math.cos(a1)
    const y1o = cy + r * Math.sin(a1)
    const x2o = cx + r * Math.cos(a2)
    const y2o = cy + r * Math.sin(a2)
    const x1i = cx + innerR * Math.cos(a1)
    const y1i = cy + innerR * Math.sin(a1)
    const x2i = cx + innerR * Math.cos(a2)
    const y2i = cy + innerR * Math.sin(a2)

    verts[i++] = x1o
    verts[i++] = y1o
    verts[i++] = x2o
    verts[i++] = y2o
    verts[i++] = x1i
    verts[i++] = y1i
    verts[i++] = x2o
    verts[i++] = y2o
    verts[i++] = x2i
    verts[i++] = y2i
    verts[i++] = x1i
    verts[i++] = y1i
  }
  return verts
}

/** Generate vertices for a thick line segment (quad) */
export function lineSegmentVertices(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  width: number,
): Float32Array {
  const dx = x2 - x1
  const dy = y2 - y1
  const len = Math.sqrt(dx * dx + dy * dy)
  if (len === 0) return new Float32Array()
  const nx = (-dy / len) * (width / 2)
  const ny = (dx / len) * (width / 2)
  return new Float32Array([
    x1 - nx,
    y1 - ny,
    x1 + nx,
    y1 + ny,
    x2 + nx,
    y2 + ny,
    x1 - nx,
    y1 - ny,
    x2 + nx,
    y2 + ny,
    x2 - nx,
    y2 - ny,
  ])
}

/** Generate vertices for a stroked path (series of thick line quads) */
export function polylineVertices(
  points: ArrayLike<number>[],
  width: number,
): Float32Array {
  if (points.length < 2) return new Float32Array()

  // Pre-allocate with maximum possible size
  const segments: Float32Array[] = []
  let totalVertices = 0

  for (let i = 0; i < points.length - 1; i++) {
    const seg = lineSegmentVertices(
      points[i][0],
      points[i][1],
      points[i + 1][0],
      points[i + 1][1],
      width,
    )
    if (seg.length > 0) {
      segments.push(seg)
      totalVertices += seg.length
    }
  }

  const result = new Float32Array(totalVertices)
  let offset = 0
  for (const seg of segments) {
    result.set(seg, offset)
    offset += seg.length
  }
  return result
}
