import { Compass, Cpu, Wallet, Sparkles, Users } from 'lucide-react';
import { haptic } from '@/lib/telegram';
import { useLanguage } from '@/hooks/useLanguage';
import { useSound } from '@/hooks/useSound';
import { getXevionCopy } from '@/lib/xevionCopy';

export type Screen =
  | 'dashboard'
  | 'mining'
  | 'earnings'
  | 'tasks'
  | 'referrals'
  | 'rewards'
  | 'spin'
  | 'deposit'
  | 'withdraw'
  | 'swap'
  | 'settings'
  | 'notifications'
  | 'faq'
  | 'support';

export function BottomNav({
  current,
  onNavigate,
}: {
  current: Screen;
  onNavigate: (s: Screen) => void;
}) {
  const { t, lang } = useLanguage();
  const { play } = useSound();
  const copy = getXevionCopy(lang);

  const navItems: { screen: Screen; label: string; icon: typeof Compass }[] = [
    { screen: 'dashboard', label: t.nav_home, icon: Compass },
    { screen: 'mining', label: t.nav_mine, icon: Cpu },
    { screen: 'earnings', label: t.nav_earn, icon: Wallet },
    { screen: 'tasks', label: t.nav_tasks, icon: Sparkles },
    { screen: 'referrals', label: t.nav_friends, icon: Users },
  ];

  return (
    <nav
      aria-label={copy.cmd_quick_hub}
      className="w-full shrink-0 bg-[var(--xvn-surface)]/95 backdrop-blur-xl border-t xvn-hairline-border pb-[env(safe-area-inset-bottom)]"
    >
      <div className="grid grid-cols-5 px-1 max-w-lg mx-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = current === item.screen;
          return (
            <button
              key={item.screen}
              type="button"
              onClick={() => {
                haptic('light');
                play('tap');
                onNavigate(item.screen);
              }}
              aria-current={active ? 'page' : undefined}
              className={`relative min-h-[58px] min-w-0 w-full flex flex-col items-center justify-center gap-1 px-1 py-2 transition-colors duration-150 btn-press ${
                active
                  ? 'text-xvn-volt'
                  : 'text-gray-400 hover:text-gray-200'
              }`}
            >
              {active && (
                <>
                  <span
                    aria-hidden="true"
                    className="absolute top-0 left-1/2 w-9 h-[3px] rounded-b-full bg-xvn-volt xvn-nav-bar-in"
                  />
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-1.5 inset-y-1.5 rounded-xl bg-xvn-teal/12 border border-xvn-teal/25 xvn-pop-in pointer-events-none"
                  />
                </>
              )}
              <Icon
                size={19}
                strokeWidth={active ? 2.25 : 1.75}
                className={`relative shrink-0 transition-transform duration-150 ${active ? 'text-xvn-volt xvn-nav-icon-pop' : ''}`}
              />
              <span className={`relative max-w-full truncate text-[10.5px] leading-none tracking-tight transition-colors duration-150 ${active ? 'font-bold text-xvn-volt' : 'font-medium'}`}>
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
