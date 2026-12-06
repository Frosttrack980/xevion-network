import { Shield } from 'lucide-react';

interface EvolutionArcGaugeProps {
  rankName: string;
  levelLabel: string;
  xp: number;
  progressPercent: number;
  nextRankHint: string;
  milestonesSummary: string;
}

export function EvolutionArcGauge({
  rankName,
  levelLabel,
  xp,
  progressPercent,
  nextRankHint,
  milestonesSummary,
}: EvolutionArcGaugeProps) {
  const radius = 58;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.min(100, Math.max(0, progressPercent));
  const strokeOffset = circumference - (clamped / 100) * circumference;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-6 py-4">
      {/* Precision Radial XP Gauge */}
      <div className="relative w-36 h-36 shrink-0 flex items-center justify-center">
        <svg viewBox="0 0 140 140" className="w-full h-full -rotate-90" aria-hidden="true">
          <circle
            cx="70"
            cy="70"
            r={radius}
            fill="none"
            stroke="currentColor"
            className="text-gray-700/35"
            strokeWidth="8"
          />
          <circle
            cx="70"
            cy="70"
            r={radius}
            fill="none"
            stroke="url(#xvnEvolutionGrad)"
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={strokeOffset}
            className="transition-all duration-700"
          />
          <defs>
            <linearGradient id="xvnEvolutionGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#14B8A6" />
              <stop offset="100%" stopColor="#5EEAD4" />
            </linearGradient>
          </defs>
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <Shield size={18} className="text-aurevix-electric mb-1" />
          <span className="font-mono text-base font-bold text-white tabular-nums">{clamped}%</span>
          <span className="font-mono text-[10px] text-aurevix-sky uppercase tracking-wider">{levelLabel}</span>
        </div>
      </div>

      {/* Rank Metadata */}
      <div className="min-w-0 flex-1 text-center sm:text-left">
        <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
          {rankName}
        </h2>
        <p className="mt-1 font-mono text-sm font-bold text-aurevix-sky tabular-nums">
          {xp.toLocaleString()} XP
        </p>
        <div className="mt-3 flex flex-wrap items-center justify-center sm:justify-start gap-x-4 gap-y-1 text-xs text-gray-400 tabular-nums">
          <span>{nextRankHint}</span>
          <span className="font-mono text-aurevix-sky">{milestonesSummary}</span>
        </div>
      </div>
    </div>
  );
}
