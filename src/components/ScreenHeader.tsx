import type { ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import { haptic } from '@/lib/telegram';
import { useSound } from '@/hooks/useSound';

interface ScreenHeaderProps {
  title: string;
  subtitle?: string;
  kicker?: string;
  onBack?: () => void;
  rightSlot?: ReactNode;
}

export function ScreenHeader({ title, subtitle, kicker, onBack, rightSlot }: ScreenHeaderProps) {
  const { play } = useSound();

  return (
    <header className="mb-6 pb-4 border-b xvn-hairline-border flex items-end justify-between gap-3">
      <div className="flex items-start gap-3 min-w-0 flex-1">
        {onBack && (
          <button
            type="button"
            onClick={() => {
              haptic('light');
              play('tap');
              onBack();
            }}
            aria-label="Back"
            className="min-w-[44px] min-h-[44px] -ml-2 flex items-center justify-center rounded-xl hover:bg-aurevix-electric/10 transition-colors btn-press shrink-0"
          >
            <ArrowLeft size={20} className="text-aurevix-sky" />
          </button>
        )}
        <div className="min-w-0 flex-1">
          {kicker && (
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-aurevix-sky mb-1 truncate">
              {kicker}
            </p>
          )}
          <h1 className="font-display text-2xl sm:text-[1.75rem] font-extrabold leading-tight tracking-tight gradient-text break-words">
            {title}
          </h1>
          {subtitle && (
            <p className="mt-1 text-xs text-gray-400 leading-relaxed break-words">
              {subtitle}
            </p>
          )}
        </div>
      </div>
      {rightSlot && <div className="shrink-0 pb-0.5">{rightSlot}</div>}
    </header>
  );
}
