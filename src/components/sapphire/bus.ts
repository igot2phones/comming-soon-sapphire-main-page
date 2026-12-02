/**
 * Shared, mutable stage directions for the sapphire. Plain object on
 * purpose: DOM components write intentions here (ignite, pulse, mood, the
 * rasterized headline plate) and the WebGL director reads them once per
 * frame — no events, no React state, no re-renders.
 */
export const sapphire = {
  /** Set true once the intro finishes; the gem flares into existence. */
  ignited: false,
  /** Set by `pulse()`; the director consumes it on the next frame. */
  pulseRequested: false,
  /** Per-scene mood targets the director eases toward. */
  mood: {
    /** Extra spin, radians/s. */
    spin: 0,
    /** Chromatic dispersion strength. */
    fire: 0.034,
    /** Environment light energy multiplier. */
    energy: 1,
    /** Sparkle intensity. */
    spark: 1,
  },
  /** Canvas holding the hero headline, drawn in viewport pixels. */
  plate: null as HTMLCanvasElement | null,
  /** Bumped whenever `plate` is redrawn so the director re-uploads it. */
  plateVersion: 0,
  /** True when WebGL is unavailable and the static fallback is showing. */
  fallback: false,

  /** Shockwave + spin impulse (clicks, successful signup). */
  pulse() {
    this.pulseRequested = true;
  },
  setPlate(canvas: HTMLCanvasElement) {
    this.plate = canvas;
    this.plateVersion++;
  },
  resetMood() {
    this.mood.spin = 0;
    this.mood.fire = 0.034;
    this.mood.energy = 1;
    this.mood.spark = 1;
  },
};
