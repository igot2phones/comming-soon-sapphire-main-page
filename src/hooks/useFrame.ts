import { useEffect, useRef } from "react";
import { onFrame, onMeasure, type MotionState } from "@/lib/motion";

/**
 * Subscribe a component to the shared motion loop. `frame` runs every
 * animation frame in the write phase; the optional `measure` runs first in
 * the read phase (put getBoundingClientRect calls there). Callbacks are kept
 * in refs, so they can close over fresh props without re-subscribing.
 */
export function useFrame(frame: (m: MotionState) => void, measure?: (m: MotionState) => void) {
  const frameRef = useRef(frame);
  const measureRef = useRef(measure);
  frameRef.current = frame;
  measureRef.current = measure;

  useEffect(() => {
    const offMeasure = onMeasure((m) => measureRef.current?.(m));
    const offFrame = onFrame((m) => frameRef.current(m));
    return () => {
      offMeasure();
      offFrame();
    };
  }, []);
}
