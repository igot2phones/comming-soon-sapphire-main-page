import { buildGemPlanes, GEM_BOUND, GEM_PLANE_COUNT } from "./geometry";
import { buildFragmentShader, VERT } from "./shader";

/** Everything the shader needs for one frame. */
export type GemFrame = {
  time: number;
  /** World position (camera at origin looking down -Z). */
  pos: [number, number, number];
  /** World radius of the girdle. */
  scale: number;
  /** Local→world rotation, column-major 3x3. */
  rot: Float32Array;
  /** Smoothed pointer, -1..1. */
  pointer: [number, number];
  flash: number;
  pulse: number;
  glow: number;
  alpha: number;
  /** Dispersion strength (index spread between red and blue). */
  fire: number;
  spark: number;
  energy: number;
  plateMix: number;
  plateZ: number;
  visionMix: number;
};

export const FOCAL = 1.6;

const UNIFORMS = [
  "uRes",
  "uTime",
  "uGemPos",
  "uGemScale",
  "uGemRot",
  "uFocal",
  "uPointer",
  "uFlash",
  "uPulse",
  "uGlow",
  "uAlpha",
  "uFire",
  "uSpark",
  "uEnergy",
  "uPlate",
  "uPlateMix",
  "uPlateZ",
  "uVisions",
  "uVisionMix",
  "uPlanes[0]",
] as const;

type UniformName = (typeof UNIFORMS)[number];

/**
 * Thin WebGL2 wrapper around the sapphire shader. Framework-agnostic: the
 * React component owns choreography and just hands a GemFrame per tick.
 * `create` returns null when WebGL2 or shader compilation is unavailable so
 * the caller can fall back to a static gem.
 */
export class SapphireRenderer {
  private gl: WebGL2RenderingContext;
  private program!: WebGLProgram;
  private vao!: WebGLVertexArrayObject;
  private u = {} as Record<UniformName, WebGLUniformLocation | null>;
  private plateTex!: WebGLTexture;
  private visionsTex!: WebGLTexture;
  private plateSource: TexImageSource | null = null;
  private visionsSource: TexImageSource | null = null;
  private planes = buildGemPlanes();
  private lost = false;
  private onLost = (e: Event) => {
    e.preventDefault();
    this.lost = true;
  };
  private onRestored = () => {
    this.lost = false;
    this.init();
    if (this.plateSource) this.setPlate(this.plateSource);
    if (this.visionsSource) this.setVisions(this.visionsSource);
  };

  static create(canvas: HTMLCanvasElement, opts: { bounces: number }): SapphireRenderer | null {
    const gl = canvas.getContext("webgl2", {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: "high-performance",
    });
    if (!gl) return null;
    try {
      return new SapphireRenderer(canvas, gl, opts.bounces);
    } catch (err) {
      console.warn("[sapphire] WebGL init failed, using static fallback.", err);
      return null;
    }
  }

  private constructor(
    private canvas: HTMLCanvasElement,
    gl: WebGL2RenderingContext,
    private bounces: number,
  ) {
    this.gl = gl;
    this.init();
    canvas.addEventListener("webglcontextlost", this.onLost);
    canvas.addEventListener("webglcontextrestored", this.onRestored);
  }

  private compile(type: number, src: string) {
    const { gl } = this;
    const sh = gl.createShader(type);
    if (!sh) throw new Error("createShader failed");
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(sh);
      gl.deleteShader(sh);
      throw new Error(`shader compile: ${log}`);
    }
    return sh;
  }

  private blankTexture() {
    const { gl } = this;
    const tex = gl.createTexture();
    if (!tex) throw new Error("createTexture failed");
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      1,
      1,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      new Uint8Array([0, 0, 0, 0]),
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }

  private init() {
    const { gl } = this;
    const vs = this.compile(gl.VERTEX_SHADER, VERT);
    const fs = this.compile(
      gl.FRAGMENT_SHADER,
      buildFragmentShader({ planes: GEM_PLANE_COUNT, bounces: this.bounces, bound: GEM_BOUND }),
    );
    const program = gl.createProgram();
    if (!program) throw new Error("createProgram failed");
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.bindAttribLocation(program, 0, "aPos");
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(`program link: ${gl.getProgramInfoLog(program)}`);
    }
    this.program = program;
    for (const name of UNIFORMS) this.u[name] = gl.getUniformLocation(program, name);

    // One oversized triangle covers the viewport.
    const vao = gl.createVertexArray();
    const buf = gl.createBuffer();
    if (!vao || !buf) throw new Error("buffer setup failed");
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.vao = vao;

    this.plateTex = this.blankTexture();
    this.visionsTex = this.blankTexture();

    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 0);
    gl.useProgram(program);
    gl.uniform4fv(this.u["uPlanes[0]"], this.planes);
    gl.uniform1f(this.u.uFocal, FOCAL);
    gl.uniform1i(this.u.uPlate, 0);
    gl.uniform1i(this.u.uVisions, 1);
  }

  private upload(tex: WebGLTexture, source: TexImageSource) {
    const { gl } = this;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  }

  /** Screen-aligned backdrop the gem refracts (the hero headline). */
  setPlate(source: TexImageSource) {
    this.plateSource = source;
    if (!this.lost) this.upload(this.plateTex, source);
  }

  /** 2x2 atlas of the spoiler images. */
  setVisions(source: TexImageSource) {
    this.visionsSource = source;
    if (!this.lost) this.upload(this.visionsTex, source);
  }

  /** Match the drawing buffer to the CSS size times `scale`. */
  resize(cssW: number, cssH: number, scale: number) {
    const w = Math.max(2, Math.round(cssW * scale));
    const h = Math.max(2, Math.round(cssH * scale));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }

  render(fr: GemFrame) {
    if (this.lost) return;
    const { gl, u } = this;
    const w = this.canvas.width;
    const h = this.canvas.height;
    gl.viewport(0, 0, w, h);
    gl.useProgram(this.program);
    gl.bindVertexArray(this.vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.plateTex);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.visionsTex);
    gl.uniform2f(u.uRes, w, h);
    gl.uniform1f(u.uTime, fr.time);
    gl.uniform3f(u.uGemPos, fr.pos[0], fr.pos[1], fr.pos[2]);
    gl.uniform1f(u.uGemScale, fr.scale);
    gl.uniformMatrix3fv(u.uGemRot, false, fr.rot);
    gl.uniform2f(u.uPointer, fr.pointer[0], fr.pointer[1]);
    gl.uniform1f(u.uFlash, fr.flash);
    gl.uniform1f(u.uPulse, fr.pulse);
    gl.uniform1f(u.uGlow, fr.glow);
    gl.uniform1f(u.uAlpha, fr.alpha);
    gl.uniform1f(u.uFire, fr.fire);
    gl.uniform1f(u.uSpark, fr.spark);
    gl.uniform1f(u.uEnergy, fr.energy);
    gl.uniform1f(u.uPlateMix, fr.plateMix);
    gl.uniform1f(u.uPlateZ, fr.plateZ);
    gl.uniform1f(u.uVisionMix, fr.visionMix);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  dispose() {
    this.canvas.removeEventListener("webglcontextlost", this.onLost);
    this.canvas.removeEventListener("webglcontextrestored", this.onRestored);
    const { gl } = this;
    gl.deleteProgram(this.program);
    gl.deleteTexture(this.plateTex);
    gl.deleteTexture(this.visionsTex);
    gl.deleteVertexArray(this.vao);
  }
}

/** Local→world rotation: spin about the gem's own axis, then lean it. */
export function gemRotation(out: Float32Array, yaw: number, pitch: number, roll: number) {
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cx = Math.cos(pitch);
  const sx = Math.sin(pitch);
  const cz = Math.cos(roll);
  const sz = Math.sin(roll);
  // R = Rx(pitch) * Rz(roll) * Ry(yaw), written out column-major.
  const m00 = cz * cy;
  const m01 = -sz;
  const m02 = cz * sy;
  const m10 = sz * cy;
  const m11 = cz;
  const m12 = sz * sy;
  const m20 = -sy;
  const m21 = 0;
  const m22 = cy;
  out[0] = m00;
  out[1] = cx * m10 - sx * m20;
  out[2] = sx * m10 + cx * m20;
  out[3] = m01;
  out[4] = cx * m11 - sx * m21;
  out[5] = sx * m11 + cx * m21;
  out[6] = m02;
  out[7] = cx * m12 - sx * m22;
  out[8] = sx * m12 + cx * m22;
  return out;
}
