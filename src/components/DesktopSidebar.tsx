import { LayoutDashboard, Pickaxe, Wallet, Gift, Users, Bell, HelpCircle, HeadphonesIcon, Settings } from 'lucide-react';
import { haptic } from '@/lib/telegram';
import { useLanguage } from '@/hooks/useLanguage';
import { useSound } from '@/hooks/useSound';
import { MintrixLogo } from '@/components/Logo';
import type { Screen } from '@/components/BottomNav';

type SidebarItem = { screen: Screen; label: string; icon: typeof LayoutDashboard };

export function DesktopSidebar({
  current,
  onNavigate,
}: {
  current: Screen;
  onNavigate: (s: Screen) => void;
}) {
  const { t } = useLanguage();
  const { play } = useSound();

  const mainItems: SidebarItem[] = [
    { screen: 'dashboard', label: t.nav_home, icon: LayoutDashboard },
    { screen: 'mining', label: t.nav_mine, icon: Pickaxe },
    { screen: 'earnings', label: t.nav_earn, icon: Wallet },
    { screen: 'tasks', label: t.nav_tasks, icon: Gift },
    { screen: 'referrals', label: t.nav_friends, icon: Users },
  ];

  const secondaryItems: SidebarItem[] = [
    { screen: 'notifications', label: t.notifications, icon: Bell },
    { screen: 'support', label: t.support, icon: HeadphonesIcon },
    { screen: 'faq', label: t.faq, icon: HelpCircle },
    { screen: 'settings', label: t.settings, icon: Settings },
  ];

  const renderItem = (item: SidebarItem) => {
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
        className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium transition-all duration-200 ${
          active
            ? 'bg-neon-green/10 text-neon-green shadow-[inset_3px_0_0_0_rgba(0,255,157,0.8)]'
            : 'text-gray-400 hover:bg-white/5 hover:text-gray-200'
        }`}
      >
        <Icon size={18} className={active ? 'drop-shadow-[0_0_8px_rgba(0,255,157,0.6)]' : ''} />
        <span>{item.label}</span>
      </button>
    );
  };

  return (
    <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 flex-col border-r border-neon-green/15 bg-navy-200/95 backdrop-blur-xl lg:flex">
      <div className="flex items-center gap-3 px-6 pb-6 pt-7">
        <MintrixLogo size={40} />
        <div>
          <p className="text-lg font-bold gradient-text">Mintrix</p>
          <p className="text-[11px] text-gray-500">Mine. Earn. Grow.</p>
        </div>
      </div>

      <nav className="flex flex-1 flex-col gap-1 overflow-y-auto px-4 no-scrollbar" aria-label="Main">
        {mainItems.map(renderItem)}
        <div className="my-3 border-t border-white/5" />
        {secondaryItems.map(renderItem)}
      </nav>
    </aside>
  );
}
