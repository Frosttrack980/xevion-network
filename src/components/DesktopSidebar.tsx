import {
  Compass,
  Cpu,
  Wallet,
  Gamepad2,
  Network,
  Flame,
  Disc3,
  ArrowDownLeft,
  ArrowRightLeft,
  ArrowUpRight,
  Bell,
  HelpCircle,
  HeadphonesIcon,
  Settings,
  ChevronRight,
} from 'lucide-react';
import { haptic } from '@/lib/telegram';
import { useLanguage } from '@/hooks/useLanguage';
import { useSound } from '@/hooks/useSound';
import { XevionBrandLockup } from '@/components/Logo';
import { getXevionCopy } from '@/lib/xevionCopy';
import { getBotHandle } from '@/lib/config';
import type { Screen } from '@/components/BottomNav';

type SidebarItem = { screen: Screen; label: string; icon: typeof Compass };

export function DesktopSidebar({
  current,
  onNavigate,
}: {
  current: Screen;
  onNavigate: (s: Screen) => void;
}) {
  const { t, lang } = useLanguage();
  const { play } = useSound();
  const copy = getXevionCopy(lang);

  const ecosystemItems: SidebarItem[] = [
    { screen: 'dashboard', label: t.nav_home, icon: Compass },
    { screen: 'mining', label: copy.node_title, icon: Cpu },
    { screen: 'earnings', label: copy.vault_title, icon: Wallet },
    { screen: 'tasks', label: copy.arena_title, icon: Gamepad2 },
    { screen: 'referrals', label: copy.network_title, icon: Network },
  ];

  const arenaItems: SidebarItem[] = [
    { screen: 'rewards', label: copy.arena_daily_checkin, icon: Flame },
    { screen: 'spin', label: copy.arena_pulse_wheel, icon: Disc3 },
  ];

  const treasuryItems: SidebarItem[] = [
    { screen: 'deposit', label: copy.vault_fund, icon: ArrowDownLeft },
    { screen: 'swap', label: copy.vault_convert, icon: ArrowRightLeft },
    { screen: 'withdraw', label: copy.vault_transfer, icon: ArrowUpRight },
  ];

  const utilityItems: SidebarItem[] = [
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
        type="button"
        onClick={() => {
          haptic('light');
          play('tap');
          onNavigate(item.screen);
        }}
        aria-current={active ? 'page' : undefined}
        className={`flex min-h-[44px] w-full items-center justify-between gap-3 rounded-xl px-3.5 py-2 text-left text-[13px] font-medium whitespace-nowrap shrink-0 transition-colors duration-150 ${
          active
            ? 'bg-xvn-teal/15 text-xvn-volt font-semibold border border-xvn-teal/25'
            : 'text-gray-400 hover:bg-white/[0.04] hover:text-gray-200 border border-transparent'
        }`}
      >
        <span className="flex items-center gap-3 min-w-0">
          <Icon size={17} strokeWidth={active ? 2.2 : 1.75} className={active ? 'text-xvn-teal shrink-0' : 'shrink-0'} />
          <span className="truncate">{item.label}</span>
        </span>
        {active && (
          <ChevronRight size={14} className="text-xvn-volt shrink-0" />
        )}
      </button>
    );
  };

  return (
    <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 flex-col border-r xvn-hairline-border bg-navy-300/95 backdrop-blur-xl lg:flex">
      <div className="px-6 pb-5 pt-7 border-b xvn-hairline-border">
        <XevionBrandLockup size={40} showTagline />
      </div>

      <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto px-3.5 py-5 no-scrollbar" aria-label="Main">
        <p className="px-3.5 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-gray-500">
          {copy.cmd_quick_hub}
        </p>
        {ecosystemItems.map(renderItem)}

        <div className="my-3.5 border-t xvn-hairline-border" />
        <p className="px-3.5 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-gray-500">
          {copy.arena_title}
        </p>
        {arenaItems.map(renderItem)}

        <div className="my-3.5 border-t xvn-hairline-border" />
        <p className="px-3.5 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-gray-500">
          {copy.vault_title}
        </p>
        {treasuryItems.map(renderItem)}

        <div className="my-3.5 border-t xvn-hairline-border" />
        {utilityItems.map(renderItem)}
      </nav>

      <div className="px-5 py-3.5 border-t xvn-hairline-border text-[11px] font-mono text-gray-500">
        {getBotHandle()}
      </div>
    </aside>
  );
}
