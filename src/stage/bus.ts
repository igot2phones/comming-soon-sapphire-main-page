/**
 * Where page components leave notes for the director: plain mutable state,
 * read once per frame. No events, no React state, no re-renders.
 */
export type Plate = {
  canvas: HTMLCanvasElement;
  /** Where the canvas sits, in screen units: x0, y0, x1, y1. */
  rect: [number, number, number, number];
  /** Pixels per screen unit when it was drawn; used to sample the letters. */
  sample: (count: number) => Float32Array;
};

export const bus = {
  /** The curtain is up: light the stone. */
  ignited: false,
  /** Skip the ceremony (repeat visit, or arriving mid-page). */
  brisk: false,
  /** Which pillar has the floor; -1 when none does. */
  pillar: -1,
  /** How far the visitor has pulled the stone since last frame, in px. */
  drag: 0,
  tip: 0,
  dragging: false,
  /** The stone has touched down as the dot on the wordmark's i. */
  landed: false,
  /** Pulses waiting to be sent, by strength. */
  queue: [] as number[],
  plate: null as Plate | null,
  plateVersion: 0,

  /** A ring of light through everything: clicks, a successful signup. */
  pulse(strength = 1) {
    this.queue.push(strength);
  },
  setPlate(plate: Plate) {
    this.plate = plate;
    this.plateVersion++;
  },
};
