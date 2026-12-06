import { XevionLogo } from '@/components/Logo';
import { formatMiningRate } from '@/lib/format';

interface OrbitalComputeCoreProps {
  miningRate: number;
  connected: boolean;
  rateUnit: string;
  dailyUnit: string;
  compact?: boolean;
}

export function OrbitalComputeCore({
  miningRate,
  connected,
  rateUnit,
  dailyUnit,
  compact = false,
}: OrbitalComputeCoreProps) {
  const hourly = Math.max(0, Number(miningRate) || 0);
  const daily = hourly * 24;

  // Deterministic 7-checkpoint cumulative curve (0h, 4h, 8h, 12h, 16h, 20h, 24h)
  const checkpoints = [0, 4, 8, 12, 16, 20, 24];
  const points = checkpoints.map((hour, index) => {
    const x = 14 + (index / (checkpoints.length - 1)) * 212;
    const y = 76 - (hour / 24) * 56;
    return { hour, x, y, value: hourly * hour };
  });
  const polyline = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const areaPath = `M 14,76 ${points.map((p) => `L ${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')} L 226,76 Z`;

  return (
    <div className={`flex flex-col ${compact ? 'gap-4' : 'gap-6'}`}>
      {/* Multi-Ring Gyroscope Reactor */}
      <div
        className={`relative ${compact ? 'w-36 h-36' : 'w-48 h-48'} mx-auto flex items-center justify-center`}
        aria-hidden="true"
      >
        <div
          className={`absolute inset-2 rounded-full blur-2xl ${
            connected ? 'bg-aurevix-electric/15 animate-pulse-slow' : 'bg-aurevix-silver/5'
          }`}
        />
        <svg viewBox="0 0 200 200" className={`absolute inset-0 w-full h-full ${connected ? 'animate-spin-slow' : ''}`}>
          <circle
            cx="100"
            cy="100"
            r="92"
            fill="none"
            stroke="#14B8A6"
            strokeOpacity={connected ? '0.36' : '0.16'}
            strokeWidth="1.2"
            strokeDasharray="10 7"
          />
          <polygon
            points="100,14 161,39 186,100 161,161 100,186 39,161 14,100 39,39"
            fill="none"
            stroke="#94A3B8"
            strokeOpacity="0.22"
            strokeWidth="1"
          />
          <circle cx="100" cy="8" r="3.2" fill={connected ? '#2DD4BF' : '#64748B'} />
          <circle cx="192" cy="100" r="2.6" fill={connected ? '#14B8A6' : '#64748B'} />
          <circle cx="100" cy="192" r="2.6" fill="#CBD5E1" fillOpacity="0.65" />
        </svg>

        <svg
          viewBox="0 0 160 160"
          className={`absolute inset-4 w-[calc(100%-2rem)] h-[calc(100%-2rem)] ${connected ? 'animate-spin-slow' : ''}`}
          style={{ animationDirection: 'reverse', animationDuration: '18s' }}
        >
          <circle
            cx="80"
            cy="80"
            r="66"
            fill="none"
            stroke="#2DD4BF"
            strokeOpacity={connected ? '0.45' : '0.18'}
            strokeWidth="1.5"
            strokeDasharray="28 12 4 12"
          />
        </svg>

        <div className="relative w-24 h-24 rounded-2xl mining-core-orb flex items-center justify-center shadow-aurevix rotate-45">
          <div className="-rotate-45 flex items-center justify-center">
            <XevionLogo size={46} />
          </div>
        </div>
      </div>

      {/* 24-Hour Deterministic Yield Projection Curve */}
      {!compact && (
        <div className="pt-4 border-t xvn-hairline-border">
          <div className="flex items-baseline justify-between gap-2 mb-2 text-[11px]">
            <span className="font-mono text-gray-400 tabular-nums">
              0h → 24h · {formatMiningRate(hourly)} {rateUnit}
            </span>
            <span className="font-mono font-semibold text-aurevix-sky tabular-nums">
              +{formatMiningRate(daily)} {dailyUnit}
            </span>
          </div>
          <svg viewBox="0 0 240 88" className="w-full h-20 overflow-visible" role="img" aria-label="24h cumulative projection">
            <defs>
              <linearGradient id="xvnYieldFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#14B8A6" stopOpacity="0.26" />
                <stop offset="100%" stopColor="#14B8A6" stopOpacity="0" />
              </linearGradient>
            </defs>
            <line x1="14" y1="76" x2="226" y2="76" stroke="currentColor" className="text-gray-600/40" strokeWidth="1" />
            <line x1="14" y1="48" x2="226" y2="48" stroke="currentColor" className="text-gray-600/20" strokeWidth="1" strokeDasharray="3 4" />
            <line x1="14" y1="20" x2="226" y2="20" stroke="currentColor" className="text-gray-600/20" strokeWidth="1" strokeDasharray="3 4" />
            <path d={areaPath} fill="url(#xvnYieldFill)" />
            <polyline fill="none" stroke="#2DD4BF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" points={polyline} />
            {points.map((p) => (
              <circle key={p.hour} cx={p.x} cy={p.y} r={p.hour === 24 ? 3.5 : 2} fill={p.hour === 24 ? '#5EEAD4' : '#14B8A6'} />
            ))}
            <text x="14" y="86" fontSize="8" fill="#64748B" fontFamily="JetBrains Mono, monospace">0h</text>
            <text x="114" y="86" fontSize="8" fill="#64748B" fontFamily="JetBrains Mono, monospace" textAnchor="middle">12h</text>
            <text x="226" y="86" fontSize="8" fill="#2DD4BF" fontFamily="JetBrains Mono, monospace" textAnchor="end">24h</text>
          </svg>
        </div>
      )}
    </div>
  );
}
