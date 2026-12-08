interface XevionLoaderProps {
  size?: 'xs' | 'sm' | 'md' | 'lg';
  label?: string;
  className?: string;
  tone?: 'volt' | 'on-accent';
}

const SIZE_MAP = {
  xs: 15,
  sm: 20,
  md: 30,
  lg: 44,
} as const;

/**
 * Original XEVION geometric orbital octagon + tri-node core loader.
 * Replaces generic spinning icons across loading states and inline async actions.
 */
export function XevionLoader({
  size = 'sm',
  label,
  className = '',
  tone = 'volt',
}: XevionLoaderProps) {
  const px = SIZE_MAP[size];
  const strokePrimary = tone === 'on-accent' ? '#FFFFFF' : 'var(--xvn-accent-text)';
  const strokeHighlight = tone === 'on-accent' ? 'rgba(255,255,255,0.5)' : 'rgba(94,234,212,0.28)';

  return (
    <span
      className={`inline-flex flex-col items-center justify-center gap-2.5 ${className}`}
      role={label ? 'status' : undefined}
      aria-label={label}
    >
      <svg
        width={px}
        height={px}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0 overflow-visible"
        aria-hidden="true"
      >
        {/* Outer architectural octagon */}
        <polygon
          points="13,3 27,3 37,13 37,27 27,37 13,37 3,27 3,13"
          stroke={strokeHighlight}
          strokeWidth="2"
        />

        {/* Rotating orbital energy arc */}
        <g className="xvn-radar-sweep-fast">
          <circle
            cx="20"
            cy="20"
            r="16.5"
            stroke={strokePrimary}
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeDasharray="28 76"
          />
          <circle cx="20" cy="3.5" r="2.2" fill={strokePrimary} />
        </g>

        {/* Counter-rotating inner tri-node diamond */}
        <g className="xvn-spin-reverse">
          <polygon
            points="20,12 28,20 20,28 12,20"
            stroke={strokePrimary}
            strokeWidth="1.8"
            strokeOpacity="0.82"
          />
        </g>

        {/* Pulsing center nexus */}
        <circle cx="20" cy="20" r="2.6" fill={strokePrimary} className="xvn-nexus-pulse" />
      </svg>

      {label && (
        <span className="font-mono text-[11px] font-semibold tracking-wider text-gray-400">
          {label}
        </span>
      )}
    </span>
  );
}
