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
    <nav className="w-full shrink-0 bg-navy-200/95 backdrop-blur-xl border-t border-neon-green/20 pb-[env(safe-area-inset-bottom)]">
      <div className="flex items-center justify-around px-2 py-2 max-w-lg mx-auto">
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
              className={`flex flex-col items-center gap-1 px-3 py-1.5 rounded-xl transition-all btn-press ${
                active
                  ? 'text-neon-green'
                  : 'text-gray-500 hover:text-gray-300'
              }`}
            >
              <Icon
                size={22}
                className={active ? 'drop-shadow-[0_0_8px_rgba(0,255,157,0.6)]' : ''}
              />
              <span className={`text-[10px] font-medium ${active ? 'glow-green' : ''}`}>
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
