import type { CSSProperties } from 'react';

interface KineticBurstProps {
  active: boolean;
  tone?: 'teal' | 'gold' | 'emerald';
  size?: number;
  className?: string;
}

const SHARDS: { angle: number; dist: number; size: number; delay: number; diamond?: boolean }[] = [
  { angle: -90, dist: 56, size: 7, delay: 0, diamond: true },
  { angle: -56, dist: 64, size: 5, delay: 30 },
  { angle: -25, dist: 54, size: 6, delay: 15, diamond: true },
  { angle: 8, dist: 62, size: 5, delay: 45 },
  { angle: 38, dist: 58, size: 7, delay: 20, diamond: true },
  { angle: 72, dist: 60, size: 5, delay: 50 },
  { angle: 108, dist: 56, size: 6, delay: 25, diamond: true },
  { angle: 142, dist: 64, size: 5, delay: 40 },
  { angle: 174, dist: 54, size: 7, delay: 10, diamond: true },
  { angle: -154, dist: 62, size: 5, delay: 55 },
  { angle: -124, dist: 58, size: 6, delay: 30, diamond: true },
  { angle: -104, dist: 42, size: 4, delay: 65 },
];

const TONE_PALETTE = {
  teal: ['#5EEAD4', '#2DD4BF', '#A7F3D0', '#F8FAFC'],
  gold: ['#FDE68A', '#F59E0B', '#5EEAD4', '#FEF3C7'],
  emerald: ['#6EE7B7', '#10B981', '#5EEAD4', '#ECFDF5'],
} as const;

/**
 * GPU-composited radial shockwave + geometric diamond shard burst for reward collection,
 * wheel wins, deposit confirmations, and milestone claims.
 */
export function KineticBurst({ active, tone = 'teal', size = 128, className = '' }: KineticBurstProps) {
  if (!active) return null;
  const colors = TONE_PALETTE[tone];
  const ringBorder =
    tone === 'gold'
      ? 'border-amber-300/70'
      : tone === 'emerald'
      ? 'border-emerald-400/70'
      : 'border-xvn-volt/75';

  return (
    <div
      className={`pointer-events-none absolute inset-0 flex items-center justify-center overflow-visible ${className}`}
      aria-hidden="true"
    >
      {/* Primary circular shockwave */}
      <span
        style={{ width: size * 0.72, height: size * 0.72 }}
        className={`absolute rounded-full border-2 ${ringBorder} xvn-shockwave`}
      />
      {/* Secondary staggered shockwave */}
      <span
        style={{ width: size * 0.54, height: size * 0.54, animationDelay: '90ms' }}
        className={`absolute rounded-full border ${ringBorder} xvn-shockwave`}
      />

      {/* Geometric particles */}
      {SHARDS.map((shard, index) => {
        const rad = (shard.angle * Math.PI) / 180;
        const tx = Math.round(Math.cos(rad) * shard.dist);
        const ty = Math.round(Math.sin(rad) * shard.dist);
        const style = {
          '--tx': `${tx}px`,
          '--ty': `${ty}px`,
          '--rot': `${shard.angle + 180}deg`,
          '--delay': `${shard.delay}ms`,
          width: `${shard.size}px`,
          height: `${shard.size}px`,
          backgroundColor: colors[index % colors.length],
          borderRadius: shard.diamond ? '2px' : '9999px',
        } as CSSProperties;

        return (
          <span
            key={index}
            style={style}
            className="absolute left-1/2 top-1/2 xvn-particle-shard"
          />
        );
      })}
    </div>
  );
}

/**
 * Crisp animated SVG checkmark stroke draw with subtle completion halo.
 */
export function AnimatedCheck({
  size = 24,
  className = 'text-emerald-400',
  strokeWidth = 2.8,
}: {
  size?: number;
  className?: string;
  strokeWidth?: number;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 28 28"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M6.5 14.5L11.5 19.5L21.5 9.5"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="xvn-check-path"
      />
    </svg>
  );
}
