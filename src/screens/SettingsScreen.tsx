import { useState, useEffect } from 'react';
import { useProfile, useTGUser } from '@/hooks/useProfile';
import { haptic, openTelegramLink } from '@/lib/telegram';
import { useWallet } from '@/hooks/useWallet';
import { useLanguage } from '@/hooks/useLanguage';
import { useSound } from '@/hooks/useSound';
import { useTheme, type ThemeMode } from '@/hooks/useTheme';
import { formatBalance, getLocaleTag } from '@/lib/format';
import { translateApiError } from '@/lib/localizeDynamic';
import { fetchInvestmentPlans, fetchInvestmentPlanById, fetchUserPlans, setNotificationPreference } from '@/lib/api';
import { useLiveCounter } from '@/hooks/useLiveCounter';
import { XevionLogo } from '@/components/Logo';
import { getOfficialChannelHandle, getOfficialChannelUrl } from '@/lib/config';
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
  HelpCircle,
  Unlink,
  Check,
  X,
  Send,
} from 'lucide-react';
import type { Screen } from '@/components/BottomNav';
import { PageShell } from '@/components/PageShell';
import { ScreenHeader } from '@/components/ScreenHeader';
import { getXevionCopy } from '@/lib/xevionCopy';

type ToggleKind = 'notif' | 'sound' | null;

export function SettingsScreen({ onNavigate, onBack }: { onNavigate: (s: Screen) => void; onBack: () => void }) {
  const { profile, refresh, miningRate } = useProfile();
  const tgUser = useTGUser();
  const { connected, walletAddress, disconnect } = useWallet();
  const { t, lang, setLang } = useLanguage();
  const { enabled: soundEnabled, setEnabled: setSoundEnabled, play } = useSound();
  const { mode: themeMode, setMode: setThemeMode } = useTheme();
  const copy = getXevionCopy(lang);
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
        fetchInvestmentPlans(true),
      ]);
      if (cancelled) return;

      const activePaidPlan =
        userPlans.find((userPlan) => {
          const isNotExpired = !userPlan.expires_at || new Date(userPlan.expires_at).getTime() > Date.now();
          const plan = investmentPlans.find((investmentPlan) => investmentPlan.id === userPlan.plan_id);
          return userPlan.plan_id === profile.plan_id && isNotExpired && (plan ? plan.price > 0 : userPlan.amount_paid > 0);
        })
        ?? userPlans.find((userPlan) => {
          const isNotExpired = !userPlan.expires_at || new Date(userPlan.expires_at).getTime() > Date.now();
          const plan = investmentPlans.find((investmentPlan) => investmentPlan.id === userPlan.plan_id);
          return isNotExpired && (plan ? plan.price > 0 : userPlan.amount_paid > 0);
        });
      let activePlan = activePaidPlan
        ? investmentPlans.find((investmentPlan) => investmentPlan.id === activePaidPlan.plan_id)
        : null;
      if (!activePlan && activePaidPlan?.plan_id) {
        const fallbackRes = await fetchInvestmentPlanById(activePaidPlan.plan_id, true);
        if (cancelled) return;
        activePlan = fallbackRes.data;
      }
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
      setNotifError(translateApiError(error, t));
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
  const officialChannelUrl = getOfficialChannelUrl();
  const officialChannelHandle = getOfficialChannelHandle();

  const themeIcons: Record<ThemeMode, typeof Moon> = { dark: Moon, light: Sun, system: Monitor };
  const themeLabels: Record<ThemeMode, string> = { dark: t.dark_mode, light: t.light_mode, system: t.system_default };
  const ThemeIcon = themeIcons[themeMode];

  const renderToggle = (
    icon: typeof User,
    label: string,
    enabled: boolean,
    onToggle: () => void,
    disabled: boolean,
    color: string,
  ) => {
    const TIcon = icon;
    return (
      <div
        key={label}
        className="w-full py-3.5 flex items-center justify-between gap-3 transition-colors"
      >
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <TIcon size={17} className={`${color} shrink-0`} />
          <span className="text-sm font-medium text-gray-200 break-words">{label}</span>
        </div>
        <button
          type="button"
          onClick={onToggle}
          disabled={disabled}
          className={`relative w-12 h-7 rounded-full transition-colors btn-press flex-shrink-0 ${
            enabled ? 'bg-aurevix-electric border border-aurevix-sky/60' : 'bg-gray-600 border border-gray-500'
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
        { icon: Wallet, label: t.balance, value: `${formatBalance(displayBalance)} AVX` },
        {
          icon: Crown,
          label: t.membership_status,
          value: activePlanName ? t.paid_member : t.free_member,
          color: 'text-aurevix-sky',
        },
      ],
    },
    {
      title: t.preferences,
      items: [
        { icon: Bell, label: t.notifications, toggleKind: 'notif', color: 'text-aurevix-electric' },
        { icon: Volume2, label: t.sound_effects, toggleKind: 'sound', color: 'text-aurevix-sky' },
        {
          icon: ThemeIcon,
          label: t.appearance,
          value: themeLabels[themeMode],
          action: () => { haptic('light'); play('tap'); setShowThemePicker(true); },
          color: 'text-aurevix-sky',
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
        { icon: HelpCircle, label: t.faq, action: () => { haptic('light'); play('tap'); onNavigate('faq'); } },
        { icon: Shield, label: t.contact_support, action: () => { haptic('light'); play('tap'); onNavigate('support'); } },
      ],
    },
  ];

  return (
    <PageShell>
      <ScreenHeader
        kicker={copy.settings_node_identity}
        title={t.settings}
        subtitle={copy.settings_hub_desc}
        onBack={onBack}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Operator Identity Dossier + Wallet Custody + Channel */}
        <aside className="lg:col-span-5 space-y-5 min-w-0">
          <div className="xvn-stage-spotlight rounded-3xl border xvn-hairline-border p-5 flex items-center gap-4">
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-aurevix-deep to-aurevix-midnight border border-aurevix-electric/40 flex items-center justify-center overflow-hidden shrink-0">
              {profile.photo_url ? (
                <img src={profile.photo_url} alt="avatar" className="w-full h-full object-cover" />
              ) : (
                <span className="font-display text-2xl font-bold text-on-accent">
                  {(profile.first_name || 'X')[0].toUpperCase()}
                </span>
              )}
            </div>
            <div className="flex-1 min-w-0">
              <p className="font-display text-lg font-bold text-white truncate">{profile.first_name} {profile.last_name || ''}</p>
              <p className="text-sm text-gray-400 truncate">{profile.username ? `@${profile.username}` : `ID: ${tgUser?.id}`}</p>
              <p className="text-xs text-aurevix-sky mt-1">{t.member_since} {new Date(profile.created_at).toLocaleDateString(getLocaleTag(lang))}</p>
            </div>
          </div>

          {connected && (
            <div className="rounded-3xl border xvn-hairline-border p-5 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Wallet size={14} className="text-emerald-400 shrink-0" />
                  <p className="text-sm font-medium text-white">{t.wallet_connected}</p>
                </div>
                <p className="text-[11px] text-aurevix-sky font-mono mt-0.5">{walletAddress?.slice(0, 8)}...{walletAddress?.slice(-6)}</p>
              </div>
              <button
                type="button"
                onClick={() => { haptic('medium'); play('tap'); disconnect(); }}
                className="min-h-[40px] px-3 py-1.5 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 font-medium text-xs btn-press flex items-center gap-1.5"
              >
                <Unlink size={14} /> {t.disconnect_wallet}
              </button>
            </div>
          )}

          <div className="rounded-3xl border xvn-hairline-border p-5 flex flex-col items-center gap-1.5 text-center">
            <XevionLogo size={46} />
            <p className="font-display text-sm font-bold gradient-text mt-1">XEVION</p>
            <p className="text-[10px] uppercase tracking-[0.16em] text-aurevix-silver/70">{t.brand_tagline}</p>
            <p className="text-[10px] text-gray-600 mb-3">{t.version} 1.0.0 · {officialChannelHandle}</p>
            <button
              type="button"
              onClick={() => {
                if (!officialChannelUrl) return;
                haptic('light');
                play('tap');
                openTelegramLink(officialChannelUrl);
              }}
              disabled={!officialChannelUrl}
              className="w-full min-h-[44px] py-2.5 rounded-xl border border-aurevix-silver/20 text-sm font-semibold text-gray-200 hover:border-aurevix-electric/40 btn-press flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <Send size={15} className="text-aurevix-sky" /> {t.join_channel}
            </button>
          </div>
        </aside>

        {/* Right: Structured Preferences & Help Sections */}
        <section className="lg:col-span-7 space-y-6 min-w-0">
          {settingsGroups.map((group) => (
            <div key={group.title} className="rounded-3xl border xvn-hairline-border p-5">
              <h2 className="text-xs font-semibold text-gray-500 uppercase tracking-[0.12em] mb-2">{group.title}</h2>
              <div className="xvn-divide-hairline border-t xvn-hairline-border">
                {group.items.map((item) => {
                  if (item.toggleKind === 'notif') {
                    return (
                      <div key={item.label}>
                        {renderToggle(item.icon, item.label, notifEnabled, toggleNotifications, notifLoading, item.color || 'text-aurevix-electric')}
                        {notifError && (
                          <p className="pb-2 text-[11px] text-red-400">{notifError}</p>
                        )}
                      </div>
                    );
                  }
                  if (item.toggleKind === 'sound') {
                    return renderToggle(item.icon, item.label, soundEnabled, toggleSound, false, item.color || 'text-aurevix-sky');
                  }
                  const Icon = item.icon;
                  const rowContent = (
                    <>
                      <div className="flex items-center gap-3 min-w-0 flex-1 text-left">
                        <Icon size={17} className={`${item.color || 'text-aurevix-sky'} shrink-0`} />
                        <span className="text-sm font-medium text-gray-200 break-words">{item.label}</span>
                      </div>
                      <div className="flex items-center justify-end gap-2 min-w-0 max-w-[55%] shrink-0">
                        {item.value && <span className="text-xs text-gray-500 truncate text-right">{item.value}</span>}
                        {item.action && <ChevronRight size={15} className="text-gray-600 shrink-0" />}
                      </div>
                    </>
                  );
                  const rowClassName = `w-full min-h-[50px] py-3.5 flex items-center justify-between gap-3 ${
                    item.action ? 'btn-press hover:bg-aurevix-electric/[0.04] transition-colors' : ''
                  }`;

                  return item.action ? (
                    <button key={item.label} type="button" onClick={item.action} className={rowClassName}>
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
        </section>
      </div>

      {/* Language Picker Modal */}
      {showLangPicker && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4">
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setShowLangPicker(false)}
          />
          <div className="relative w-full max-w-lg max-h-[82vh] flex flex-col bg-navy-200 rounded-t-3xl sm:rounded-3xl p-6 animate-slide-up border border-aurevix-silver/20">
            <div className="flex items-center justify-between gap-3 mb-4 shrink-0">
              <h2 className="text-lg font-bold text-white min-w-0">{t.select_language}</h2>
              <button
                type="button"
                onClick={() => setShowLangPicker(false)}
                aria-label={t.close}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border xvn-hairline-border btn-press shrink-0"
              >
                <X size={18} className="text-gray-400" />
              </button>
            </div>

            <div className="space-y-2 overflow-y-auto flex-1 min-h-0 overscroll-contain pr-1">
              {languages.map((l) => {
                const isSelected = lang === l.code;
                return (
                  <button
                    key={l.code}
                    type="button"
                    onClick={() => {
                      haptic('medium');
                      play('tap');
                      setLang(l.code as LangCode);
                      setTimeout(() => setShowLangPicker(false), 150);
                    }}
                    className={`w-full flex items-center justify-between gap-3 p-3.5 rounded-2xl border transition-all btn-press ${
                      isSelected
                        ? 'bg-aurevix-electric/15 border-aurevix-electric/50'
                        : 'border-aurevix-silver/15 hover:border-aurevix-silver/35'
                    }`}
                  >
                    <div className="flex items-center gap-3.5 min-w-0 flex-1">
                      <span className="text-2xl shrink-0">{l.flag}</span>
                      <div className="text-left min-w-0">
                        <p className="text-sm font-semibold text-white truncate">{l.nativeLabel}</p>
                        <p className="text-xs text-gray-500 truncate">{l.label}</p>
                      </div>
                    </div>
                    {isSelected && <Check size={18} className="text-aurevix-sky shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Theme Picker Modal */}
      {showThemePicker && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4">
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setShowThemePicker(false)}
          />
          <div className="relative w-full max-w-lg bg-navy-200 rounded-t-3xl sm:rounded-3xl p-6 animate-slide-up border border-aurevix-silver/20">
            <div className="flex items-center justify-between gap-3 mb-5">
              <h2 className="text-lg font-bold text-white min-w-0">{t.select_theme}</h2>
              <button
                type="button"
                onClick={() => setShowThemePicker(false)}
                aria-label={t.close}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border xvn-hairline-border btn-press shrink-0"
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
                    type="button"
                    onClick={() => {
                      haptic('medium');
                      play('tap');
                      setThemeMode(m);
                      setTimeout(() => setShowThemePicker(false), 150);
                    }}
                    className={`w-full flex items-center justify-between gap-3 p-4 rounded-2xl border transition-all btn-press ${
                      isSelected
                        ? 'bg-aurevix-electric/15 border-aurevix-electric/50'
                        : 'border-aurevix-silver/15 hover:border-aurevix-silver/35'
                    }`}
                  >
                    <div className="flex items-center gap-4 min-w-0 flex-1">
                      <MIcon size={20} className={`${isSelected ? 'text-aurevix-sky' : 'text-gray-400'} shrink-0`} />
                      <p className="text-sm font-semibold text-white truncate">{themeLabels[m]}</p>
                    </div>
                    {isSelected && <Check size={18} className="text-aurevix-sky shrink-0" />}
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
