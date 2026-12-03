import { LayoutDashboard, Pickaxe, Wallet, Gift, Users } from 'lucide-react';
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

  const navItems: { screen: Screen; label: string; icon: typeof LayoutDashboard }[] = [
    { screen: 'dashboard', label: t.nav_home, icon: LayoutDashboard },
    { screen: 'mining', label: t.nav_mine, icon: Pickaxe },
    { screen: 'earnings', label: t.nav_earn, icon: Wallet },
    { screen: 'tasks', label: t.nav_tasks, icon: Gift },
    { screen: 'referrals', label: t.nav_friends, icon: Users },
  ];

  return (
    <nav className="w-full shrink-0 bg-navy-200/95 backdrop-blur-xl border-t border-aurevix-silver/15 pb-[env(safe-area-inset-bottom)]">
      <div className="grid grid-cols-5 gap-1 px-1.5 py-2 max-w-lg mx-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = current === item.screen;
          return (
            <button
              key={item.screen}
              onClick={() => {
                haptic('light');
                play('tap');
                onNavigate(item.screen);
              }}
              aria-current={active ? 'page' : undefined}
              className={`relative min-w-0 w-full flex flex-col items-center gap-1 px-1 py-1.5 rounded-xl transition-all duration-150 btn-press ${
                active
                  ? 'text-aurevix-electric bg-aurevix-electric/10'
                  : 'text-gray-500 hover:text-aurevix-silver'
              }`}
            >
              <Icon
                size={21}
                className={active ? 'text-aurevix-electric shrink-0' : 'shrink-0'}
              />
              <span className={`max-w-full truncate text-[10px] font-semibold tracking-tight ${active ? 'text-aurevix-sky' : ''}`}>
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
