import { useEffect, useState } from 'react';
import { XevionLogo } from '@/components/Logo';
import { useLanguage } from '@/hooks/useLanguage';

/**
 * Crisp XEVION brand launch sequence (~1.05s).
 * Respects prefers-reduced-motion immediately and dissolves without blocking interactions.
 */
export function BrandIntroOverlay({ onComplete }: { onComplete: () => void }) {
  const { t } = useLanguage();
  const [exiting, setExiting] = useState(false);
  const reducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => {
    if (reducedMotion) {
      onComplete();
      return;
    }

    const fadeTimer = window.setTimeout(() => setExiting(true), 880);
    const doneTimer = window.setTimeout(() => onComplete(), 1160);

    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(doneTimer);
    };
  }, [onComplete, reducedMotion]);

  if (reducedMotion) return null;

  return (
    <div
      onClick={() => {
        setExiting(true);
        window.setTimeout(onComplete, 180);
      }}
      className={`fixed inset-0 z-[70] flex flex-col items-center justify-center bg-[var(--xvn-bg)] px-6 select-none transition-all duration-300 ease-out ${
        exiting ? 'opacity-0 scale-[1.03] pointer-events-none' : 'opacity-100 scale-100'
      }`}
      aria-hidden="true"
    >
      {/* Subtle geometric telemetry grid backdrop */}
      <div className="pointer-events-none absolute inset-0 xvn-telemetry-grid opacity-55" />

      {/* Center Prism Stage */}
      <div className="relative flex flex-col items-center justify-center gap-5">
        <div className="relative flex items-center justify-center">
          {/* Twin shockwave rings */}
          <span
            style={{ width: 108, height: 108 }}
            className="absolute rounded-full border-2 border-xvn-volt/65 xvn-shockwave pointer-events-none"
          />
          <span
            style={{ width: 92, height: 92, animationDelay: '180ms' }}
            className="absolute rounded-full border border-xvn-teal/55 xvn-shockwave pointer-events-none"
          />
          <XevionLogo size={84} reveal animated />
        </div>

        <div className="text-center xvn-intro-wordmark">
          <p className="font-display text-2xl sm:text-3xl font-extrabold gradient-text leading-none">
            XEVION
          </p>
          <p className="mt-2 font-mono text-[11px] font-semibold uppercase tracking-[0.22em] text-xvn-volt">
            {t.brand_tagline}
          </p>
        </div>

        {/* Geometric power sweep bar */}
        <div className="relative h-1 w-32 overflow-hidden rounded-full bg-[var(--xvn-surface-inset)] border border-[var(--xvn-border)]">
          <div className="h-full w-1/2 rounded-full bg-gradient-to-r from-xvn-teal via-xvn-volt to-xvn-teal animate-loading-sweep" />
        </div>
      </div>
    </div>
  );
}
