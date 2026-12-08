import { useEffect, useId, useState } from 'react';
import { Shield } from 'lucide-react';
import { useAnimatedNumber } from '@/hooks/useAnimatedNumber';

interface EvolutionArcGaugeProps {
  rankName: string;
  levelLabel: string;
  xp: number;
  xpUnit?: string;
  progressPercent: number;
  nextRankHint: string;
  milestonesSummary: string;
}

export function EvolutionArcGauge({
  rankName,
  levelLabel,
  xp,
  xpUnit = 'XP',
  progressPercent,
  nextRankHint,
  milestonesSummary,
}: EvolutionArcGaugeProps) {
  const gradId = useId().replace(/:/g, '');
  const radius = 58;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.min(100, Math.max(0, progressPercent));
  const targetOffset = circumference - (clamped / 100) * circumference;
  const [strokeOffset, setStrokeOffset] = useState(circumference);

  const animatedXp = Math.round(useAnimatedNumber(xp, 650));
  const animatedPercent = Math.round(useAnimatedNumber(clamped, 650));

  useEffect(() => {
    const raf = window.requestAnimationFrame(() => {
      setStrokeOffset(targetOffset);
    });
    return () => window.cancelAnimationFrame(raf);
  }, [targetOffset]);

  return (
    <div className="flex flex-col sm:flex-row items-center gap-6 py-2">
      {/* Precision Radial Progress Gauge */}
      <div className="relative w-36 h-36 shrink-0 flex items-center justify-center">
        {/* Outer rotating calibration orbit */}
        <svg viewBox="0 0 140 140" className="absolute inset-0 w-full h-full xvn-spin-slow pointer-events-none" aria-hidden="true">
          <circle
            cx="70"
            cy="70"
            r="67"
            fill="none"
            stroke="var(--xvn-accent)"
            strokeOpacity="0.26"
            strokeWidth="1"
            strokeDasharray="6 10"
          />
        </svg>

        <svg viewBox="0 0 140 140" className="w-full h-full -rotate-90" aria-hidden="true">
          <circle
            cx="70"
            cy="70"
            r={radius}
            fill="none"
            stroke="var(--xvn-border)"
            strokeWidth="8"
          />
          <circle
            cx="70"
            cy="70"
            r={radius}
            fill="none"
            stroke={`url(#xvnEvo-${gradId})`}
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={strokeOffset}
            className="transition-[stroke-dashoffset] duration-700 ease-out"
          />
          <defs>
            <linearGradient id={`xvnEvo-${gradId}`} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="var(--xvn-accent)" />
              <stop offset="100%" stopColor="var(--xvn-accent-text)" />
            </linearGradient>
          </defs>
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <Shield size={17} className={`text-xvn-teal mb-1 ${clamped >= 50 ? 'xvn-nexus-pulse' : ''}`} />
          <span className="font-mono text-base font-bold text-white tabular-nums">{animatedPercent}%</span>
          <span className="font-mono text-[10px] text-xvn-volt uppercase tracking-wider">{levelLabel}</span>
        </div>
      </div>

      {/* Rank Metadata */}
      <div className="min-w-0 flex-1 text-center sm:text-left">
        <p className="xvn-kicker-label mb-1">{levelLabel}</p>
        <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
          {rankName}
        </h2>
        <p className="mt-1 font-mono text-sm font-bold text-xvn-volt tabular-nums">
          {animatedXp.toLocaleString()} {xpUnit}
        </p>
        <div className="mt-3 pt-3 border-t xvn-hairline-border flex flex-wrap items-center justify-center sm:justify-start gap-x-4 gap-y-1 text-xs text-gray-400 tabular-nums">
          <span>{nextRankHint}</span>
          <span className="font-mono font-bold text-xvn-volt">{milestonesSummary}</span>
        </div>
      </div>
    </div>
  );
}
