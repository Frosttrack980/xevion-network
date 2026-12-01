import { LayoutDashboard, Pickaxe, Wallet, Gift, Users, Bell, HelpCircle, HeadphonesIcon, Settings } from 'lucide-react';
import { haptic } from '@/lib/telegram';
import { useLanguage } from '@/hooks/useLanguage';
import { useSound } from '@/hooks/useSound';
import { AurevixBrandLockup } from '@/components/Logo';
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
        className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-sm font-medium transition-all duration-150 ${
          active
            ? 'bg-aurevix-electric/15 text-aurevix-sky shadow-[inset_3px_0_0_0_#2589E8]'
            : 'text-gray-400 hover:bg-white/5 hover:text-gray-200'
        }`}
      >
        <Icon size={18} className={active ? 'text-aurevix-electric' : ''} />
        <span>{item.label}</span>
      </button>
    );
  };

  return (
    <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 flex-col border-r border-aurevix-silver/15 bg-navy-200/95 backdrop-blur-xl lg:flex">
      <div className="px-6 pb-6 pt-7">
        <AurevixBrandLockup size={40} showTagline />
      </div>

      <nav className="flex flex-1 flex-col gap-1 overflow-y-auto px-4 no-scrollbar" aria-label="Main">
        {mainItems.map(renderItem)}
        <div className="my-3 border-t border-aurevix-silver/10" />
        {secondaryItems.map(renderItem)}
      </nav>
    </aside>
  );
}
