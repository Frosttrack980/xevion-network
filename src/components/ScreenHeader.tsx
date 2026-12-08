import type { ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import { haptic } from '@/lib/telegram';
import { useSound } from '@/hooks/useSound';
import { useLanguage } from '@/hooks/useLanguage';

interface ScreenHeaderProps {
  title: string;
  subtitle?: string;
  kicker?: string;
  onBack?: () => void;
  rightSlot?: ReactNode;
  metaStrip?: ReactNode;
}

export function ScreenHeader({ title, subtitle, kicker, onBack, rightSlot, metaStrip }: ScreenHeaderProps) {
  const { play } = useSound();
  const { t } = useLanguage();

  return (
    <header className="mb-6 pb-4 border-b xvn-hairline-border space-y-3 xvn-reveal">
      <div className="flex flex-wrap sm:flex-nowrap items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-[min(100%,210px)] flex-1">
          {onBack && (
            <button
              type="button"
              onClick={() => {
                haptic('light');
                play('tap');
                onBack();
              }}
              aria-label={t.back}
              className="group min-w-[44px] min-h-[44px] -ml-1 flex items-center justify-center rounded-xl border xvn-hairline-border bg-[var(--xvn-surface)] hover:border-xvn-teal/45 transition-colors btn-press shrink-0"
            >
              <ArrowLeft size={18} className="text-xvn-volt transition-transform duration-150 group-hover:-translate-x-0.5" />
            </button>
          )}
          <div className="min-w-0 flex-1 pt-0.5">
            {kicker && (
              <p className="text-[11px] font-semibold tracking-wide text-xvn-volt mb-1 truncate">
                {kicker}
              </p>
            )}
            <h1 className="font-display text-2xl sm:text-[1.85rem] font-extrabold leading-tight tracking-tight text-white break-words">
              {title}
            </h1>
            {subtitle && (
              <p className="mt-1 text-xs sm:text-[13px] text-gray-400 leading-relaxed break-words max-w-2xl">
                {subtitle}
              </p>
            )}
          </div>
        </div>
        {rightSlot && <div className="max-w-full shrink-0 pt-0.5 xvn-stagger-1">{rightSlot}</div>}
      </div>
      {metaStrip && <div className="pt-1 xvn-stagger-2">{metaStrip}</div>}
    </header>
  );
}
