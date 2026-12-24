import { type LiveCut } from "./cuts";
import { Context, type Program, type Target } from "./gl";
import { budget, CANVAS_STEPS, fit } from "./quality";
import { ENV_FRAG } from "./shaders/env";
import { GEM_FRAG } from "./shaders/gem";
import { DOWN_FRAG, FINAL_FRAG, GATHER_FRAG, RAYS_FRAG, UP_FRAG } from "./shaders/post";
import {
  BACKDROP_FRAG,
  CONE_FRAG,
  CONE_VERT,
  DUST_FRAG,
  DUST_VERT,
  FLARE_FRAG,
  FLARE_VERT,
  FORMS,
  type FormName,
  NEBULA_FRAG,
  ORBIT_FRAG,
  ORBIT_VERT,
  PLATE_GLOW_FRAG,
  SHARD_FRAG,
  SHARD_VERT,
  STARS_FRAG,
  STARS_VERT,
} from "./shaders/scene";

/** Vertical focal length: a long-ish lens, like product photography. */
export const FOCAL = 1.6;

export type Vec3 = [number, number, number];
/** What to allocate for a class of device, and the best quality to aim for. */
export type Tier = "high" | "mid" | "low";
const TIERS: Record<Tier, { cap: number; dust: number; stars: number; env: number }> = {
  high: { cap: 1, dust: 26000, stars: 2000, env: 512 },
  mid: { cap: 0.75, dust: 15000, stars: 1200, env: 384 },
  low: { cap: 0.5, dust: 8000, stars: 700, env: 256 },
};
/** Slower than this even at its simplest and a still page is the better page. */
const HOPELESS_MS = 55;

export type Shard = {
  center: Vec3;
  right: Vec3;
  up: Vec3;
  form: number;
  focus: number;
  cone: number;
};
export type Glass = {
  x: number;
  y: number;
  hw: number;
  hh: number;
  radius: number;
  presence: number;
  focus: number;
  hue: number;
};

export type DustLayer = {
  a: FormName;
  b: FormName;
  mix: number;
  /** First grain and number of grains, as fractions of the pool. */
  from: number;
  share: number;
  gain: number;
};

/** Everything the stage needs to know to draw one frame. */
export type View = {
  vw: number;
  vh: number;
  time: number;
  /** Reduced motion: draw a still life. */
  calm: boolean;
  /** Pointer in screen units (origin mid-screen, height 1) and its strength. */
  pointer: Vec3;
  gem: {
    x: number;
    y: number;
    z: number;
    scale: number;
    rot: Float32Array;
    envRot: Float32Array;
    alpha: number;
    energy: number;
    fire: number;
    key: Vec3;
    keyGain: number;
    portal: number;
    /** How strongly the stone lights its surroundings. */
    light: number;
  };
  nebula: { a: Vec3; b: Vec3; density: number; x: number; y: number };
  stars: {
    fly: number;
    climb: number;
    swayX: number;
    swayY: number;
    warp: number;
    fall: number;
    gain: number;
  };
  /** Formations in play; each uses its own share of the grains. */
  dust: DustLayer[];
  /** Screen height of the sea of dust, and how far the stone has turned. */
  floor: number;
  spin: number;
  /** Seconds since each of the last four pulses. */
  pulses: Float32Array;
  plate: { etch: number; erode: number; opacity: number; sheen: number };
  shards: Shard[];
  orbit: { open: number; spin: number };
  /** One lens flare: position and reach in screen units. */
  flare: { x: number; y: number; reach: number; gain: number; turn: number };
  glass: Glass[];
  post: { bloom: number; rays: number; exposure: number; aberration: number; fade: number };
};

const CUBE_FACES: [Vec3, Vec3, Vec3][] = [
  [
    [1, 0, 0],
    [0, 0, -1],
    [0, -1, 0],
  ],
  [
    [-1, 0, 0],
    [0, 0, 1],
    [0, -1, 0],
  ],
  [
    [0, 1, 0],
    [1, 0, 0],
    [0, 0, 1],
  ],
  [
    [0, -1, 0],
    [1, 0, 0],
    [0, 0, -1],
  ],
  [
    [0, 0, 1],
    [1, 0, 0],
    [0, -1, 0],
  ],
  [
    [0, 0, -1],
    [-1, 0, 0],
    [0, -1, 0],
  ],
];
const BLOOM_LEVELS = 5;
const SHOT_W = 512;
const SHOT_H = 384;

export class Stage {
  /** 0..1: see ./quality. */
  quality: number;
  cap: number;
  /** Share of the stone's pixel budget the last frame used. */
  strain = 0;

  private ctx: Context;
  private canvasStep = 3;
  private programs: Record<string, Program>;
  private finished = false;

  private scene: Target;
  private nebula: Target;
  private bloom: Target[] = [];
  private rays: [Target, Target];
  private env: WebGLTexture;
  private envFbo: WebGLFramebuffer;
  private hasShots = false;
  /** Next wall of the studio to re-render; 6 when all are up to date. */
  private toBake = 6;
  private readonly envSize: number;
  private shots: WebGLTexture;
  private plate: WebGLTexture;
  private plateRect: [number, number, number, number] = [0, 0, 0, 0];
  private type: [WebGLTexture, WebGLTexture];
  private typeAspect: [number, number] = [1, 1];

  private dustVao: WebGLVertexArrayObject;
  private textBuffer: WebGLBuffer;
  private starVao: WebGLVertexArrayObject;
  private buffers: WebGLBuffer[] = [];
  private tilt = new Float32Array(9);

  /** null when the browser can't do WebGL2 with HDR targets. */
  static create(canvas: HTMLCanvasElement, tier: Tier): Stage | null {
    const ctx = Context.create(canvas);
    if (!ctx || !ctx.hdr) return null;
    return new Stage(canvas, ctx, tier);
  }

  private constructor(
    private canvas: HTMLCanvasElement,
    ctx: Context,
    tier: Tier,
  ) {
    this.ctx = ctx;
    const has = TIERS[tier];
    this.quality = this.cap = has.cap;
    this.programs = {
      env: ctx.program("env", ENV_FRAG),
      gem: ctx.program("gem", GEM_FRAG),
      nebula: ctx.program("nebula", NEBULA_FRAG),
      backdrop: ctx.program("backdrop", BACKDROP_FRAG),
      stars: ctx.program("stars", STARS_FRAG, STARS_VERT),
      dust: ctx.program("dust", DUST_FRAG, DUST_VERT),
      shard: ctx.program("shard", SHARD_FRAG, SHARD_VERT),
      cone: ctx.program("cone", CONE_FRAG, CONE_VERT),
      orbit: ctx.program("orbit", ORBIT_FRAG, ORBIT_VERT),
      glow: ctx.program("glow", PLATE_GLOW_FRAG),
      flare: ctx.program("flare", FLARE_FRAG, FLARE_VERT),
      gather: ctx.program("gather", GATHER_FRAG),
      down: ctx.program("down", DOWN_FRAG),
      up: ctx.program("up", UP_FRAG),
      rays: ctx.program("rays", RAYS_FRAG),
      final: ctx.program("final", FINAL_FRAG),
    };

    this.scene = ctx.target(4, 4);
    this.nebula = ctx.target(4, 4);
    this.rays = [ctx.target(4, 4), ctx.target(4, 4)];
    for (let i = 0; i < BLOOM_LEVELS; i++) this.bloom.push(ctx.target(4, 4));

    this.envSize = has.env;
    this.env = this.cubemap(has.env);
    this.envFbo = ctx.gl.createFramebuffer();
    this.shots = this.shotArray();
    this.plate = ctx.blank();
    this.type = [ctx.blank(), ctx.blank()];

    this.dustCount = has.dust;
    this.starCount = has.stars;
    const { gl } = ctx;
    const seeds = (n: number) => Float32Array.from({ length: n * 4 }, () => Math.random());
    this.dustVao = gl.createVertexArray();
    gl.bindVertexArray(this.dustVao);
    this.attribute(0, 4, seeds(has.dust), gl.STATIC_DRAW);
    this.textBuffer = this.attribute(1, 3, new Float32Array(has.dust * 3), gl.DYNAMIC_DRAW);
    this.starVao = gl.createVertexArray();
    gl.bindVertexArray(this.starVao);
    this.attribute(0, 4, seeds(has.stars), gl.STATIC_DRAW);
    gl.vertexAttribDivisor(0, 1);
    gl.bindVertexArray(null);
  }

  readonly dustCount: number;
  private readonly starCount: number;

  private attribute(slot: number, size: number, data: Float32Array, usage: number) {
    const { gl } = this.ctx;
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, usage);
    gl.enableVertexAttribArray(slot);
    gl.vertexAttribPointer(slot, size, gl.FLOAT, false, 0, 0);
    this.buffers.push(buffer);
    return buffer;
  }

  private cubemap(size: number) {
    const { gl } = this.ctx;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, tex);
    gl.texStorage2D(gl.TEXTURE_CUBE_MAP, Math.floor(Math.log2(size)) + 1, gl.RGBA16F, size, size);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return tex;
  }

  private shotArray() {
    const { gl } = this.ctx;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
    const levels = Math.floor(Math.log2(SHOT_W)) + 1;
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, levels, gl.RGBA8, SHOT_W, SHOT_H, 4);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }

  /**
   * True when every shader has compiled. Cheap to poll once per frame; the
   * driver works in the background meanwhile. Throws if one is broken.
   */
  ready(): boolean {
    if (this.finished) return true;
    const all = Object.values(this.programs);
    if (!all.every((p) => p.settled(this.ctx.parallel))) return false;
    all.forEach((p) => p.finish());
    this.finished = true;
    for (let i = 0; i < 6; i++) this.bakeFace(i);
    return true;
  }

  /** Render one wall of the studio the stone sits in. */
  private bakeFace(i: number) {
    const { ctx } = this;
    const { gl } = ctx;
    const [f, r, u] = CUBE_FACES[i];
    ctx.blendOff();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.envFbo);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.TEXTURE_CUBE_MAP_POSITIVE_X + i,
      this.env,
      0,
    );
    gl.viewport(0, 0, this.envSize, this.envSize);
    this.programs.env
      .use()
      .tex("uShots", 0, this.shots, gl.TEXTURE_2D_ARRAY)
      .f("uShotGain", this.hasShots ? 1 : 0)
      .f("uF", ...f)
      .f("uR", ...r)
      .f("uU", ...u);
    ctx.draw();
    if (i < 5) return;
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, this.env);
    gl.generateMipmap(gl.TEXTURE_CUBE_MAP);
  }

  /**
   * Time this GPU before anyone is watching, and settle on a quality it can
   * hold. The heaviest shot is known in advance (inside the stone, light
   * bouncing behind every pixel), so draw small patches of exactly that and
   * wait for them. Returns false if even the simplest version would crawl.
   */
  calibrate(cut: LiveCut, vw: number, vh: number): boolean {
    const { ctx } = this;
    const { gl } = ctx;
    const w = 256;
    const h = 160;
    const BOUNCES = 6;
    const patch = ctx.target(w, h);
    const gem: View["gem"] = {
      x: 0,
      y: 0,
      z: -0.1,
      scale: 0.8,
      rot: rotation(new Float32Array(9), 0.4, Math.PI / 2, 0),
      envRot: rotation(new Float32Array(9), 0, 0, 0),
      alpha: 1,
      energy: 1,
      fire: 0.005,
      key: [0, 0.6, 0.8],
      keyGain: 1,
      portal: 0,
      light: 0,
    };
    const pixel = new Float32Array(4);
    const time = (draws: number) => {
      const t0 = performance.now();
      ctx.blendOff();
      ctx.into(patch, w, h);
      for (let i = 0; i < draws; i++) this.traceGem(gem, cut, w / h, h, i, 0, BOUNCES);
      // Reading a pixel back is the only reliable way to wait for the GPU.
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, pixel);
      return performance.now() - t0;
    };

    const start = performance.now();
    time(1);
    // Can't read it back? Then trust the device class and adjust on the go.
    const blind = gl.getError() !== gl.NO_ERROR;
    let draws = 1;
    let ms = time(1);
    while (!blind && ms < 4 && draws < 64) ms = time((draws *= 4));
    // Idle GPUs need a moment to wake up: go on until it stops getting faster.
    for (let same = blind ? 3 : 0; same < 3 && performance.now() - start < 200; ) {
      const again = time(draws);
      same = again > ms * 0.92 ? same + 1 : 0;
      ms = Math.min(ms, again);
    }
    gl.deleteFramebuffer(patch.fbo);
    gl.deleteTexture(patch.tex);
    if (blind) return true;

    const cost = ms / draws / BOUNCES / ((w * h) / 1e6);
    const best = fit(cost, (vw * vh) / 1e6, this.cap);
    this.quality = best.quality;
    this.cap = Math.min(this.cap, best.quality + 0.4);
    return best.ms < HOPELESS_MS;
  }

  /** The four dashboard previews: floating shards, and part of the studio. */
  setShots(images: CanvasImageSource[]) {
    const { gl } = this.ctx;
    const c = document.createElement("canvas");
    c.width = SHOT_W;
    c.height = SHOT_H;
    const g = c.getContext("2d");
    if (!g) return;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.shots);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    images.forEach((img, i) => {
      const w = (img as HTMLImageElement).width;
      const h = (img as HTMLImageElement).height;
      const s = Math.max(SHOT_W / w, SHOT_H / h);
      g.imageSmoothingQuality = "high";
      g.drawImage(img, (SHOT_W - w * s) / 2, (SHOT_H - h * s) / 2, w * s, h * s);
      gl.texSubImage3D(
        gl.TEXTURE_2D_ARRAY,
        0,
        0,
        0,
        i,
        SHOT_W,
        SHOT_H,
        1,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        c,
      );
    });
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    this.hasShots = true;
    // Already running? Then re-light the studio one wall per frame.
    if (this.finished) this.toBake = 0;
  }

  /**
   * The rasterized headline. `rect` is where it sits, in screen units;
   * `points` are positions inside the letters for the dust to start from.
   */
  setPlate(
    source: HTMLCanvasElement,
    rect: [number, number, number, number],
    points: Float32Array,
  ) {
    this.ctx.upload(this.plate, source, false);
    this.plateRect = rect;
    const { gl } = this.ctx;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.textBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, points);
  }

  setType(i: 0 | 1, source: HTMLCanvasElement) {
    this.ctx.upload(this.type[i], source, true);
    this.typeAspect[i] = source.width / source.height;
  }

  /** Resolutions for this frame, relative to CSS pixels. */
  private pick(v: View) {
    const q = this.quality;
    const b = budget(q);
    const area = (v.vw * v.vh) / 1e6;
    // Buffers are sized once, for the best this device may ever show.
    const most = budget(this.cap);
    const top = Math.min(most.scale, Math.sqrt(most.scene / area));
    let scale = Math.min(top, b.scale, Math.sqrt(b.scene / area));

    const persp = v.gem.z < -0.2 ? FOCAL / -v.gem.z : 1e3;
    const r = v.gem.scale * persp * v.vh;
    const covered = v.gem.alpha > 0.01 ? Math.min((Math.PI * r * r) / 1e6, area) : 0;
    this.strain = (covered * scale * scale) / b.gem;
    if (this.strain > 1) scale = Math.sqrt(b.gem / covered);
    scale = Math.max(scale, Math.min(0.5, Math.sqrt(0.25 / area)));

    // Resizing the canvas is a hiccup, so only do it when really off.
    const want = q * 4;
    if (want < this.canvasStep - 0.3 || want > this.canvasStep + 1.3)
      this.canvasStep = Math.max(0, Math.min(3, Math.floor(want)));
    const dpr = Math.min(
      window.devicePixelRatio || 1,
      2,
      Math.sqrt(CANVAS_STEPS[this.canvasStep] / area),
    );
    return { top, scale, dpr, bounces: b.bounces };
  }

  render(v: View, cut: LiveCut, force?: number) {
    if (!this.ready()) return;
    const { ctx, programs } = this;
    const { gl } = ctx;
    if (gl.isContextLost()) return;

    // ---- sizes ----
    const size = this.pick(v);
    const dpr = force ?? size.dpr;
    const top = force ?? size.top;
    const scale = force ?? size.scale;
    const W = Math.max(2, Math.round(v.vw * dpr));
    const H = Math.max(2, Math.round(v.vh * dpr));
    if (this.canvas.width !== W || this.canvas.height !== H) {
      this.canvas.width = W;
      this.canvas.height = H;
    }
    ctx.resizeTarget(
      this.scene,
      Math.max(2, Math.ceil(v.vw * top)),
      Math.max(2, Math.ceil(v.vh * top)),
    );
    const sw = Math.min(this.scene.w, Math.max(2, Math.round(v.vw * scale)));
    const sh = Math.min(this.scene.h, Math.max(2, Math.round(v.vh * scale)));
    const usedX = sw / this.scene.w;
    const usedY = sh / this.scene.h;
    const lw = Math.max(8, Math.round(v.vw / 4));
    const lh = Math.max(8, Math.round(v.vh / 4));
    this.bloom.forEach((t, i) => ctx.resizeTarget(t, Math.max(2, lw >> i), Math.max(2, lh >> i)));
    this.rays.forEach((t) => ctx.resizeTarget(t, lw, lh));
    ctx.resizeTarget(
      this.nebula,
      Math.max(8, Math.round(v.vw / 7)),
      Math.max(8, Math.round(v.vh / 7)),
    );

    const aspect = v.vw / v.vh;
    const { gem } = v;
    const persp = gem.z < -0.05 ? FOCAL / -gem.z : 0;
    const gx = gem.x * persp;
    const gy = gem.y * persp;
    const gr = gem.scale * persp;
    const light = gem.light * gem.alpha;
    if (this.toBake < 6) this.bakeFace(this.toBake++);

    // ---- gas ----
    ctx.blendOff();
    ctx.into(this.nebula, this.nebula.w, this.nebula.h);
    programs.nebula
      .use()
      .f("uAspect", aspect)
      .f("uTime", v.time)
      .f("uShift", v.nebula.x, v.nebula.y)
      .f("uTintA", ...v.nebula.a)
      .f("uTintB", ...v.nebula.b)
      .f("uDensity", v.nebula.density)
      .f("uGlow", gx, gy, Math.max(0.1, Math.min(gr, 1.2)), persp ? light : 0)
      .f("uFlare", v.flare.x, v.flare.y, v.flare.gain);
    ctx.draw();

    // ---- scene ----
    ctx.into(this.scene, sw, sh);
    programs.backdrop.use().tex("uNebula", 0, this.nebula.tex);
    ctx.draw();

    if (v.stars.gain > 0.003) {
      ctx.blendAdd();
      programs.stars
        .use()
        .f("uAspect", aspect)
        .f("uPixel", 1 / sh)
        .f("uTime", v.time)
        .f("uFly", v.stars.fly)
        .f("uClimb", v.stars.climb)
        .f("uSway", v.stars.swayX, v.stars.swayY)
        .f("uShutter", v.stars.warp, v.stars.fall)
        .f("uGain", v.stars.gain)
        .f("uCalm", v.calm ? 1 : 0);
      gl.bindVertexArray(this.starVao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.starCount);
    }

    this.drawOrbit(v, aspect, -1);
    this.drawShards(v, aspect);

    if (v.plate.opacity > 0.003) {
      ctx.blendAdd();
      const p = programs.glow.use().f("uAspect", aspect);
      this.plateUniforms(p, v, gx, gy, gr, light, 0);
      ctx.draw();
    }
    this.drawDust(v, aspect, gx, gy, gr, light, sh, -1);

    if (gem.alpha > 0.003 && gem.scale > 1e-4) {
      ctx.blendOver();
      // Only visit pixels the stone can possibly touch.
      const bound = gem.scale * cut.bound;
      const nearest = -gem.z - bound;
      if (nearest > 0.25) {
        const reach = (bound * FOCAL) / Math.sqrt(Math.max(1e-4, gem.z * gem.z - bound * bound));
        const margin = 1.12;
        const x0 = Math.floor((gx - reach * margin + aspect / 2) * sh) - 2;
        const y0 = Math.floor((gy - reach * margin + 0.5) * sh) - 2;
        const size = Math.ceil(reach * margin * 2 * sh) + 4;
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(x0, y0, size, size);
      }
      const words = v.plate.opacity * v.plate.etch * Math.max(0, 1 - v.plate.erode * 2.2);
      this.traceGem(gem, cut, aspect, sh, v.time, words, size.bounces);
      gl.disable(gl.SCISSOR_TEST);
    }

    this.drawOrbit(v, aspect, 1);
    this.drawDust(v, aspect, gx, gy, gr, light, sh, 1);

    if (v.flare.gain > 0.003) {
      ctx.blendAdd();
      programs.flare
        .use()
        .f("uAspect", aspect)
        .f("uAt", v.flare.x, v.flare.y, v.flare.reach)
        .f("uGain", v.flare.gain)
        .f("uTurn", v.flare.turn);
      ctx.draw(4, gl.TRIANGLE_STRIP);
    }

    // ---- light ----
    ctx.blendOff();
    const [l0] = this.bloom;
    ctx.into(l0, l0.w, l0.h);
    programs.gather
      .use()
      .tex("uScene", 0, this.scene.tex)
      .f("uUsed", usedX, usedY)
      .f("uStep", 1 / l0.w, 1 / l0.h);
    ctx.draw();

    const [ra, rb] = this.rays;
    if (v.post.rays > 0.003 && persp) {
      const cx = gx / aspect + 0.5;
      const cy = gy + 0.5;
      const rays = programs.rays.use().f("uCenter", cx, cy);
      const RATIO = 0.79;
      ctx.into(ra, ra.w, ra.h);
      rays
        .tex("uTex", 0, l0.tex)
        .f("uRatio", Math.pow(RATIO, 1 / 12))
        .f("uDecay", 1)
        .i("uFirst", 1);
      ctx.draw();
      ctx.into(rb, rb.w, rb.h);
      rays.tex("uTex", 0, ra.tex).f("uRatio", RATIO).f("uDecay", 1.03).i("uFirst", 0);
      ctx.draw();
    } else {
      ctx.into(rb, rb.w, rb.h);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }

    const down = programs.down.use();
    for (let i = 1; i < BLOOM_LEVELS; i++) {
      const src = this.bloom[i - 1];
      const dst = this.bloom[i];
      ctx.into(dst, dst.w, dst.h);
      down.tex("uTex", 0, src.tex).f("uHalf", 0.5 / dst.w, 0.5 / dst.h);
      ctx.draw();
    }
    ctx.blendAdd();
    const up = programs.up.use();
    for (let i = BLOOM_LEVELS - 1; i > 0; i--) {
      const src = this.bloom[i];
      const dst = this.bloom[i - 1];
      ctx.into(dst, dst.w, dst.h);
      up.tex("uTex", 0, src.tex)
        .f("uHalf", 0.5 / src.w, 0.5 / src.h)
        .f("uGain", 0.92);
      ctx.draw();
    }

    // ---- to the screen ----
    ctx.blendOff();
    ctx.into(null, W, H);
    const f = programs.final
      .use()
      .tex("uScene", 0, this.scene.tex)
      .tex("uBloom", 1, l0.tex)
      .tex("uRays", 2, rb.tex)
      .tex("uFrost", 4, this.bloom[1].tex)
      .f("uUsed", usedX, usedY)
      .f("uTexel", 1 / sw, 1 / sh)
      .f("uAspect", aspect)
      .f("uPixel", 1 / H)
      .f("uTime", v.time % 600)
      .f("uBloomGain", v.post.bloom)
      .f("uRayGain", v.post.rays)
      .f("uExposure", v.post.exposure)
      .f("uAberration", v.post.aberration)
      .f("uFade", v.post.fade)
      .i("uSmooth", 1)
      .f("uPointer", ...v.pointer);
    this.plateUniforms(f, v, gx, gy, gr, light, 3);
    this.glassUniforms(f, v.glass);
    ctx.draw();
  }

  private traceGem(
    gem: View["gem"],
    cut: LiveCut,
    aspect: number,
    rows: number,
    time: number,
    words: number,
    bounces: number,
  ) {
    const { ctx } = this;
    this.programs.gem
      .use()
      .fv("uPairs", 4, cut.pairs)
      .fv("uHeat", 1, cut.heat)
      .i("uCount", cut.count)
      .f("uCaps", cut.top, cut.bottom)
      .f("uBound", cut.bound)
      .f("uPos", gem.x, gem.y, gem.z)
      .f("uScale", gem.scale)
      .m3("uRot", gem.rot)
      .m3("uEnvRot", gem.envRot)
      .f("uFocal", FOCAL)
      .f("uAspect", aspect)
      .f("uPixel", 1 / rows)
      .i("uBounces", bounces)
      .f("uAlpha", gem.alpha)
      .f("uEnergy", gem.energy)
      .f("uFire", gem.fire)
      .f("uKey", ...gem.key)
      .f("uKeyGain", gem.keyGain)
      .f("uPortal", gem.portal)
      .f("uTime", time)
      .f("uPlateRect", ...this.plateRect)
      .f("uPlateMix", words)
      .tex("uEnv", 0, this.env, ctx.gl.TEXTURE_CUBE_MAP)
      .tex("uPlate", 1, this.plate);
    ctx.draw();
  }

  private plateUniforms(
    p: Program,
    v: View,
    gx: number,
    gy: number,
    gr: number,
    light: number,
    unit: number,
  ) {
    p.tex("uPlate", unit, this.plate)
      .f("uPlateRect", ...this.plateRect)
      .f("uPlateState", v.plate.etch, v.plate.erode, v.plate.opacity, v.plate.sheen)
      .f("uGemDisc", gx, gy, gr, light);
  }

  private cardA = new Float32Array(8);
  private cardB = new Float32Array(8);
  private glassUniforms(p: Program, glass: Glass[]) {
    for (let i = 0; i < 2; i++) {
      const g = glass[i];
      this.cardA.set(g ? [g.x, g.y, g.hw, g.hh] : [9, 9, 0, 0], i * 4);
      this.cardB.set(g ? [g.radius, g.presence, g.focus, g.hue] : [0, 0, 0, 0], i * 4);
    }
    p.fv("uCards", 4, this.cardA).fv("uCardLook", 4, this.cardB);
  }

  private drawDust(
    v: View,
    aspect: number,
    gx: number,
    gy: number,
    gr: number,
    light: number,
    sh: number,
    side: number,
  ) {
    const layers = v.dust.filter((d) => d.gain > 0.003);
    if (!layers.length) return;
    const { gl } = this.ctx;
    const total = this.dustCount;
    this.ctx.blendAdd();
    const p = this.programs.dust
      .use()
      .f("uTime", v.time)
      .f("uGem", v.gem.x, v.gem.y, v.gem.z, Math.max(v.gem.scale, 1e-3))
      .f("uGemDisc", gx, gy, gr, light)
      .f("uErode", v.plate.erode)
      .f("uFocal", FOCAL)
      .f("uAspect", aspect)
      .f("uSizePx", sh * 0.0026)
      .f("uSide", side)
      .f("uCount", total)
      .fv("uPulse", 4, v.pulses)
      .f("uFloor", v.floor)
      .f("uPointer", ...v.pointer)
      .f("uSpin", v.spin);
    gl.bindVertexArray(this.dustVao);
    for (const d of layers) {
      p.i("uA", FORMS[d.a]).i("uB", FORMS[d.b]).f("uMix", d.mix).f("uGain", d.gain);
      gl.drawArrays(gl.POINTS, Math.floor(d.from * total), Math.floor(d.share * total));
    }
  }

  private drawShards(v: View, aspect: number) {
    const { ctx, programs } = this;
    const { gl } = ctx;
    const { gem } = v;
    if (!v.shards.some((s) => s.form > 0.003)) return;
    ctx.blendAdd();
    const cone = programs.cone
      .use()
      .f("uFocal", FOCAL)
      .f("uAspect", aspect)
      .f("uTime", v.time)
      .f("uFrom", gem.x, gem.y, gem.z);
    for (const s of v.shards) {
      if (s.cone < 0.003) continue;
      cone
        .f("uCenter", ...s.center)
        .f("uRight", ...s.right)
        .f("uUp", ...s.up)
        .f("uGain", s.cone);
      ctx.draw(12);
    }
    // Colour goes over; alpha only *removes* from the light-shaft mask.
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
    const p = programs.shard
      .use()
      .tex("uShots", 0, this.shots, gl.TEXTURE_2D_ARRAY)
      .f("uFocal", FOCAL)
      .f("uAspect", aspect)
      .f("uTime", v.time)
      .f("uLight", gem.x, gem.y, gem.z);
    v.shards.forEach((s, i) => {
      if (s.form < 0.003) return;
      p.f("uCenter", ...s.center)
        .f("uRight", ...s.right)
        .f("uUp", ...s.up)
        .f("uLayer", i)
        .f("uSeed", i * 3.7 + 1)
        .f("uForm", s.form)
        .f("uFocus", s.focus);
      ctx.draw(4, gl.TRIANGLE_STRIP);
    });
  }

  private drawOrbit(v: View, aspect: number, side: number) {
    if (v.orbit.open < 0.003) return;
    const { ctx, programs, tilt } = this;
    const { gl } = ctx;
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
    const p = programs.orbit.use().f("uFocal", FOCAL).f("uAspect", aspect).f("uSide", side);
    // Upright screens see the rings from higher up, so they fill the height.
    const tall = Math.max(0, Math.min(1, (1.15 - aspect) / 0.6)) * 0.42;
    const bands = [
      {
        r: 2.05,
        h: 0.235,
        pitch: 0.3 + tall,
        roll: -0.16,
        spin: 1,
        tint: [0.8, 0.89, 1.1] as Vec3,
      },
      {
        r: 2.95,
        h: 0.135,
        pitch: 0.46 + tall,
        roll: 0.2,
        spin: -0.72,
        tint: [0.22, 0.44, 1.05] as Vec3,
      },
    ];
    bands.forEach((b, i) => {
      rotation(tilt, 0, b.pitch, b.roll);
      const grow = v.orbit.open * (1 + (1 - v.orbit.open) * (i ? 0.9 : 0.5));
      const radius = b.r * v.gem.scale * grow;
      // A whole number of repeats, then the height that keeps letters true.
      const round = Math.PI * 2 * b.r;
      const repeat = Math.max(1, Math.round(round / (b.h * 2 * this.typeAspect[i])));
      const band = round / (repeat * 2 * this.typeAspect[i]);
      // A touch taller than true: the band is always seen from above.
      const height = band * 1.13 * v.gem.scale * (0.6 + 0.4 * v.orbit.open);
      p.tex("uType", 0, this.type[i])
        .f("uCenter", v.gem.x, v.gem.y, v.gem.z)
        .f("uRadius", radius)
        .f("uHeight", height)
        .m3("uTilt", tilt)
        .f("uRepeat", repeat)
        .f("uSpin", -v.orbit.spin * b.spin)
        .f("uGain", v.orbit.open)
        .f("uTint", ...b.tint);
      ctx.draw(258, gl.TRIANGLE_STRIP);
    });
  }

  dispose() {
    const { gl } = this.ctx;
    Object.values(this.programs).forEach((p) => p.dispose());
    [this.scene, this.nebula, ...this.bloom, ...this.rays].forEach((t) => {
      gl.deleteFramebuffer(t.fbo);
      gl.deleteTexture(t.tex);
    });
    gl.deleteFramebuffer(this.envFbo);
    [this.env, this.shots, this.plate, ...this.type].forEach((t) => gl.deleteTexture(t));
    this.buffers.forEach((b) => gl.deleteBuffer(b));
    gl.deleteVertexArray(this.dustVao);
    gl.deleteVertexArray(this.starVao);
  }
}

/** Column-major rotation: spin about Y, then lean (roll) and tip (pitch). */
export function rotation(out: Float32Array, yaw: number, pitch: number, roll: number) {
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cx = Math.cos(pitch);
  const sx = Math.sin(pitch);
  const cz = Math.cos(roll);
  const sz = Math.sin(roll);
  const m10 = sz * cy;
  const m12 = sz * sy;
  out[0] = cz * cy;
  out[1] = cx * m10 + sx * sy;
  out[2] = sx * m10 - cx * sy;
  out[3] = -sz;
  out[4] = cx * cz;
  out[5] = sx * cz;
  out[6] = cz * sy;
  out[7] = cx * m12 - sx * cy;
  out[8] = sx * m12 + cx * cy;
  return out;
}
