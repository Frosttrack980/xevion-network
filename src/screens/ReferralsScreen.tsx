import { useState, useEffect, useCallback } from 'react';
import { useProfile } from '@/hooks/useProfile';
import { useLanguage } from '@/hooks/useLanguage';
import { useSound } from '@/hooks/useSound';
import { formatDate, formatBalance } from '@/lib/format';
import { translateApiError } from '@/lib/localizeDynamic';
import { copyText } from '@/lib/clipboard';
import { haptic, shareOnTelegram } from '@/lib/telegram';
import { fetchReferralsResult, fetchReferralStats, fetchReferralDisplaySettings } from '@/lib/api';
import { computeClientReferralStats, filterVisibleReferrals, hasReferredConnectedWallet } from '@/lib/referralHelpers';
import { getBotReferralLink } from '@/lib/config';
import type { Referral } from '@/lib/supabase';
import { Network, Copy, Check, Share2, Gift, TrendingUp, Wallet, Users } from 'lucide-react';
import { PageShell } from '@/components/PageShell';
import { ScreenHeader } from '@/components/ScreenHeader';
import { getXevionCopy } from '@/lib/xevionCopy';
import { SyndicateMeshVisual } from '@/components/xevion/SyndicateMeshVisual';
import { XevionLoader } from '@/components/xevion/XevionLoader';
import { useAnimatedNumber } from '@/hooks/useAnimatedNumber';

type ReferralStatsState = {
  total_referrals: number;
  active_referrals: number;
  total_earnings: number;
};

export function ReferralsScreen({ isActive = true }: { isActive?: boolean } = {}) {
  const { profile } = useProfile();
  const { t, lang } = useLanguage();
  const { play } = useSound();
  const copy = getXevionCopy(lang);
  const [referrals, setReferrals] = useState<Referral[]>([]);
  const [stats, setStats] = useState<ReferralStatsState>({ total_referrals: 0, active_referrals: 0, total_earnings: 0 });
  const [walletConnectionRequired, setWalletConnectionRequired] = useState(false);
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const profileId = profile?.id;
  const telegramId = profile?.tg_id;
  const profileWalletAddress = profile?.wallet_address ?? null;
  const profileFirstWalletAt = profile?.first_wallet_connected_at ?? null;

  const loadReferralData = useCallback(async () => {
    if (!profileId || telegramId === undefined) return;

    setLoading(true);
    setLoadError(null);
    const [referralResult, statsResult, referralSettings] = await Promise.all([
      fetchReferralsResult(profileId, telegramId),
      fetchReferralStats(profileId, telegramId),
      fetchReferralDisplaySettings(true),
    ]);

    if (statsResult.error || referralResult.error) {
      setLoadError(statsResult.error ?? referralResult.error);
      setLoading(false);
      return;
    }

    const walletRequired = Boolean(referralSettings?.wallet_connection_required);
    const visibleReferrals = filterVisibleReferrals(referralResult.data, walletRequired);
    setWalletConnectionRequired(walletRequired);
    setReferrals(visibleReferrals);
    if (statsResult.data) {
      const serverStats = statsResult.data as ReferralStatsState;
      const clientCounts = computeClientReferralStats(visibleReferrals, walletRequired);
      if (walletRequired) {
        setStats({
          total_referrals: Math.min(serverStats.total_referrals, clientCounts.total_referrals),
          active_referrals: Math.min(serverStats.active_referrals, clientCounts.active_referrals),
          total_earnings: serverStats.total_earnings,
        });
      } else {
        setStats({
          total_referrals: Math.max(serverStats.total_referrals, clientCounts.total_referrals),
          active_referrals: Math.max(serverStats.active_referrals, clientCounts.active_referrals),
          total_earnings: serverStats.total_earnings,
        });
      }
    }
    setLoading(false);
  }, [profileId, telegramId]);

  useEffect(() => {
    if (!isActive) return;
    void loadReferralData();
  }, [isActive, profileWalletAddress, profileFirstWalletAt, loadReferralData]);

  useEffect(() => {
    if (!isActive) return;
    let lastResumeAt = 0;
    const refreshReferralData = () => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastResumeAt < 1500) return;
      lastResumeAt = now;
      void loadReferralData();
    };

    window.addEventListener('focus', refreshReferralData);
    document.addEventListener('visibilitychange', refreshReferralData);
    return () => {
      window.removeEventListener('focus', refreshReferralData);
      document.removeEventListener('visibilitychange', refreshReferralData);
    };
  }, [isActive, loadReferralData]);

  const animatedTotalRefs = Math.round(useAnimatedNumber(stats.total_referrals, 520));
  const animatedActiveRefs = Math.round(useAnimatedNumber(stats.active_referrals, 520));
  const animatedTotalEarnings = useAnimatedNumber(stats.total_earnings, 580);

  if (!profile) return null;

  const referralStartParam = `ref_${profile.tg_id}`;
  const refLink = getBotReferralLink(referralStartParam);

  const handleCopy = async (value: string = refLink) => {
    if (!value) return;
    const ok = await copyText(value);
    if (!ok) return;
    haptic('success');
    play('tap');
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleShare = () => {
    if (!refLink) return;
    haptic('light');
    play('tap');
    const text = t.share_text.replace(/\s*\{link\}/, '');
    shareOnTelegram(refLink, text);
  };

  return (
    <PageShell>
      <ScreenHeader kicker={copy.network_title} title={copy.network_title} subtitle={copy.network_sub} />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 5 Cols: Network Overview & How It Works */}
        <aside className="lg:col-span-5 space-y-4 xvn-reveal xvn-stagger-1">
          <section className="xvn-desk-panel rounded-2xl overflow-hidden">
            <div className="p-4 sm:p-5">
              <SyndicateMeshVisual
                totalNodes={stats.total_referrals}
                activeNodes={stats.active_referrals}
                ariaLabel={copy.network_title}
                active={isActive}
              />
            </div>

            <div className="grid grid-cols-3 divide-x xvn-divide-hairline border-t xvn-hairline-border text-center py-3.5 px-2">
              <div className="px-1.5 min-w-0">
                <p className="font-display text-xl font-extrabold text-white tabular-nums">{animatedTotalRefs}</p>
                <p className="text-[11px] text-gray-400 leading-tight break-words mt-0.5">{t.total_referrals}</p>
              </div>
              <div className="px-1.5 min-w-0">
                <p className="font-display text-xl font-extrabold text-xvn-volt tabular-nums">{animatedActiveRefs}</p>
                <p className="text-[11px] text-gray-400 leading-tight break-words mt-0.5">{t.active_referrals}</p>
              </div>
              <div className="px-1.5 min-w-0">
                <p className="font-display text-[clamp(0.95rem,4.2vw,1.25rem)] leading-tight font-extrabold text-emerald-400 tabular-nums break-all">
                  {formatBalance(animatedTotalEarnings)}
                </p>
                <p className="text-[11px] text-gray-400 leading-tight break-words mt-0.5">{t.referral_earnings}</p>
              </div>
            </div>
          </section>

          {/* 3-Step Invite Guide */}
          <div className="xvn-desk-panel rounded-2xl overflow-hidden xvn-divide-hairline">
            {[
              { step: '01', label: copy.ref_how_step1 },
              { step: '02', label: copy.ref_how_step2 },
              { step: '03', label: copy.ref_how_step3 },
            ].map((item) => (
              <div key={item.step} className="px-4 py-3 flex items-center gap-3 min-w-0">
                <span className="text-xs font-mono font-bold text-xvn-volt shrink-0">{item.step}</span>
                <p className="text-xs text-gray-300 leading-snug break-words">{item.label}</p>
              </div>
            ))}
          </div>
        </aside>

        {/* Right 7 Cols: Invite Link, Bonus Details & Invited Friends */}
        <div className="lg:col-span-7 min-w-0 space-y-5 xvn-reveal xvn-stagger-2">
          {/* Invite Link Card */}
          <section className="xvn-desk-panel rounded-2xl p-5">
            <p className="xvn-kicker-label mb-3">{t.your_referral_link}</p>
            <div className="xvn-desk-inset rounded-xl px-3.5 py-3 mb-3.5">
              <p className={`text-xs text-gray-300 ${refLink ? 'font-mono break-all' : 'break-words'}`}>
                {refLink || t.referral_link_unavailable}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => handleCopy()}
                disabled={!refLink}
                className="min-w-0 min-h-[44px] px-3 py-2.5 rounded-xl btn-xvn-primary font-semibold text-sm btn-press flex items-center justify-center gap-2 disabled:opacity-40"
              >
                {copied ? <Check size={16} className="shrink-0 xvn-pop-in" /> : <Copy size={16} className="shrink-0" />}
                <span className="truncate">{copied ? t.copied : t.copy}</span>
              </button>
              <button
                type="button"
                onClick={handleShare}
                disabled={!refLink}
                className="min-w-0 min-h-[44px] px-3 py-2.5 rounded-xl btn-xvn-secondary text-xvn-volt font-semibold text-sm btn-press flex items-center justify-center gap-2 disabled:opacity-40"
              >
                <Share2 size={16} className="shrink-0" /> <span className="truncate">{t.share}</span>
              </button>
            </div>
          </section>

          {/* Bonus Tier Note & Preserved Wallet Requirement Notice */}
          <div className="space-y-3">
            <div className="xvn-desk-panel rounded-2xl p-4 flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-xvn-teal/12 border border-xvn-teal/25 flex items-center justify-center shrink-0">
                <Gift size={15} className="text-xvn-volt" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-xvn-volt break-words">{t.deposit_bonus}</p>
                <p className="text-xs text-xvn-silver/80 mt-0.5 break-words leading-relaxed">{t.bonus_desc}</p>
              </div>
            </div>

            {walletConnectionRequired && (
              <div className="xvn-notice-banner flex items-start gap-2.5">
                <Wallet size={16} className="text-xvn-volt flex-shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-xvn-volt break-words">{t.referral_wallet_requirement_title}</p>
                  <p className="text-[11px] text-xvn-silver/80 mt-0.5 leading-relaxed break-words">
                    {t.referral_wallet_requirement_notice}
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Invited Friends List */}
          <section className="xvn-desk-panel rounded-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b xvn-hairline-border flex items-center justify-between gap-2">
              <h2 className="xvn-kicker-label">{t.invited_friends}</h2>
              <span className="font-mono text-xs font-bold text-xvn-volt tabular-nums">{referrals.length}</span>
            </div>

            {loading && (
              <div className="py-10 flex flex-col items-center justify-center">
                <XevionLoader size="sm" label={t.loading_dots} />
              </div>
            )}
            {!loading && loadError && (
              <div className="py-8 px-4 text-center">
                <p className="text-sm text-red-400">{translateApiError(loadError, t)}</p>
                <button
                  type="button"
                  onClick={() => void loadReferralData()}
                  className="mt-3 min-h-[44px] rounded-xl btn-xvn-secondary px-4 py-2 text-xs font-semibold text-xvn-volt btn-press"
                >
                  {t.try_again}
                </button>
              </div>
            )}
            {!loading && !loadError && referrals.length === 0 && (
              <div className="py-10 px-4 text-center">
                <Network size={28} className="text-gray-500 mx-auto mb-2" />
                <p className="text-sm text-gray-400">{t.no_referrals}</p>
                <p className="text-xs text-gray-500 mt-1">{t.share_to_earn}</p>
              </div>
            )}
            {!loading && !loadError && referrals.length > 0 && (
              <div className="xvn-divide-hairline">
                {referrals.map((ref, idx) => {
                  const name = ref.referred_username
                    ? `@${ref.referred_username}`
                    : ref.referred_first_name || t.anonymous;
                  const isActive = walletConnectionRequired
                    ? (hasReferredConnectedWallet(ref) && ref.referred_has_confirmed_deposit)
                    : ref.referred_has_confirmed_deposit;
                  const staggerClass = `xvn-stagger-${Math.min(8, idx + 1)}`;
                  return (
                    <div key={ref.id} className={`px-5 py-3.5 flex items-center justify-between gap-3 min-w-0 xvn-reveal ${staggerClass}`}>
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div className="w-9 h-9 rounded-lg bg-[var(--xvn-surface-inset)] flex items-center justify-center shrink-0 relative">
                          <Users size={15} className="text-xvn-volt" />
                          {isActive && (
                            <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-400" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-white truncate">{name}</p>
                          <p className="text-[11px] font-mono text-gray-500">{formatDate(ref.created_at, lang)}</p>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        {isActive ? (
                          <span className="font-mono text-[11px] font-bold text-emerald-400 flex items-center gap-1">
                            <TrendingUp size={11} /> {t.active}
                          </span>
                        ) : (
                          <span className="font-mono text-[11px] text-gray-500">{t.inactive}</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </PageShell>
  );
}
