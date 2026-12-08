import { useId } from 'react';
import { useLanguage } from '@/hooks/useLanguage';

type IconProps = { size?: number; className?: string; animated?: boolean; reveal?: boolean };

export function XevionLogo({ size = 40, className = '', animated = false, reveal = false }: IconProps) {
  const uid = useId().replace(/:/g, '');
  const bgId = `xvn-bg-${uid}`;
  const rimId = `xvn-rim-${uid}`;
  const platinumId = `xvn-plat-${uid}`;
  const tealId = `xvn-teal-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-label="XEVION logo"
    >
      <defs>
        <linearGradient id={bgId} x1="8" y1="8" x2="56" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#17202D" />
          <stop offset="100%" stopColor="#080B10" />
        </linearGradient>
        <linearGradient id={rimId} x1="6" y1="6" x2="58" y2="58" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#5EEAD4" stopOpacity="0.95" />
          <stop offset="55%" stopColor="#14B8A6" stopOpacity="0.72" />
          <stop offset="100%" stopColor="#94A3B8" stopOpacity="0.5" />
        </linearGradient>
        <linearGradient id={platinumId} x1="16" y1="15" x2="48" y2="49" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F8FAFC" />
          <stop offset="55%" stopColor="#CBD5E1" />
          <stop offset="100%" stopColor="#64748B" />
        </linearGradient>
        <linearGradient id={tealId} x1="17" y1="47" x2="47" y2="17" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0D9488" />
          <stop offset="55%" stopColor="#14B8A6" />
          <stop offset="100%" stopColor="#5EEAD4" />
        </linearGradient>
      </defs>

      {/* Chamfered octagonal prism casing */}
      <polygon
        points="20,4 44,4 60,20 60,44 44,60 20,60 4,44 4,20"
        fill={`url(#${bgId})`}
        stroke={`url(#${rimId})`}
        strokeWidth="2.1"
        className={reveal ? 'xvn-logo-octagon-draw' : undefined}
      />

      {/* Precision orbiting energy telemetry ring */}
      {animated && (
        <circle
          cx="32"
          cy="32"
          r="24.5"
          stroke="#5EEAD4"
          strokeOpacity="0.45"
          strokeWidth="1.2"
          strokeDasharray="18 22 6 22"
          strokeLinecap="round"
          className="xvn-logo-orbit-arc"
        />
      )}

      {/* Precision inner calibration ring */}
      <polygon
        points="22,8.5 42,8.5 55.5,22 55.5,42 42,55.5 22,55.5 8.5,42 8.5,22"
        stroke="#2DD4BF"
        strokeOpacity={animated ? '0.42' : '0.2'}
        strokeWidth="1"
        className={animated ? 'xvn-nexus-pulse' : undefined}
      />

      {/* Primary ascending platinum blade */}
      <path
        d="M17.5 17.5H25.2L46.5 46.5H38.8L17.5 17.5Z"
        fill={`url(#${platinumId})`}
        className={reveal ? 'xvn-pop-in' : undefined}
      />

      {/* Counter-vector Volt-Teal kinetic wings */}
      <path
        d="M46.5 17.5H38.8L33.3 25.3L37.2 30.5L46.5 17.5Z"
        fill={`url(#${tealId})`}
        className={reveal ? 'xvn-logo-wing-right' : undefined}
      />
      <path
        d="M17.5 46.5H25.2L30.7 38.7L26.8 33.5L17.5 46.5Z"
        fill={`url(#${tealId})`}
        className={reveal ? 'xvn-logo-wing-left' : undefined}
      />

      {/* Central kinetic nexus diamond */}
      <polygon
        points="32,27 37,32 32,37 27,32"
        fill="#5EEAD4"
        className={reveal ? 'xvn-logo-diamond-ignite' : animated ? 'xvn-nexus-pulse' : undefined}
      />
    </svg>
  );
}

export function XevionBrandLockup({
  size = 38,
  showTagline = true,
  animated = false,
  reveal = false,
  className = '',
}: {
  size?: number;
  showTagline?: boolean;
  animated?: boolean;
  reveal?: boolean;
  className?: string;
}) {
  const { t } = useLanguage();

  return (
    <div className={`flex items-center gap-3 ${className}`}>
      <XevionLogo size={size} animated={animated} reveal={reveal} className="shrink-0" />
      <div className="min-w-0">
        <p className="font-display text-lg font-bold tracking-tight gradient-text leading-none">
          XEVION
        </p>
        {showTagline && (
          <p className="mt-1 text-[10px] font-medium uppercase tracking-[0.16em] text-xvn-silver/80 leading-none truncate">
            {t.brand_tagline}
          </p>
        )}
      </div>
    </div>
  );
}
