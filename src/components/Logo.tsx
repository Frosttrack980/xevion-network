import { useId } from 'react';
import { useLanguage } from '@/hooks/useLanguage';

type IconProps = { size?: number; className?: string };

export function AurevixLogo({ size = 40, className = '' }: IconProps) {
  const uid = useId().replace(/:/g, '');
  const bgId = `avx-bg-${uid}`;
  const strokeId = `avx-rim-${uid}`;
  const silverId = `avx-silver-${uid}`;
  const blueId = `avx-blue-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-label="AUREVIX logo"
    >
      <defs>
        <linearGradient id={bgId} x1="6" y1="6" x2="58" y2="58" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#19365B" />
          <stop offset="100%" stopColor="#101B30" />
        </linearGradient>
        <linearGradient id={strokeId} x1="6" y1="6" x2="58" y2="58" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#6CB8FF" stopOpacity="0.9" />
          <stop offset="50%" stopColor="#2589E8" stopOpacity="0.7" />
          <stop offset="100%" stopColor="#B8C7D9" stopOpacity="0.5" />
        </linearGradient>
        <linearGradient id={silverId} x1="16" y1="12" x2="48" y2="52" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="55%" stopColor="#B8C7D9" />
          <stop offset="100%" stopColor="#7C92AE" />
        </linearGradient>
        <linearGradient id={blueId} x1="32" y1="12" x2="49" y2="50" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#6CB8FF" />
          <stop offset="100%" stopColor="#2589E8" />
        </linearGradient>
      </defs>

      <rect
        x="3"
        y="3"
        width="58"
        height="58"
        rx="16"
        fill={`url(#${bgId})`}
        stroke={`url(#${strokeId})`}
        strokeWidth="2"
      />

      {/* Left ascending metallic pillar */}
      <path
        d="M15.5 47.5L29 16.5L32 23.2L22.6 47.5H15.5Z"
        fill={`url(#${silverId})`}
      />

      {/* Right ascending electric-blue wing */}
      <path
        d="M35 16.5L48.5 47.5H41.4L32 23.2L35 16.5Z"
        fill={`url(#${blueId})`}
      />

      {/* Precision vector crossbar */}
      <path
        d="M24.2 38.5L32 33.8L39.8 38.5L37.8 43.2L32 39.8L26.2 43.2L24.2 38.5Z"
        fill={`url(#${silverId})`}
      />

      {/* Apex ascension diamond */}
      <path d="M32 10.5L35.4 15.2L32 19.6L28.6 15.2L32 10.5Z" fill="#6CB8FF" />
    </svg>
  );
}

export function AurevixBrandLockup({
  size = 38,
  showTagline = true,
  className = '',
}: {
  size?: number;
  showTagline?: boolean;
  className?: string;
}) {
  const { t } = useLanguage();

  return (
    <div className={`flex items-center gap-3 ${className}`}>
      <AurevixLogo size={size} className="shrink-0" />
      <div className="min-w-0">
        <p className="font-display text-lg font-bold tracking-tight gradient-text leading-none">
          AUREVIX
        </p>
        {showTagline && (
          <p className="mt-1 text-[10px] font-medium uppercase tracking-[0.18em] text-aurevix-silver/80 leading-none">
            {t.brand_tagline}
          </p>
        )}
      </div>
    </div>
  );
}
