import { useEffect, useRef } from 'react';

export const PLANS_CHANGED_EVENT = 'aurevix:plans-changed';

export function dispatchPlansChangedEvent(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(PLANS_CHANGED_EVENT));
}

export function usePlanRefreshSignal(
  isActive: boolean,
  onRefresh: () => void,
  intervalMs = 10_000,
): void {
  const onRefreshRef = useRef(onRefresh);
  onRefreshRef.current = onRefresh;

  useEffect(() => {
    if (!isActive || typeof window === 'undefined') return;

    let lastResumeAt = 0;

    const handlePlansChanged = () => {
      onRefreshRef.current();
    };

    const handleResume = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastResumeAt < 800) return;
      lastResumeAt = now;
      onRefreshRef.current();
    };

    window.addEventListener(PLANS_CHANGED_EVENT, handlePlansChanged);
    window.addEventListener('focus', handleResume);
    window.addEventListener('pageshow', handleResume);
    document.addEventListener('visibilitychange', handleResume);

    const interval = intervalMs > 0
      ? window.setInterval(() => {
          if (typeof document === 'undefined' || document.visibilityState === 'visible') {
            onRefreshRef.current();
          }
        }, intervalMs)
      : undefined;

    return () => {
      window.removeEventListener(PLANS_CHANGED_EVENT, handlePlansChanged);
      window.removeEventListener('focus', handleResume);
      window.removeEventListener('pageshow', handleResume);
      document.removeEventListener('visibilitychange', handleResume);
      if (interval !== undefined) window.clearInterval(interval);
    };
  }, [isActive, intervalMs]);
}
