import { useState, useEffect } from 'react';
import { useProfile, useTGUser } from '@/hooks/useProfile';
import { haptic, openTelegramLink } from '@/lib/telegram';
import { useWallet } from '@/hooks/useWallet';
import { useLanguage } from '@/hooks/useLanguage';
import { useSound } from '@/hooks/useSound';
import { useTheme, type ThemeMode } from '@/hooks/useTheme';
import { formatBalance } from '@/lib/format';
import { fetchInvestmentPlans, fetchUserPlans, setNotificationPreference } from '@/lib/api';
import { useLiveCounter } from '@/hooks/useLiveCounter';
import { MintrixLogo } from '@/components/Logo';
import { languages, type LangCode } from '@/lib/i18n';
import {
  User,
  Wallet,
  Bell,
  Moon,
  Sun,
  Monitor,
  Globe,
  Shield,
  Crown,
  ChevronRight,
  Volume2,
  Languages,
  Unlink,
  ArrowLeft,
  Check,
  X,
  Send,
} from 'lucide-react';
import type { Screen } from '@/components/BottomNav';
import { PageShell } from '@/components/PageShell';

type ToggleKind = 'notif' | 'sound' | null;

export function SettingsScreen({ onNavigate, onBack }: { onNavigate: (s: Screen) => void; onBack: () => void }) {
  const { profile, refresh, miningRate } = useProfile();
  const tgUser = useTGUser();
  const { connected, walletAddress, disconnect } = useWallet();
  const { t, lang, setLang } = useLanguage();
  const { enabled: soundEnabled, setEnabled: setSoundEnabled, play } = useSound();
  const { mode: themeMode, setMode: setThemeMode } = useTheme();
  const [showLangPicker, setShowLangPicker] = useState(false);
  const [showThemePicker, setShowThemePicker] = useState(false);
  const [notifEnabled, setNotifEnabled] = useState(profile?.notifications_enabled ?? true);
  const [notifLoading, setNotifLoading] = useState(false);
  const [notifError, setNotifError] = useState<string | null>(null);
  const [activePlanName, setActivePlanName] = useState<string | null>(null);

  useEffect(() => {
    if (profile && notifLoading === false) setNotifEnabled(profile.notifications_enabled);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.id]);

  useEffect(() => {
    let cancelled = false;

    const loadMembershipStatus = async () => {
      if (!profile) {
        setActivePlanName(null);
        return;
      }

      setActivePlanName(null);
      const [userPlans, investmentPlans] = await Promise.all([
        fetchUserPlans(profile.id, profile.tg_id),
        fetchInvestmentPlans(),
      ]);
      if (cancelled) return;

      const activePaidPlan = userPlans.find((userPlan) => {
        const isNotExpired = !userPlan.expires_at || new Date(userPlan.expires_at).getTime() > Date.now();
        const plan = investmentPlans.find((investmentPlan) => investmentPlan.id === userPlan.plan_id);
        return isNotExpired && Boolean(plan && plan.price > 0);
      });
      const activePlan = activePaidPlan
        ? investmentPlans.find((investmentPlan) => investmentPlan.id === activePaidPlan.plan_id)
        : null;
      setActivePlanName(activePlan?.name ?? null);

    };

    void loadMembershipStatus();
    return () => { cancelled = true; };
  }, [profile?.id, profile?.plan_id]);

  const toggleNotifications = async () => {
    if (!profile || !tgUser) return;
    haptic('light');
    play('tap');
    setNotifError(null);
    const newValue = !notifEnabled;
    setNotifEnabled(newValue);
    setNotifLoading(true);
    const { error } = await setNotificationPreference(profile.id, tgUser.id, newValue);
    setNotifLoading(false);
    if (error) {
      setNotifEnabled(!newValue);
      setNotifError(error);
    } else {
      void refresh();
    }
  };

  const toggleSound = () => {
    haptic('light');
    const newValue = !soundEnabled;
    setSoundEnabled(newValue);
    if (newValue) play('tap');
  };

  const displayBalance = useLiveCounter(
    profile?.balance ?? 0,
    miningRate,
    Boolean(connected && profile),
    profile?.last_mine_at,
    true,
  );

  if (!profile) return null;

  const currentLang = languages.find((l) => l.code === lang);

  const themeIcons: Record<ThemeMode, typeof Moon> = { dark: Moon, light: Sun, system: Monitor };
  const themeLabels: Record<ThemeMode, string> = { dark: t.dark_mode, light: t.light_mode, system: t.system_default };
  const ThemeIcon = themeIcons[themeMode];

  const renderToggle = (
    icon: typeof User,
    label: string,
    enabled: boolean,
    onToggle: () => void,
    disabled: boolean,
    index: number,
    isLast: boolean,
    color: string,
  ) => {
    const TIcon = icon;
    return (
    <div
      key={label}
      className={`w-full p-4 flex items-center justify-between transition-colors ${
        !isLast ? 'border-b border-gray-800' : ''
      }`}
    >
      <div className="flex items-center gap-3">
        <TIcon size={18} className={color} />
        <span className="text-sm font-medium text-gray-200">{label}</span>
      </div>
      <button
        onClick={onToggle}
        disabled={disabled}
        className={`relative w-12 h-7 rounded-full transition-colors btn-press flex-shrink-0 ${
          enabled ? 'bg-neon-green border border-neon-green/60' : 'bg-gray-600 border border-gray-500'
        }`}
      >
        <span
          className={`absolute top-0.5 w-5 h-5 rounded-full shadow-md transition-all ${
            enabled ? 'left-[22px] bg-white' : 'left-0.5 bg-white'
          }`}
        />
      </button>
    </div>
    );
  };

  const settingsGroups: { title: string; items: { icon: typeof User; label: string; value?: string; action?: () => void; color?: string; toggleKind?: ToggleKind }[] }[] = [
    {
      title: t.account,
      items: [
        { icon: User, label: t.username, value: profile.username ? `@${profile.username}` : t.not_set },
        { icon: Wallet, label: t.balance, value: `${formatBalance(displayBalance)} MNX` },
        {
          icon: Crown,
          label: t.membership_status,
          value: activePlanName ? t.paid_member : t.free_member,
          color: 'text-neon-cyan',
        },
      ],
    },
    {
      title: t.preferences,
      items: [
        { icon: Bell, label: t.notifications, toggleKind: 'notif', color: 'text-neon-green' },
        { icon: Volume2, label: t.sound_effects, toggleKind: 'sound', color: 'text-neon-cyan' },
        {
          icon: ThemeIcon,
          label: t.appearance,
          value: themeLabels[themeMode],
          action: () => { haptic('light'); play('tap'); setShowThemePicker(true); },
          color: 'text-neon-cyan',
        },
        {
          icon: Globe,
          label: t.language,
          value: `${currentLang?.flag} ${currentLang?.nativeLabel}`,
          action: () => { haptic('light'); play('tap'); setShowLangPicker(true); },
        },
      ],
    },
    {
      title: t.support,
      items: [
        { icon: Languages, label: t.faq, action: () => { haptic('light'); play('tap'); onNavigate('faq'); } },
        { icon: Shield, label: t.contact_support, action: () => { haptic('light'); play('tap'); onNavigate('support'); } },
      ],
    },
  ];

  return (
    <PageShell>
      <div className="flex items-center gap-3 mb-6">
        <button onClick={onBack} className="p-2 rounded-xl glass-card btn-press">
          <ArrowLeft size={20} className="text-neon-cyan" />
        </button>
        <h1 className="text-2xl font-bold gradient-text">{t.settings}</h1>
      </div>

      {/* Profile Card */}
      <div className="glass-card rounded-3xl p-5 mb-6 flex items-center gap-4">
        <div className="w-16 h-16 rounded-full bg-gradient-to-br from-neon-green/20 to-neon-cyan/20 flex items-center justify-center overflow-hidden">
          {profile.photo_url ? (
            <img src={profile.photo_url} alt="avatar" className="w-full h-full object-cover" />
          ) : (
            <span className="text-2xl font-bold text-neon-green">
              {(profile.first_name || 'M')[0].toUpperCase()}
            </span>
          )}
        </div>
        <div className="flex-1">
          <p className="text-lg font-bold text-white">{profile.first_name} {profile.last_name || ''}</p>
          <p className="text-sm text-gray-400">{profile.username ? `@${profile.username}` : `ID: ${tgUser?.id}`}</p>
          <p className="text-xs text-neon-cyan mt-1">{t.member_since} {new Date(profile.created_at).toLocaleDateString()}</p>
        </div>
      </div>

      {/* Wallet Connection */}
      {connected && (
        <div className="glass-card rounded-2xl p-4 mb-6">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 rounded-full bg-neon-green animate-pulse" />
              <p className="text-sm font-medium text-white">{t.wallet_connected}</p>
            </div>
            <p className="text-[10px] text-neon-cyan font-mono">{walletAddress?.slice(0, 8)}...{walletAddress?.slice(-6)}</p>
          </div>
          <button
            onClick={() => { haptic('medium'); play('tap'); disconnect(); }}
            className="w-full py-2.5 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 font-medium text-sm btn-press flex items-center justify-center gap-2"
          >
            <Unlink size={16} /> {t.disconnect_wallet}
          </button>
        </div>
      )}

      {/* Settings Groups */}
      {settingsGroups.map((group) => (
        <div key={group.title} className="mb-6">
          <h2 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2 px-1">{group.title}</h2>
          <div className="glass-card rounded-2xl overflow-hidden">
            {group.items.map((item, i) => {
              if (item.toggleKind === 'notif') {
                return (
                  <div key={item.label}>
                    {renderToggle(item.icon, item.label, notifEnabled, toggleNotifications, notifLoading, i, i === group.items.length - 1, item.color || 'text-neon-green')}
                    {notifError && (
                      <p className="px-4 pb-2 text-[11px] text-red-400">{notifError}</p>
                    )}
                  </div>
                );
              }
              if (item.toggleKind === 'sound') {
                return renderToggle(item.icon, item.label, soundEnabled, toggleSound, false, i, i === group.items.length - 1, item.color || 'text-neon-cyan');
              }
              const Icon = item.icon;
              const rowContent = (
                <>
                  <div className="flex items-center gap-3">
                    <Icon size={18} className={item.color || 'text-gray-400'} />
                    <span className="text-sm font-medium text-gray-200">{item.label}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    {item.value && <span className="text-xs text-gray-500">{item.value}</span>}
                    {item.action && <ChevronRight size={16} className="text-gray-600" />}
                  </div>
                </>
              );
              const rowClassName = `w-full p-4 flex items-center justify-between ${
                item.action ? 'btn-press hover:bg-navy-50/50 transition-colors' : ''
              } ${i !== group.items.length - 1 ? 'border-b border-gray-800' : ''}`;

              return item.action ? (
                <button key={item.label} onClick={item.action} className={rowClassName}>
                  {rowContent}
                </button>
              ) : (
                <div key={item.label} className={rowClassName}>
                  {rowContent}
                </div>
              );
            })}
          </div>
        </div>
      ))}

      {/* Logo footer */}
      <div className="flex flex-col items-center gap-2 mt-8 mb-4">
        <MintrixLogo size={48} />
        <p className="text-sm font-bold gradient-text">Mintrix</p>
        <p className="text-[10px] text-gray-600">{t.version} 1.0.0 - @MintrixOfficial</p>
      </div>

      {/* Official Channel button */}
      <button
        onClick={() => { haptic('light'); play('tap'); openTelegramLink('https://t.me/MintrixOfficial'); }}
        className="w-full py-3 rounded-xl glass-card text-sm font-medium text-gray-300 btn-press flex items-center justify-center gap-2"
      >
        <Send size={16} className="text-neon-green" /> {t.join_channel}
      </button>

      {/* Language Picker Modal */}
      {showLangPicker && (
        <div className="fixed inset-0 z-50 flex items-end justify-center">
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setShowLangPicker(false)}
          />
          <div className="relative w-full max-w-lg bg-navy-200 rounded-t-3xl p-6 animate-slide-up border-t border-gray-700/50">
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-lg font-bold text-white">{t.select_language}</h2>
              <button
                onClick={() => setShowLangPicker(false)}
                className="p-2 rounded-xl glass-card btn-press"
              >
                <X size={18} className="text-gray-400" />
              </button>
            </div>

            <div className="space-y-2">
              {languages.map((l) => {
                const isSelected = lang === l.code;
                return (
                  <button
                    key={l.code}
                    onClick={() => {
                      haptic('medium');
                      play('tap');
                      setLang(l.code as LangCode);
                      setTimeout(() => setShowLangPicker(false), 150);
                    }}
                    className={`w-full flex items-center justify-between p-4 rounded-2xl border transition-all btn-press ${
                      isSelected
                        ? 'bg-neon-green/10 border-neon-green/40'
                        : 'glass-card border-gray-700/30 hover:border-gray-600/50'
                    }`}
                  >
                    <div className="flex items-center gap-4">
                      <span className="text-2xl">{l.flag}</span>
                      <div className="text-left">
                        <p className="text-sm font-semibold text-white">{l.nativeLabel}</p>
                        <p className="text-xs text-gray-500">{l.label}</p>
                      </div>
                    </div>
                    {isSelected && <Check size={18} className="text-neon-green" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Theme Picker Modal */}
      {showThemePicker && (
        <div className="fixed inset-0 z-50 flex items-end justify-center">
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setShowThemePicker(false)}
          />
          <div className="relative w-full max-w-lg bg-navy-200 rounded-t-3xl p-6 animate-slide-up border-t border-gray-700/50">
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-lg font-bold text-white">{t.select_theme}</h2>
              <button
                onClick={() => setShowThemePicker(false)}
                className="p-2 rounded-xl glass-card btn-press"
              >
                <X size={18} className="text-gray-400" />
              </button>
            </div>

            <div className="space-y-2">
              {(['dark', 'light', 'system'] as ThemeMode[]).map((m) => {
                const isSelected = themeMode === m;
                const MIcon = themeIcons[m];
                return (
                  <button
                    key={m}
                    onClick={() => {
                      haptic('medium');
                      play('tap');
                      setThemeMode(m);
                      setTimeout(() => setShowThemePicker(false), 150);
                    }}
                    className={`w-full flex items-center justify-between p-4 rounded-2xl border transition-all btn-press ${
                      isSelected
                        ? 'bg-neon-cyan/10 border-neon-cyan/40'
                        : 'glass-card border-gray-700/30 hover:border-gray-600/50'
                    }`}
                  >
                    <div className="flex items-center gap-4">
                      <MIcon size={20} className={isSelected ? 'text-neon-cyan' : 'text-gray-400'} />
                      <p className="text-sm font-semibold text-white">{themeLabels[m]}</p>
                    </div>
                    {isSelected && <Check size={18} className="text-neon-cyan" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </PageShell>
  );
}
