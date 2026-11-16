import { useId } from 'react';

type IconProps = { size?: number; className?: string };

export function MintrixLogo({ size = 40, className = '' }: IconProps) {
  const gradientId = useId().replace(/:/g, '');

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      className={className}
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="48" y2="48">
          <stop offset="0%" stopColor="#00ff9d" />
          <stop offset="100%" stopColor="#00e5ff" />
        </linearGradient>
      </defs>
      <rect x="4" y="4" width="40" height="40" rx="12" fill="var(--logo-bg)" stroke={`url(#${gradientId})`} strokeWidth="2" />
      <path
        d="M16 32V16l8 8 8-8v16"
        stroke={`url(#${gradientId})`}
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="24" cy="24" r="3" fill={`url(#${gradientId})`} />
    </svg>
  );
}
