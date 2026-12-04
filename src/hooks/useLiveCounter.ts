import { useEffect, useRef, useState } from 'react';
import { computeLiveCounterValue } from '@/lib/miningHelpers';

export function useLiveCounter(
  serverValue: number,
  ratePerHour: number,
  active: boolean,
  lastMineAt?: string | null,
  allowDecrease = false,
): number {
  const [display, setDisplay] = useState(serverValue);
  const displayRef = useRef(serverValue);
  const baseValueRef = useRef(serverValue);
  const baseTimeRef = useRef(0);
  const wasActiveRef = useRef(active);
  const frameRef = useRef<number | null>(null);

  // Recompute display anchor from server state whenever wallet connection,
  // serverValue, ratePerHour, or lastMineAt changes.
  // While disconnected (!active), stop at serverValue immediately.
  // When reconnecting (!wasActiveRef.current && active), rebase directly to
  // the new startingValue so stale pre-disconnect drift cannot carry over.
  useEffect(() => {
    const now = performance.now();
    const startingValue = computeLiveCounterValue({
      serverValue,
      ratePerHour,
      active,
      lastMineAt,
    });

    const justReconnected = !wasActiveRef.current && active;
    wasActiveRef.current = active;

    const finalValue = !active || allowDecrease || justReconnected
      ? startingValue
      : Math.max(displayRef.current, startingValue);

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
