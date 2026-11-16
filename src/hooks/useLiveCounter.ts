import { useEffect, useRef, useState } from 'react';

const MAX_ACCRUAL_HOURS = 168;

export function useLiveCounter(
  serverValue: number,
  ratePerHour: number,
  active: boolean,
  lastMineAt?: string,
  allowDecrease = false,
): number {
  const [display, setDisplay] = useState(serverValue);
  const displayRef = useRef(serverValue);
  const baseValueRef = useRef(serverValue);
  const baseTimeRef = useRef(0);
  const frameRef = useRef<number | null>(null);

  // When the server value or last_mine_at changes, recompute the starting
  // display so it reflects mining that accrued while the user was away.
  // Never let the counter go backwards — a claim resets last_mine_at to "now"
  // and total_mined jumps forward by the accrued amount, which should land
  // at roughly the same value the live counter was already showing.
  useEffect(() => {
    const now = performance.now();
    let startingValue = serverValue;

    if (active && lastMineAt && ratePerHour > 0) {
      const elapsedMs = Date.now() - new Date(lastMineAt).getTime();
      if (elapsedMs > 0) {
        const elapsedHours = Math.min(elapsedMs / 3_600_000, MAX_ACCRUAL_HOURS);
        startingValue = serverValue + ratePerHour * elapsedHours;
      }
    }

    const finalValue = allowDecrease ? startingValue : Math.max(displayRef.current, startingValue);

    baseValueRef.current = finalValue;
    baseTimeRef.current = now;
    displayRef.current = finalValue;
    setDisplay(finalValue);
  }, [serverValue, lastMineAt, ratePerHour, active, allowDecrease]);

  // Rebasing helper: reset the animation clock to "now" so the next frame
  // doesn't produce a huge jump after the tab was in the background.
  const rebaseAnimation = useRef(() => {
    const now = performance.now();
    baseValueRef.current = displayRef.current;
    baseTimeRef.current = now;
  });

  // When the tab becomes visible again, immediately rebase the animation
  // so requestAnimationFrame doesn't jump by the full hidden duration.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        rebaseAnimation.current();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, []);

  useEffect(() => {
    if (!active) {
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
      return;
    }

    const now = performance.now();
    baseValueRef.current = displayRef.current;
    baseTimeRef.current = now;
    const ratePerMs = ratePerHour / 3_600_000;

    const animate = (timestamp: number) => {
      const nextValue = baseValueRef.current + ratePerMs * (timestamp - baseTimeRef.current);
      displayRef.current = nextValue;
      setDisplay(nextValue);
      frameRef.current = requestAnimationFrame(animate);
    };

    frameRef.current = requestAnimationFrame(animate);
    return () => {
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    };
  }, [active, ratePerHour]);

  return display;
}
