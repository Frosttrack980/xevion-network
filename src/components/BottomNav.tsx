import { Compass, Cpu, Wallet, Gamepad2, Network } from 'lucide-react';
import { haptic } from '@/lib/telegram';
import { useLanguage } from '@/hooks/useLanguage';
import { useSound } from '@/hooks/useSound';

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
  const { t } = useLanguage();
  const { play } = useSound();

  const navItems: { screen: Screen; label: string; icon: typeof Compass }[] = [
    { screen: 'dashboard', label: t.nav_home, icon: Compass },
    { screen: 'mining', label: t.nav_mine, icon: Cpu },
    { screen: 'earnings', label: t.nav_earn, icon: Wallet },
    { screen: 'tasks', label: t.nav_tasks, icon: Gamepad2 },
    { screen: 'referrals', label: t.nav_friends, icon: Network },
  ];

  return (
    <nav
      aria-label="Primary"
      className="w-full shrink-0 bg-[var(--xvn-surface)]/95 backdrop-blur-xl border-t xvn-hairline-border pb-[env(safe-area-inset-bottom)]"
    >
      <div className="grid grid-cols-5 px-1.5 max-w-lg mx-auto">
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
              className={`relative min-h-[54px] min-w-0 w-full flex flex-col items-center justify-center gap-1 px-1 py-2 transition-colors duration-150 btn-press ${
                active
                  ? 'text-xvn-volt'
                  : 'text-gray-500 hover:text-gray-300'
              }`}
            >
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 left-3 right-3 h-[2px] bg-xvn-teal"
                />
              )}
              <div className={`flex items-center justify-center w-8 h-6 rounded-md transition-colors ${active ? 'bg-xvn-teal/15' : ''}`}>
                <Icon
                  size={17}
                  strokeWidth={active ? 2.2 : 1.75}
                  className={active ? 'text-xvn-teal shrink-0' : 'shrink-0'}
                />
              </div>
              <span className={`max-w-full truncate text-[10px] tracking-tight ${active ? 'font-bold text-xvn-volt' : 'font-medium'}`}>
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
