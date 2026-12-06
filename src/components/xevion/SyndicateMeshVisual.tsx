interface SyndicateMeshVisualProps {
  totalNodes: number;
  activeNodes: number;
}

export function SyndicateMeshVisual({ totalNodes, activeNodes }: SyndicateMeshVisualProps) {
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
    <div className="relative py-3 flex items-center justify-center">
      <svg viewBox="0 0 300 180" className="w-full max-w-[340px] h-40 overflow-visible" role="img" aria-label="Syndicate mesh topology">
        {/* Subtle concentric mesh rings */}
        <ellipse cx="150" cy="90" rx="98" ry="60" fill="none" stroke="var(--xvn-slate)" strokeOpacity="0.24" strokeWidth="1" strokeDasharray="3 5" />
        <ellipse cx="150" cy="90" rx="66" ry="42" fill="none" stroke="var(--xvn-accent)" strokeOpacity="0.28" strokeWidth="1" />

        {/* Connection spokes */}
        {nodes.map((n) => (
          <line
            key={`spoke-${n.idx}`}
            x1="150"
            y1="90"
            x2={n.x}
            y2={n.y}
            stroke={n.isActive ? 'var(--xvn-accent-text)' : n.isLinked ? 'var(--xvn-slate)' : 'var(--xvn-text-muted)'}
            strokeOpacity={n.isActive ? '0.72' : n.isLinked ? '0.45' : '0.24'}
            strokeWidth={n.isActive ? '1.6' : '1'}
            strokeDasharray={n.isLinked ? undefined : '3 3'}
          />
        ))}

        {/* Orbiting peer nodes */}
        {nodes.map((n) => (
          <g key={`node-${n.idx}`}>
            <circle
              cx={n.x}
              cy={n.y}
              r={n.isActive ? 6.5 : n.isLinked ? 5 : 3.5}
              fill={n.isActive ? 'var(--xvn-accent)' : n.isLinked ? 'var(--xvn-surface-inset)' : 'var(--xvn-surface)'}
              stroke={n.isActive ? 'var(--xvn-highlight)' : n.isLinked ? 'var(--xvn-slate)' : 'var(--xvn-text-muted)'}
              strokeWidth="1.4"
            />
          </g>
        ))}

        {/* Central Operator Hub */}
        <circle cx="150" cy="90" r="22" fill="var(--xvn-surface)" stroke="var(--xvn-accent-text)" strokeWidth="2" />
        <circle cx="150" cy="90" r="14" fill="var(--xvn-accent)" fillOpacity="0.16" />
        <text
          x="150"
          y="93"
          textAnchor="middle"
          fontSize="10"
          fontWeight="700"
          fill="var(--xvn-accent-text)"
          fontFamily="JetBrains Mono, monospace"
        >
          HUB
        </text>
      </svg>
    </div>
  );
}
