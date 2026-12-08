import { useId } from 'react';
import { XevionLogo } from '@/components/Logo';
import { formatMiningRate } from '@/lib/format';

interface OrbitalComputeCoreProps {
  miningRate: number;
  connected: boolean;
  rateUnit: string;
  dailyUnit: string;
  compact?: boolean;
  projectionLabel?: string;
  active?: boolean;
}

const RISING_SPARKS = [
  { left: '34%', delay: '0ms', size: 5 },
  { left: '46%', delay: '520ms', size: 6 },
  { left: '58%', delay: '1040ms', size: 4 },
  { left: '66%', delay: '1520ms', size: 5 },
];

export function OrbitalComputeCore({
  miningRate,
  connected,
  rateUnit,
  dailyUnit,
  compact = false,
  projectionLabel = '24h',
  active = true,
}: OrbitalComputeCoreProps) {
  const uid = useId().replace(/:/g, '');
  const hourly = Math.max(0, Number(miningRate) || 0);
  const daily = hourly * 24;
  const liveMining = connected && active;

  // Deterministic 7-checkpoint cumulative curve (0h, 4h, 8h, 12h, 16h, 20h, 24h)
  const checkpoints = [0, 4, 8, 12, 16, 20, 24];
  const points = checkpoints.map((hour, index) => {
    const x = 14 + (index / (checkpoints.length - 1)) * 212;
    const y = 76 - (hour / 24) * 56;
    return { hour, x, y, value: hourly * hour };
  });
  const polyline = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const linePath = `M ${points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' L ')}`;
  const areaPath = `M 14,76 ${points.map((p) => `L ${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')} L 226,76 Z`;

  return (
    <div className={`flex flex-col ${compact ? 'gap-4' : 'gap-6'} ${!active ? 'xvn-motion-paused' : ''}`}>
      {/* Precision Gyroscope Core */}
      <div
        className={`relative ${compact ? 'w-36 h-36' : 'w-48 h-48'} mx-auto flex items-center justify-center`}
        aria-hidden="true"
      >
        {/* Ambient energy core halo */}
        <div
          className={`absolute inset-4 rounded-full transition-opacity duration-500 ${
            connected ? 'bg-xvn-teal/16 opacity-100' : 'bg-xvn-teal/6 opacity-80'
          }`}
        />

        {/* Active Mining: Concentric harmonic shockwaves + rising particle yield */}
        {liveMining && (
          <>
            <div className="absolute inset-6 rounded-full border border-xvn-volt/45 xvn-energy-ring pointer-events-none" />
            <div
              className="absolute inset-7 rounded-2xl border border-xvn-teal/40 rotate-45 xvn-energy-ring pointer-events-none"
              style={{ animationDelay: '950ms' }}
            />
            {RISING_SPARKS.map((spark, idx) => (
              <span
                key={idx}
                style={{
                  left: spark.left,
                  bottom: '22%',
                  width: `${spark.size}px`,
                  height: `${spark.size}px`,
                  ['--delay' as string]: spark.delay,
                }}
                className="pointer-events-none absolute rounded-sm rotate-45 bg-xvn-volt shadow-xvn xvn-energy-rise"
              />
            ))}
          </>
        )}

        {/* Outer Orbital Ring + Satellites */}
        <svg
          viewBox="0 0 200 200"
          className={`absolute inset-0 w-full h-full ${
            liveMining ? 'xvn-spin-slow' : active ? 'xvn-radar-sweep' : ''
          }`}
          style={{ animationDuration: liveMining ? '11s' : '16s' }}
        >
          <defs>
            <linearGradient id={`xvnSweep-${uid}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="var(--xvn-highlight)" stopOpacity="0.65" />
              <stop offset="100%" stopColor="var(--xvn-accent)" stopOpacity="0" />
            </linearGradient>
          </defs>

          <circle
            cx="100"
            cy="100"
            r="92"
            fill="none"
            stroke="var(--xvn-accent)"
            strokeOpacity={connected ? '0.45' : '0.24'}
            strokeWidth="1.4"
            strokeDasharray="12 7"
          />

          {/* Standby or Active directional scan arc */}
          <path
            d="M 100 8 A 92 92 0 0 1 179.6 54"
            fill="none"
            stroke={`url(#xvnSweep-${uid})`}
            strokeWidth={connected ? '3.4' : '2.4'}
            strokeLinecap="round"
          />

          <polygon
            points="100,15 160,40 185,100 160,160 100,185 40,160 15,100 40,40"
            fill="none"
            stroke="var(--xvn-slate)"
            strokeOpacity={connected ? '0.35' : '0.22'}
            strokeWidth="1.1"
          />

          {/* Orbiting energy satellite markers */}
          <circle cx="100" cy="8" r={connected ? '4' : '3'} fill="var(--xvn-accent-text)" />
          <circle cx="192" cy="100" r={connected ? '3.4' : '2.4'} fill={connected ? 'var(--xvn-highlight)' : 'var(--xvn-accent)'} />
          <circle cx="100" cy="192" r="2.8" fill="var(--xvn-slate)" fillOpacity="0.7" />
        </svg>

        {/* Inner Counter-Rotating Gyroscope */}
        <svg
          viewBox="0 0 160 160"
          className={`absolute inset-4 w-[calc(100%-2rem)] h-[calc(100%-2rem)] ${
            liveMining ? 'xvn-spin-reverse' : active ? 'xvn-spin-reverse' : ''
          }`}
          style={{ animationDuration: liveMining ? '8s' : '24s' }}
        >
          <circle
            cx="80"
            cy="80"
            r="66"
            fill="none"
            stroke="var(--xvn-accent-text)"
            strokeOpacity={connected ? '0.55' : '0.26'}
            strokeWidth="1.8"
            strokeDasharray="30 12 6 12"
            strokeLinecap="round"
          />
          <circle
            cx="14"
            cy="80"
            r={connected ? '3.2' : '2.2'}
            fill="var(--xvn-accent-text)"
          />
        </svg>

        {/* Diamond Compute Core Orb */}
        <div className={`relative w-24 h-24 rounded-xl mining-core-orb flex items-center justify-center shadow-xvn rotate-45 transition-transform duration-300 ${
          liveMining ? 'scale-[1.03]' : ''
        }`}>
          <div className="-rotate-45 flex items-center justify-center">
            <XevionLogo size={46} animated={active} />
          </div>
        </div>
      </div>

      {/* 24-Hour Deterministic Output Curve */}
      {!compact && (
        <div className="pt-4 border-t xvn-hairline-border">
          <div className="flex items-baseline justify-between gap-2 mb-2 text-[11px]">
            <span className="font-mono text-gray-400 tabular-nums">
              0h → 24h · {formatMiningRate(hourly)} {rateUnit}
            </span>
            <span className="font-mono font-semibold text-xvn-volt tabular-nums">
              +{formatMiningRate(daily)} {dailyUnit}
            </span>
          </div>
          <svg viewBox="0 0 240 88" className="w-full h-20 overflow-visible" role="img" aria-label={projectionLabel}>
            <defs>
              <linearGradient id={`xvnYield-${uid}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--xvn-accent)" stopOpacity="0.30" />
                <stop offset="100%" stopColor="var(--xvn-accent)" stopOpacity="0" />
              </linearGradient>
            </defs>
            <line x1="14" y1="76" x2="226" y2="76" stroke="var(--xvn-border)" strokeWidth="1" />
            <line x1="14" y1="48" x2="226" y2="48" stroke="var(--xvn-border)" strokeOpacity="0.65" strokeWidth="1" strokeDasharray="3 4" />
            <line x1="14" y1="20" x2="226" y2="20" stroke="var(--xvn-border)" strokeOpacity="0.65" strokeWidth="1" strokeDasharray="3 4" />
            <path d={areaPath} fill={`url(#xvnYield-${uid})`} />
            <polyline
              fill="none"
              stroke="var(--xvn-accent-text)"
              strokeOpacity={connected ? '0.45' : '0.75'}
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={polyline}
            />
            {active && (
              <path
                d={linePath}
                pathLength="100"
                fill="none"
                stroke="var(--xvn-highlight)"
                strokeWidth="2.8"
                strokeLinecap="round"
                strokeDasharray={liveMining ? '18 82' : '12 88'}
                className="xvn-beacon-packet"
              />
            )}
            {points.map((p) => (
              <circle
                key={p.hour}
                cx={p.x}
                cy={p.y}
                r={p.hour === 24 ? 3.8 : 2}
                fill={p.hour === 24 ? 'var(--xvn-accent-text)' : 'var(--xvn-accent)'}
                className={p.hour === 24 && active ? 'xvn-nexus-pulse' : undefined}
              />
            ))}
            {active && (
              <circle
                cx={points[points.length - 1].x}
                cy={points[points.length - 1].y}
                r="7"
                fill="none"
                stroke="var(--xvn-accent-text)"
                strokeWidth="1.2"
                className="xvn-energy-ring"
              />
            )}
            <text x="14" y="86" fontSize="8" fill="var(--xvn-text-muted)" fontFamily="JetBrains Mono, monospace">0h</text>
            <text x="114" y="86" fontSize="8" fill="var(--xvn-text-muted)" fontFamily="JetBrains Mono, monospace" textAnchor="middle">12h</text>
            <text x="226" y="86" fontSize="8" fill="var(--xvn-accent-text)" fontFamily="JetBrains Mono, monospace" textAnchor="end">24h</text>
          </svg>
        </div>
      )}
    </div>
  );
}
