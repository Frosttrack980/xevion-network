import {
  Compass,
  Cpu,
  Wallet,
  Sparkles,
  Users,
  Flame,
  Disc3,
  ArrowDownLeft,
  ArrowRightLeft,
  ArrowUpRight,
  Bell,
  HelpCircle,
  HeadphonesIcon,
  Settings,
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
    { screen: 'tasks', label: copy.arena_title, icon: Sparkles },
    { screen: 'referrals', label: copy.network_title, icon: Users },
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
        className={`group relative flex min-h-[38px] w-full items-center gap-3 rounded-lg px-3 py-1.5 text-left text-[13px] whitespace-nowrap shrink-0 transition-all duration-150 btn-press ${
          active
            ? 'bg-xvn-teal/12 text-xvn-volt font-semibold'
            : 'text-gray-400 font-medium hover:bg-[var(--xvn-surface-inset)] hover:text-gray-200'
        }`}
      >
        {active && (
          <span
            aria-hidden="true"
            className="absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-r bg-xvn-teal xvn-sidebar-rail-in"
          />
        )}
        <Icon
          size={16}
          strokeWidth={active ? 2.15 : 1.75}
          className={`shrink-0 transition-transform duration-200 ${
            active ? 'text-xvn-teal xvn-nav-icon-pop' : 'group-hover:translate-x-1'
          }`}
        />
        <span className="truncate">{item.label}</span>
      </button>
    );
  };

  const renderGroup = (title: string | null, items: SidebarItem[]) => (
    <div className="space-y-0.5">
      {title && (
        <p className="px-3 pb-1 pt-0.5 text-[11px] font-semibold tracking-wide text-gray-500">
          {title}
        </p>
      )}
      {items.map(renderItem)}
    </div>
  );

  return (
    <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 flex-col border-r xvn-hairline-border bg-[var(--xvn-bg)] lg:flex">
      <div className="px-5 py-4 border-b xvn-hairline-border">
        <XevionBrandLockup size={36} showTagline animated />
      </div>

      <nav className="flex flex-1 flex-col gap-3 overflow-y-auto px-3 py-3.5 no-scrollbar" aria-label={copy.cmd_quick_hub}>
        {renderGroup(copy.cmd_quick_hub, ecosystemItems)}
        <div className="border-t xvn-hairline-border pt-2.5">
          {renderGroup(copy.arena_title, arenaItems)}
        </div>
        <div className="border-t xvn-hairline-border pt-2.5">
          {renderGroup(copy.vault_title, treasuryItems)}
        </div>
        <div className="border-t xvn-hairline-border pt-2.5">
          {renderGroup(null, utilityItems)}
        </div>
      </nav>

      <div className="px-4 py-3 border-t xvn-hairline-border flex items-center justify-between gap-2 text-[11px] text-gray-500">
        <span className="truncate font-mono">{getBotHandle()}</span>
      </div>
    </aside>
  );
}
