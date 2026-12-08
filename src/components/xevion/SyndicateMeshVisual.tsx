import { useId } from 'react';

interface SyndicateMeshVisualProps {
  totalNodes: number;
  activeNodes: number;
  ariaLabel?: string;
  active?: boolean;
}

export function SyndicateMeshVisual({
  totalNodes,
  activeNodes,
  ariaLabel,
  active = true,
}: SyndicateMeshVisualProps) {
  const uid = useId().replace(/:/g, '');
  const displayCount = Math.min(10, Math.max(0, totalNodes));
  const activeCount = Math.min(displayCount, Math.max(0, activeNodes));

  // Pre-calculated orbit slots around center (150, 90)
  const nodes = Array.from({ length: Math.max(displayCount, 6) }, (_, idx) => {
    const count = Math.max(displayCount, 6);
    const angle = (idx / count) * Math.PI * 2 - Math.PI / 2;
    const rx = idx % 2 === 0 ? 98 : 66;
    const ry = idx % 2 === 0 ? 60 : 42;
    const x = 150 + rx * Math.cos(angle);
    const y = 90 + ry * Math.sin(angle);
    const isLinked = idx < displayCount;
    const isActive = idx < activeCount;
    return { idx, x, y, isLinked, isActive };
  });

  return (
    <div className={`relative py-2 flex items-center justify-center ${!active ? 'xvn-motion-paused' : ''}`}>
      <svg
        viewBox="0 0 300 180"
        className="w-full max-w-[340px] h-40 overflow-visible"
        role="img"
        aria-label={ariaLabel || 'XEVION referral network'}
      >
        <defs>
          <radialGradient id={`xvnMeshRadar-${uid}`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="var(--xvn-accent)" stopOpacity="0.18" />
            <stop offset="100%" stopColor="var(--xvn-accent)" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Subtle ambient mesh field */}
        <ellipse cx="150" cy="90" rx="98" ry="60" fill={`url(#xvnMeshRadar-${uid})`} />

        {/* Concentric rotating orbital mesh rings */}
        <ellipse
          cx="150"
          cy="90"
          rx="98"
          ry="60"
          fill="none"
          stroke="var(--xvn-slate)"
          strokeOpacity="0.28"
          strokeWidth="1.1"
          strokeDasharray="4 6"
        />
        <ellipse
          cx="150"
          cy="90"
          rx="66"
          ry="42"
          fill="none"
          stroke="var(--xvn-accent)"
          strokeOpacity="0.34"
          strokeWidth="1.2"
        />

        {/* Active Discovery Radar Sweep Arm */}
        {active && (
          <g className="xvn-radar-sweep" style={{ transformOrigin: '150px 90px' }}>
            <path
              d="M 150 90 L 150 30 A 98 60 0 0 1 234 60 Z"
              fill="var(--xvn-accent)"
              fillOpacity="0.09"
            />
            <line
              x1="150"
              y1="90"
              x2="150"
              y2="30"
              stroke="var(--xvn-accent-text)"
              strokeOpacity="0.55"
              strokeWidth="1.4"
              strokeLinecap="round"
            />
          </g>
        )}

        {/* Connection spokes & traveling photon packets */}
        {nodes.map((n) => (
          <g key={`spoke-${n.idx}`}>
            <line
              x1="150"
              y1="90"
              x2={n.x}
              y2={n.y}
              stroke={n.isActive ? 'var(--xvn-accent-text)' : n.isLinked ? 'var(--xvn-slate)' : 'var(--xvn-text-muted)'}
              strokeOpacity={n.isActive ? '0.58' : n.isLinked ? '0.45' : '0.26'}
              strokeWidth={n.isActive ? '1.7' : '1'}
              strokeDasharray={n.isLinked ? undefined : '3 3'}
            />
            {active && (
              <path
                d={`M 150 90 L ${n.x} ${n.y}`}
                pathLength="100"
                fill="none"
                stroke={n.isActive ? 'var(--xvn-highlight)' : 'var(--xvn-accent-text)'}
                strokeOpacity={n.isActive ? '0.95' : n.isLinked ? '0.48' : '0.24'}
                strokeWidth={n.isActive ? '2.4' : '1.4'}
                strokeDasharray={n.isActive ? '14 86' : '8 92'}
                strokeLinecap="round"
                className="xvn-beacon-packet"
                style={{
                  animationDuration: n.isActive ? '1.65s' : '3.2s',
                  animationDelay: `${n.idx * 240}ms`,
                }}
              />
            )}
          </g>
        ))}

        {/* Orbiting peer nodes */}
        {nodes.map((n) => (
          <g key={`node-${n.idx}`}>
            {active && (n.isActive || n.idx % 2 === 0) && (
              <circle
                cx={n.x}
                cy={n.y}
                r={n.isActive ? '10.5' : '7.5'}
                fill="none"
                stroke="var(--xvn-accent-text)"
                strokeOpacity={n.isActive ? '0.85' : '0.35'}
                strokeWidth="1.1"
                className="xvn-energy-ring"
                style={{ animationDelay: `${(n.idx % 4) * 380}ms` }}
              />
            )}
            <circle
              cx={n.x}
              cy={n.y}
              r={n.isActive ? 6.8 : n.isLinked ? 5.2 : 3.6}
              fill={n.isActive ? 'var(--xvn-accent)' : n.isLinked ? 'var(--xvn-surface-inset)' : 'var(--xvn-surface)'}
              stroke={n.isActive ? 'var(--xvn-highlight)' : n.isLinked ? 'var(--xvn-slate)' : 'var(--xvn-accent-text)'}
              strokeOpacity={n.isActive || n.isLinked ? '1' : '0.45'}
              strokeWidth="1.5"
            />
          </g>
        ))}

        {/* Central XEVION Origin Node with twin expanding beacons */}
        {active && (
          <>
            <circle
              cx="150"
              cy="90"
              r="28"
              fill="none"
              stroke="var(--xvn-accent-text)"
              strokeWidth="1.3"
              className="xvn-energy-ring"
            />
            <circle
              cx="150"
              cy="90"
              r="24"
              fill="none"
              stroke="var(--xvn-accent)"
              strokeWidth="1"
              className="xvn-energy-ring"
              style={{ animationDelay: '1050ms' }}
            />
          </>
        )}
        <circle cx="150" cy="90" r="22" fill="var(--xvn-surface)" stroke="var(--xvn-accent-text)" strokeWidth="2.2" />
        <circle cx="150" cy="90" r="14" fill="var(--xvn-accent)" fillOpacity="0.20" />
        <polygon
          points="150,81.5 158.5,90 150,98.5 141.5,90"
          fill="var(--xvn-accent-text)"
          className={active ? 'xvn-nexus-pulse' : undefined}
        />
      </svg>
    </div>
  );
}
