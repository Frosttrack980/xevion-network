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
import { copyText } from '@/lib/clipboard';
import { useLiveCounter } from '@/hooks/useLiveCounter';
import { XevionLogo } from '@/components/Logo';
import { getOfficialChannelUrl } from '@/lib/config';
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
  Copy,
  CheckCircle2,
} from 'lucide-react';
import type { Screen } from '@/components/BottomNav';
import { PageShell } from '@/components/PageShell';
import { ScreenHeader } from '@/components/ScreenHeader';
import { getXevionCopy } from '@/lib/xevionCopy';

export function SettingsScreen({ onNavigate, onBack }: { onNavigate: (s: Screen) => void; onBack: () => void }) {
  const { profile, refresh, miningRate } = useProfile();
  const tgUser = useTGUser();
  const { connected, walletAddress, disconnect } = useWallet();
  const { t, lang, setLang } = useLanguage();
  const { enabled: soundEnabled, setEnabled: setSoundEnabled, play } = useSound();
  const { mode: themeMode, setMode: setThemeMode } = useTheme();
  const copy = getXevionCopy(lang);
  const [showLangPicker, setShowLangPicker] = useState(false);
  const [notifEnabled, setNotifEnabled] = useState(profile?.notifications_enabled ?? true);
  const [notifLoading, setNotifLoading] = useState(false);
  const [notifError, setNotifError] = useState<string | null>(null);
  const [activePlanName, setActivePlanName] = useState<string | null>(null);
  const [walletCopied, setWalletCopied] = useState(false);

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

  const handleCopyWallet = async () => {
    if (!walletAddress) return;
    const ok = await copyText(walletAddress);
    if (!ok) return;
    haptic('light');
    setWalletCopied(true);
    window.setTimeout(() => setWalletCopied(false), 1800);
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

  const themeOptions: { id: ThemeMode; label: string; icon: typeof Moon }[] = [
    { id: 'dark', label: t.dark_mode, icon: Moon },
    { id: 'light', label: t.light_mode, icon: Sun },
    { id: 'system', label: t.system_default, icon: Monitor },
  ];

  const membershipValue = activePlanName ? `${t.paid_member} · ${activePlanName}` : t.free_member;

  return (
    <PageShell>
      <ScreenHeader
        kicker={copy.settings_node_identity}
        title={t.settings}
        subtitle={copy.settings_hub_desc}
        onBack={onBack}
      />

      {/* Top Member & Wallet Custody Console Bar */}
      <section className="xvn-desk-panel rounded-2xl p-5 mb-6 grid grid-cols-1 lg:grid-cols-12 gap-5 items-center xvn-reveal xvn-stagger-1">
        <div className="lg:col-span-7 flex items-center gap-4 min-w-0">
          <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-gradient-to-br from-xvn-teal to-xvn-slate border border-xvn-teal/40 flex items-center justify-center overflow-hidden shrink-0">
            {profile.photo_url ? (
              <img src={profile.photo_url} alt="avatar" className="w-full h-full object-cover" />
            ) : (
              <span className="font-display text-2xl font-bold text-on-accent">
                {(profile.first_name || 'X')[0].toUpperCase()}
              </span>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <p className="font-display text-lg sm:text-xl font-bold text-white truncate">
                {profile.first_name} {profile.last_name || ''}
              </p>
              <span className="font-mono text-[11px] font-semibold text-xvn-volt uppercase tracking-wider">
                {membershipValue}
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-gray-400">
              <span className="font-mono truncate">
                {profile.username ? `@${profile.username}` : `ID: ${tgUser?.id}`}
              </span>
              <span className="text-gray-600">·</span>
              <span>
                {t.member_since} {new Date(profile.created_at).toLocaleDateString(getLocaleTag(lang))}
              </span>
            </div>
          </div>
        </div>

        {/* Custody Strip */}
        <div className="lg:col-span-5 lg:border-l lg:pl-5 xvn-hairline-border flex flex-wrap sm:flex-nowrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Wallet size={14} className={connected ? 'text-emerald-400 shrink-0' : 'text-gray-500 shrink-0'} />
              <span className="xvn-kicker-label">
                {connected ? t.wallet_connected : copy.cmd_node_standby}
              </span>
            </div>
            {connected && walletAddress ? (
              <div className="mt-1 flex items-center gap-2">
                <span className="font-mono text-xs font-semibold text-xvn-volt truncate">
                  {walletAddress.slice(0, 8)}...{walletAddress.slice(-6)}
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopyWallet()}
                  aria-label={t.copy}
                  className="min-w-[44px] min-h-[44px] -my-2 flex items-center justify-center rounded-md text-gray-400 hover:text-white transition-colors"
                >
                  {walletCopied ? <CheckCircle2 size={13} className="text-emerald-400 xvn-pop-in" /> : <Copy size={13} />}
                </button>
              </div>
            ) : (
              <p className="mt-1 text-xs text-gray-400">{t.not_set}</p>
            )}
          </div>

          {connected && (
            <button
              type="button"
              onClick={() => { haptic('medium'); play('tap'); disconnect(); }}
              className="min-h-[44px] px-3.5 py-2 rounded-lg btn-xvn-danger font-semibold text-xs btn-press flex items-center gap-1.5 shrink-0"
            >
              <Unlink size={14} />
              <span>{t.disconnect_wallet}</span>
            </button>
          )}
        </div>
      </section>

      {/* Main Configuration Console Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 5 Cols: Account Ledger & Connected Platform */}
        <aside className="lg:col-span-5 space-y-5 min-w-0 xvn-reveal xvn-stagger-2">
          <div className="xvn-desk-panel rounded-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b xvn-hairline-border bg-[var(--xvn-surface-inset)]">
              <h2 className="xvn-kicker-label">{t.account}</h2>
            </div>
            <div className="px-5 xvn-divide-hairline">
              <div className="py-3.5 flex items-center justify-between gap-3">
                <span className="flex items-center gap-2.5 text-xs sm:text-sm text-gray-300">
                  <User size={15} className="text-xvn-volt shrink-0" />
                  <span>{t.username}</span>
                </span>
                <span className="font-mono text-xs sm:text-sm font-semibold text-white truncate">
                  {profile.username ? `@${profile.username}` : t.not_set}
                </span>
              </div>
              <div className="py-3.5 flex items-center justify-between gap-3">
                <span className="flex items-center gap-2.5 text-xs sm:text-sm text-gray-300">
                  <Wallet size={15} className="text-xvn-volt shrink-0" />
                  <span>{t.balance}</span>
                </span>
                <span className="font-mono text-xs sm:text-sm font-bold text-xvn-volt tabular-nums">
                  {formatBalance(displayBalance)} AVX
                </span>
              </div>
              <div className="py-3.5 flex items-center justify-between gap-3">
                <span className="flex items-center gap-2.5 text-xs sm:text-sm text-gray-300">
                  <Crown size={15} className="text-amber-300 shrink-0" />
                  <span>{t.membership_status}</span>
                </span>
                <span className="font-mono text-xs font-semibold text-xvn-volt text-right truncate">
                  {membershipValue}
                </span>
              </div>
            </div>
          </div>

          <div className="xvn-desk-panel rounded-2xl p-5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <XevionLogo size={40} animated className="shrink-0" />
              <div className="min-w-0">
                <p className="font-display text-sm font-bold text-white leading-none">XEVION NETWORK</p>
                <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-xvn-volt mt-1.5 truncate">
                  {t.brand_tagline}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                if (!officialChannelUrl) return;
                haptic('light');
                play('tap');
                openTelegramLink(officialChannelUrl);
              }}
              disabled={!officialChannelUrl}
              className="min-h-[44px] px-3.5 rounded-lg btn-xvn-secondary text-xs font-semibold flex items-center gap-2 shrink-0 disabled:opacity-50 btn-press"
            >
              <Send size={14} className="text-xvn-volt" />
              <span className="hidden sm:inline">{t.join_channel}</span>
            </button>
          </div>
        </aside>

        {/* Right 7 Cols: System Preferences & Protocol Support */}
        <section className="lg:col-span-7 space-y-5 min-w-0 xvn-reveal xvn-stagger-3">
          {/* Preferences Panel */}
          <div className="xvn-desk-panel rounded-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b xvn-hairline-border bg-[var(--xvn-surface-inset)]">
              <h2 className="xvn-kicker-label">{t.preferences}</h2>
            </div>

            <div className="p-5 space-y-5">
              {/* Inline Segmented Appearance Control */}
              <div>
                <p className="text-xs font-semibold text-gray-300 mb-2.5">{t.appearance}</p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 p-1 rounded-xl xvn-desk-inset">
                  {themeOptions.map((opt) => {
                    const MIcon = opt.icon;
                    const active = themeMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          haptic('light');
                          play('tap');
                          setThemeMode(opt.id);
                        }}
                        aria-pressed={active}
                        className={`min-h-[44px] px-2.5 py-2 rounded-md flex items-center justify-center gap-2 text-xs font-semibold transition-all btn-press ${
                          active
                            ? 'bg-[var(--xvn-surface)] text-xvn-volt border border-xvn-teal/40 shadow-sm'
                            : 'text-gray-400 hover:text-gray-200 border border-transparent'
                        }`}
                      >
                        <MIcon size={15} className="shrink-0" />
                        <span className="truncate">{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Language Row */}
              <div className="pt-4 border-t xvn-hairline-border">
                <button
                  type="button"
                  onClick={() => { haptic('light'); play('tap'); setShowLangPicker(true); }}
                  className="group w-full min-h-[48px] px-3.5 py-2.5 rounded-lg xvn-desk-inset hover:border-xvn-teal/45 flex items-center justify-between gap-3 transition-colors xvn-card-interactive"
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <Globe size={16} className="text-xvn-volt shrink-0" />
                    <span className="text-sm font-medium text-gray-200">{t.language}</span>
                  </span>
                  <span className="flex items-center gap-2 shrink-0">
                    <span className="text-xs font-semibold text-xvn-volt">
                      {currentLang?.flag} {currentLang?.nativeLabel}
                    </span>
                    <ChevronRight size={15} className="text-gray-500 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-xvn-volt" />
                  </span>
                </button>
              </div>

              {/* Notifications & Sound Switches */}
              <div className="pt-4 border-t xvn-hairline-border xvn-divide-hairline">
                <div className="pb-3.5">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <Bell size={16} className="text-xvn-teal shrink-0" />
                      <span className="text-sm font-medium text-gray-200">{t.notifications}</span>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={notifEnabled}
                      onClick={() => void toggleNotifications()}
                      disabled={notifLoading}
                      className="min-w-[48px] min-h-[44px] -my-1.5 inline-flex items-center justify-end rounded-md btn-press flex-shrink-0"
                    >
                      <span
                        className={`relative w-12 h-7 rounded-md transition-colors block ${
                          notifEnabled ? 'bg-xvn-teal border border-xvn-volt/60' : 'bg-gray-600 border border-gray-500'
                        }`}
                      >
                        <span
                          className={`absolute top-1 left-1 w-4 h-4 rounded-sm bg-white shadow-sm transition-transform duration-150 ${
                            notifEnabled ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </span>
                    </button>
                  </div>
                  {notifError && <p className="mt-2 text-xs text-red-400 xvn-shake">{notifError}</p>}
                </div>

                <div className="pt-3.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <Volume2 size={16} className="text-xvn-volt shrink-0" />
                    <span className="text-sm font-medium text-gray-200">{t.sound_effects}</span>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={soundEnabled}
                    onClick={toggleSound}
                    className="min-w-[48px] min-h-[44px] -my-1.5 inline-flex items-center justify-end rounded-md btn-press flex-shrink-0"
                  >
                    <span
                      className={`relative w-12 h-7 rounded-md transition-colors block ${
                        soundEnabled ? 'bg-xvn-teal border border-xvn-volt/60' : 'bg-gray-600 border border-gray-500'
                      }`}
                    >
                      <span
                        className={`absolute top-1 left-1 w-4 h-4 rounded-sm bg-white shadow-sm transition-transform duration-150 ${
                          soundEnabled ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Protocol Help & Support Grid */}
          <div className="xvn-desk-panel rounded-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b xvn-hairline-border bg-[var(--xvn-surface-inset)]">
              <h2 className="xvn-kicker-label">{t.support}</h2>
            </div>
            <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => { haptic('light'); play('tap'); onNavigate('faq'); }}
                className="group min-h-[52px] px-4 py-3 rounded-xl btn-xvn-secondary flex items-center justify-between gap-2 text-left xvn-card-interactive"
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <HelpCircle size={16} className="text-xvn-volt shrink-0" />
                  <span className="text-xs sm:text-sm font-semibold truncate">{t.faq}</span>
                </span>
                <ChevronRight size={15} className="text-gray-500 shrink-0 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-xvn-volt" />
              </button>

              <button
                type="button"
                onClick={() => { haptic('light'); play('tap'); onNavigate('support'); }}
                className="group min-h-[52px] px-4 py-3 rounded-xl btn-xvn-secondary flex items-center justify-between gap-2 text-left xvn-card-interactive"
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Shield size={16} className="text-xvn-volt shrink-0" />
                  <span className="text-xs sm:text-sm font-semibold truncate">{t.contact_support}</span>
                </span>
                <ChevronRight size={15} className="text-gray-500 shrink-0 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-xvn-volt" />
              </button>
            </div>
          </div>
        </section>
      </div>

      {/* Language Selector Modal */}
      {showLangPicker && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4">
          <div
            className="absolute inset-0 bg-black/65 backdrop-blur-sm xvn-backdrop-in"
            onClick={() => setShowLangPicker(false)}
          />
          <div className="relative w-full max-w-2xl max-h-[84vh] flex flex-col xvn-desk-panel rounded-t-2xl sm:rounded-2xl p-5 sm:p-6 xvn-sheet-in">
            <div className="flex items-center justify-between gap-3 mb-4 pb-3 border-b xvn-hairline-border shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <Globe size={18} className="text-xvn-volt shrink-0" />
                <h2 className="font-display text-lg font-bold text-white truncate">{t.select_language}</h2>
              </div>
              <button
                type="button"
                onClick={() => setShowLangPicker(false)}
                aria-label={t.close}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl btn-xvn-secondary btn-press shrink-0"
              >
                <X size={17} />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 overflow-y-auto flex-1 min-h-0 overscroll-contain pr-1">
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
                    className={`min-h-[56px] flex items-center justify-between gap-3 p-3.5 rounded-xl border transition-all btn-press ${
                      isSelected
                        ? 'bg-xvn-teal/15 border-xvn-teal/50'
                        : 'xvn-desk-inset hover:border-xvn-teal/40'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <span className="text-2xl shrink-0">{l.flag}</span>
                      <div className="text-left min-w-0">
                        <p className="text-sm font-semibold text-white truncate">{l.nativeLabel}</p>
                        <p className="font-mono text-[11px] text-gray-500 truncate">{l.label}</p>
                      </div>
                    </div>
                    {isSelected && <Check size={17} className="text-xvn-volt shrink-0" />}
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
