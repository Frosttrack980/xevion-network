export function AvxMark({ size = 24, className = '' }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <polygon
        points="10,2 22,2 30,10 30,22 22,30 10,30 2,22 2,10"
        fill="#0F141D"
        stroke="#2DD4BF"
        strokeWidth="1.75"
      />
      <path d="M9 9.5H13.4L23 22.5H18.6L9 9.5Z" fill="#E2E8F0" />
      <path d="M23 9.5H18.6L15.7 13.6L17.9 16.5L23 9.5Z" fill="#14B8A6" />
      <path d="M9 22.5H13.4L16.3 18.4L14.1 15.5L9 22.5Z" fill="#2DD4BF" />
    </svg>
  );
}

export function TonMark({ size = 24, className = '' }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <circle cx="16" cy="16" r="14" fill="#0B2239" stroke="#38BDF8" strokeWidth="1.75" />
      <path
        d="M10.4 10.5H21.6C22.45 10.5 22.97 11.43 22.53 12.16L16.75 21.85C16.4 22.43 15.6 22.43 15.25 21.85L9.47 12.16C9.03 11.43 9.55 10.5 10.4 10.5Z"
        stroke="#7DD3FC"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <path d="M16 10.6V22" stroke="#38BDF8" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function AssetBadge({
  asset,
  size = 22,
  showLabel = true,
  className = '',
}: {
  asset: 'AVX' | 'TON';
  size?: number;
  showLabel?: boolean;
  className?: string;
}) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      {asset === 'AVX' ? <AvxMark size={size} className="shrink-0" /> : <TonMark size={size} className="shrink-0" />}
      {showLabel && <span className="font-mono font-bold tracking-tight">{asset}</span>}
    </span>
  );
}
