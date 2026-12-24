/**
 * Just enough WebGL2 for the stage: programs that compile without blocking
 * the main thread, HDR render targets, and a fullscreen triangle.
 */

export type Target = { fbo: WebGLFramebuffer; tex: WebGLTexture; w: number; h: number };

/** Vertex shader for every fullscreen pass; `vUv` runs 0..1 over the viewport. */
export const SCREEN_VERT = `#version 300 es
out vec2 vUv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

export class Program {
  private readonly handle: WebGLProgram;
  private readonly vs: WebGLShader;
  private readonly fs: WebGLShader;
  private locations = new Map<string, WebGLUniformLocation>();

  /**
   * Kicks off compile + link but asks no questions yet: querying status is
   * what forces the driver to finish, so that waits for `finish()`.
   */
  constructor(
    private readonly gl: WebGL2RenderingContext,
    readonly name: string,
    vert: string,
    frag: string,
  ) {
    this.vs = this.shader(gl.VERTEX_SHADER, vert);
    this.fs = this.shader(gl.FRAGMENT_SHADER, frag);
    this.handle = gl.createProgram();
    gl.attachShader(this.handle, this.vs);
    gl.attachShader(this.handle, this.fs);
    gl.linkProgram(this.handle);
  }

  private shader(type: number, src: string) {
    const sh = this.gl.createShader(type);
    if (!sh) throw new Error("createShader failed");
    this.gl.shaderSource(sh, src);
    this.gl.compileShader(sh);
    return sh;
  }

  /** True once the driver has finished in the background. */
  settled(ext: { COMPLETION_STATUS_KHR: number } | null): boolean {
    return !ext || !!this.gl.getProgramParameter(this.handle, ext.COMPLETION_STATUS_KHR);
  }

  finish() {
    const { gl } = this;
    if (!gl.getProgramParameter(this.handle, gl.LINK_STATUS)) {
      const log =
        gl.getShaderInfoLog(this.vs) ||
        gl.getShaderInfoLog(this.fs) ||
        gl.getProgramInfoLog(this.handle);
      throw new Error(`[stage] ${this.name}: ${log}`);
    }
    gl.deleteShader(this.vs);
    gl.deleteShader(this.fs);
    const count = gl.getProgramParameter(this.handle, gl.ACTIVE_UNIFORMS) as number;
    for (let i = 0; i < count; i++) {
      const info = gl.getActiveUniform(this.handle, i);
      const at = info && gl.getUniformLocation(this.handle, info.name);
      if (info && at) this.locations.set(info.name.replace(/\[0\]$/, ""), at);
    }
  }

  use() {
    this.gl.useProgram(this.handle);
    return this;
  }

  /** Float uniform, arity taken from the argument count. */
  f(name: string, x: number, y?: number, z?: number, w?: number) {
    const at = this.locations.get(name);
    if (!at) return this;
    if (w !== undefined) this.gl.uniform4f(at, x, y as number, z as number, w);
    else if (z !== undefined) this.gl.uniform3f(at, x, y as number, z);
    else if (y !== undefined) this.gl.uniform2f(at, x, y);
    else this.gl.uniform1f(at, x);
    return this;
  }

  i(name: string, x: number) {
    const at = this.locations.get(name);
    if (at) this.gl.uniform1i(at, x);
    return this;
  }

  /** Float array uniform of `size`-component vectors. */
  fv(name: string, size: 1 | 2 | 3 | 4, data: Float32Array) {
    const at = this.locations.get(name);
    if (!at) return this;
    if (size === 1) this.gl.uniform1fv(at, data);
    else if (size === 2) this.gl.uniform2fv(at, data);
    else if (size === 3) this.gl.uniform3fv(at, data);
    else this.gl.uniform4fv(at, data);
    return this;
  }

  m3(name: string, data: Float32Array) {
    const at = this.locations.get(name);
    if (at) this.gl.uniformMatrix3fv(at, false, data);
    return this;
  }

  /** Bind a texture to a unit and point the sampler at it. */
  tex(name: string, unit: number, texture: WebGLTexture, kind: number = this.gl.TEXTURE_2D) {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(kind, texture);
    return this.i(name, unit);
  }

  dispose() {
    this.gl.deleteProgram(this.handle);
  }
}

export class Context {
  readonly gl: WebGL2RenderingContext;
  /** Can we render into half-float (HDR) targets? */
  readonly hdr: boolean;
  readonly parallel: { COMPLETION_STATUS_KHR: number } | null;
  private empty: WebGLVertexArrayObject;

  static create(canvas: HTMLCanvasElement): Context | null {
    const gl = canvas.getContext("webgl2", {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: "high-performance",
    });
    return gl ? new Context(gl) : null;
  }

  private constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.hdr = !!(
      gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float")
    );
    this.parallel = gl.getExtension("KHR_parallel_shader_compile");
    this.empty = gl.createVertexArray();
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
  }

  program(name: string, frag: string, vert = SCREEN_VERT) {
    return new Program(this.gl, name, vert, frag);
  }

  /** Allocate storage for a colour texture in the best format we can render to. */
  private storage(tex: WebGLTexture, w: number, h: number) {
    const { gl } = this;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    if (this.hdr)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  }

  target(w: number, h: number): Target {
    const { gl } = this;
    const tex = gl.createTexture();
    const fbo = gl.createFramebuffer();
    this.storage(tex, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { fbo, tex, w, h };
  }

  resizeTarget(t: Target, w: number, h: number) {
    if (t.w === w && t.h === h) return;
    this.storage(t.tex, w, h);
    t.w = w;
    t.h = h;
  }

  /** Render into a target (or the canvas), optionally only its lower-left part. */
  into(t: Target | null, w: number, h: number) {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fbo : null);
    gl.viewport(0, 0, w, h);
  }

  /** 1x1 placeholder so samplers are always valid. */
  blank(): WebGLTexture {
    const { gl } = this;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    return tex;
  }

  /** Upload a canvas/image. Mipmapped unless it is sampled 1:1. */
  upload(tex: WebGLTexture, source: TexImageSource, mip: boolean) {
    const { gl } = this;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER,
      mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR,
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, mip ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    if (mip) gl.generateMipmap(gl.TEXTURE_2D);
  }

  /** Draw the fullscreen triangle (or any attribute-less geometry). */
  draw(vertices = 3, mode: number = this.gl.TRIANGLES) {
    this.gl.bindVertexArray(this.empty);
    this.gl.drawArrays(mode, 0, vertices);
  }

  blendOff() {
    this.gl.disable(this.gl.BLEND);
  }
  /** Premultiplied "over". */
  blendOver() {
    const { gl } = this;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }
  /** Light adds up; leave destination alpha (the ray mask) alone. */
  blendAdd() {
    const { gl } = this;
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE);
  }
}
