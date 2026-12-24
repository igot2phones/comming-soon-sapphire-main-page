import { clamp } from "@/lib/motion";

/**
 * Sharpness on a budget.
 *
 * One number, 0 to 1, decides how many pixels everything may cost. It is
 * measured before the curtain lifts (`fit`) and then nudged while the page
 * runs (`Governor`), so slow hardware gets a softer picture, not a slower one.
 */
export type Budget = {
  /** Upper bound for scene resolution, relative to CSS pixels. */
  scale: number;
  /** Most pixels (in millions) for the whole scene, and for the stone alone. */
  scene: number;
  gem: number;
  /** How often light may bounce around inside the stone. */
  bounces: number;
};

export function budget(quality: number): Budget {
  const at = (least: number, most: number) => least * (most / least) ** quality;
  return {
    scale: at(1.1, 2),
    scene: at(0.6, 5.4),
    gem: at(0.18, 1.7),
    bounces: quality > 0.66 ? 6 : quality > 0.3 ? 5 : 4,
  };
}

/** Canvas sizes (millions of pixels) to choose from; changing it is costly. */
export const CANVAS_STEPS = [2.4, 3.7, 5.6, 8.4];

/** GPU time one frame may take, in ms: comfortably inside 60 Hz. */
const FRAME_MS = 10;

/**
 * What a frame costs in the heaviest shot, given the price of one bounce on
 * one megapixel. Everything that isn't the stone is cheap by comparison and
 * gets cheaper along with the rest.
 */
function price(cost: number, area: number, quality: number) {
  const b = budget(quality);
  const gem = Math.min(b.gem, area * b.scale ** 2);
  const scene = Math.min(b.scene, area * b.scale ** 2);
  const canvas = Math.min(CANVAS_STEPS[Math.min(3, Math.floor(quality * 4))], area * 4);
  return cost * (gem * b.bounces + scene * 0.2 + canvas * 0.25);
}

/** The best quality this GPU can hold, and how long a frame would then take. */
export function fit(cost: number, area: number, cap: number) {
  let quality = cap;
  while (quality > 0 && price(cost, area, quality) > FRAME_MS) quality -= 0.02;
  quality = Math.max(0, quality);
  return { quality, ms: price(cost, area, quality) };
}

/** The brisk end of a set of frame times, ignoring the odd freak. */
const quick = (times: number[]) =>
  [...times].sort((a, b) => a - b)[Math.floor(times.length * 0.12)];

/**
 * Keeps frames on time by trading resolution, in both directions.
 *
 * It counts frames that miss the display's own rhythm. Too many: a notch
 * softer, and that level stays off limits for a while, longer every time it
 * fails, so quality settles instead of see-sawing. None: a notch sharper,
 * but well past the measured quality only while the stone really is working
 * the GPU. An easy scene running smoothly says nothing about the dive.
 */
export class Governor {
  private samples: number[] = [];
  private refresh: number;
  private seen = 0;
  /** Frames that missed the display's rate, and a plain 60 Hz. */
  private late = 0;
  private slow = 0;
  private calm = 0;
  private strikes = 0;
  private ceiling: number;
  private patience = 12;
  private wait = 0;

  /**
   * `idle`: frame times from before anything was drawn. They show how fast
   * the display really is (60, 90, 120, 144 Hz; 30 on a phone saving power),
   * which can't be told apart from a slow GPU later on.
   */
  constructor(
    private readonly measured: number,
    private readonly cap: number,
    idle: number[] = [],
  ) {
    this.ceiling = cap;
    this.refresh = idle.length > 8 ? clamp(quick(idle), 1 / 120, 1 / 24) : 1 / 60;
  }

  /** `strain`: how much of the stone's pixel budget is in use right now. */
  update(dt: number, quality: number, strain: number): number {
    // Tab switches and debugger pauses are not performance.
    if (dt > 0.25) return quality;
    this.samples.push(dt);
    if (this.samples.length > 90) this.samples.shift();
    // Frames can't beat the display, so faster ones prove it is faster.
    if (this.samples.length >= 30 && this.seen === 0)
      this.refresh = Math.min(this.refresh, Math.max(quick(this.samples), 1 / 120));
    this.seen++;
    if (dt > this.refresh * 1.45) this.late++;
    if (dt > Math.max(this.refresh, 1 / 60) * 1.45) this.slow++;
    this.wait = Math.max(0, this.wait - dt);
    if (this.seen < 36) return quality;

    const late = this.late / this.seen;
    // A fast display is worth some sharpness, but not all of it.
    const missed = quality > 0.6 ? late : this.slow / this.seen;
    this.seen = this.late = this.slow = 0;

    if (missed > 0.22) {
      this.calm = 0;
      this.ceiling = Math.max(0, quality - 0.05);
      this.wait = this.patience;
      this.patience = Math.min(240, this.patience * 2);
      const drop = [0.06, 0.12, 0.24][Math.min(2, this.strikes++)];
      return Math.max(0, quality - drop);
    }
    this.strikes = 0;
    if (late > 0.05) {
      this.calm = 0;
      return quality;
    }
    this.calm++;
    if (this.wait === 0 && this.ceiling < this.cap) {
      this.ceiling = Math.min(this.cap, this.ceiling + 0.06);
      this.wait = this.patience / 2;
    }
    const limit = Math.min(this.ceiling, strain > 0.6 ? this.cap : this.measured + 0.12);
    return this.calm > 1 && quality < limit ? Math.min(limit, quality + 0.05) : quality;
  }
}
