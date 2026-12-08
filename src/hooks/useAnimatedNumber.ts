import { useEffect, useRef, useState } from 'react';

/**
 * Smoothly eases numeric telemetry & reward readouts on mount/change.
 * Immediately snaps when prefers-reduced-motion is active.
 */
export function useAnimatedNumber(target: number, durationMs = 560): number {
  const [value, setValue] = useState(target);
  const currentRef = useRef(target);

  useEffect(() => {
    const safeTarget = Number.isFinite(target) ? target : 0;
    const reduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reduced || durationMs <= 0) {
      currentRef.current = safeTarget;
      setValue(safeTarget);
      return;
    }

    const from = currentRef.current;
    if (Math.abs(safeTarget - from) < 0.000001) {
      setValue(safeTarget);
      return;
    }

    let rafId = 0;
    const start = performance.now();

    const step = (now: number) => {
      const elapsed = now - start;
      const progress = Math.min(1, elapsed / durationMs);
      // Exponential ease-out (1 - (1 - t)^3)
      const eased = 1 - Math.pow(1 - progress, 3);
      const next = from + (safeTarget - from) * eased;
      currentRef.current = next;
      setValue(next);
      if (progress < 1) {
        rafId = window.requestAnimationFrame(step);
      } else {
        currentRef.current = safeTarget;
        setValue(safeTarget);
      }
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [target, durationMs]);

  return value;
}
