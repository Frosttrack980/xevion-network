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

      {/* Desktop 2-Column Syndicate Network Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Mesh Constellation Stage & 3-Step Flow */}
        <aside className="lg:col-span-5 space-y-5">
          <section className="xvn-stage-spotlight rounded-3xl border xvn-hairline-border px-4 pt-3 pb-5">
            <SyndicateMeshVisual
              totalNodes={stats.total_referrals}
              activeNodes={stats.active_referrals}
            />

            {/* Hairline 3-Metric Strip */}
            <div className="grid grid-cols-3 divide-x xvn-hairline-border pt-3 border-t xvn-hairline-border text-center">
              <div className="px-2 min-w-0">
                <p className="font-display text-xl font-extrabold text-white tabular-nums">{stats.total_referrals}</p>
                <p className="text-[10px] text-gray-500 leading-tight break-words mt-0.5">{t.total_referrals}</p>
              </div>
              <div className="px-2 min-w-0">
                <p className="font-display text-xl font-extrabold text-aurevix-sky tabular-nums">{stats.active_referrals}</p>
                <p className="text-[10px] text-gray-500 leading-tight break-words mt-0.5">{t.active_referrals}</p>
              </div>
              <div className="px-2 min-w-0">
                <p className="font-display text-[clamp(0.95rem,5vw,1.25rem)] leading-tight font-extrabold text-emerald-400 tabular-nums break-all">
                  {formatBalance(stats.total_earnings)}
                </p>
                <p className="text-[10px] text-gray-500 leading-tight break-words mt-0.5">{t.referral_earnings}</p>
              </div>
            </div>
          </section>

          {/* 3-Step Syndicate Flow */}
          <div className="grid grid-cols-3 gap-2 border-y xvn-hairline-border py-3.5">
            {[
              { step: '01', label: copy.ref_how_step1 },
              { step: '02', label: copy.ref_how_step2 },
              { step: '03', label: copy.ref_how_step3 },
            ].map((item) => (
              <div key={item.step} className="min-w-0 px-1">
                <p className="text-[10px] font-mono font-bold text-aurevix-sky">{item.step}</p>
                <p className="text-[11px] text-gray-300 leading-snug mt-0.5 break-words">{item.label}</p>
              </div>
            ))}
          </div>
        </aside>

        {/* Right: Broadcast Terminal, Bonuses & Peers Directory */}
        <div className="lg:col-span-7 min-w-0 space-y-6">
          {/* Broadcast Invite Terminal */}
          <section className="pb-6 border-b xvn-hairline-border">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-gray-400 mb-3">
              {t.your_referral_link}
            </p>
            <div className="bg-navy-300/70 border xvn-hairline-border rounded-xl px-3.5 py-3 mb-3">
              <p className={`text-xs text-gray-300 ${refLink ? 'font-mono break-all' : 'break-words'}`}>
                {refLink || t.referral_link_unavailable}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => handleCopy()}
                disabled={!refLink}
                className="min-w-0 min-h-[44px] px-3 py-2.5 rounded-xl btn-aurevix-primary font-semibold text-sm btn-press flex items-center justify-center gap-2 disabled:opacity-40"
              >
                {copied ? <Check size={16} className="shrink-0" /> : <Copy size={16} className="shrink-0" />}
                <span className="truncate">{copied ? t.copied : t.copy}</span>
              </button>
              <button
                type="button"
                onClick={handleShare}
                disabled={!refLink}
                className="min-w-0 min-h-[44px] px-3 py-2.5 rounded-xl border border-aurevix-electric/35 text-aurevix-sky font-semibold text-sm btn-press flex items-center justify-center gap-2 disabled:opacity-40"
              >
                <Share2 size={16} className="shrink-0" /> <span className="truncate">{t.share}</span>
              </button>
            </div>
          </section>

          {/* Bonus Tier Note & Preserved Wallet Requirement Notice */}
          <div className="space-y-3">
            <div className="flex items-start gap-2.5 py-1">
              <Gift size={16} className="text-aurevix-sky flex-shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-aurevix-sky break-words">{t.deposit_bonus}</p>
                <p className="text-[11px] text-aurevix-silver/80 mt-0.5 break-words">{t.bonus_desc}</p>
              </div>
            </div>

            {walletConnectionRequired && (
              <div className="bg-aurevix-electric/10 border border-aurevix-electric/25 rounded-2xl p-3.5 flex items-start gap-2.5">
                <Wallet size={16} className="text-aurevix-sky flex-shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-aurevix-sky break-words">{t.referral_wallet_requirement_title}</p>
                  <p className="text-[11px] text-aurevix-silver/80 mt-0.5 leading-relaxed break-words">
                    {t.referral_wallet_requirement_notice}
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Syndicate Nodes Directory */}
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-[0.12em] text-gray-400 mb-3">{t.invited_friends}</h2>
            {loading && (
              <div className="py-10 text-center border-y xvn-hairline-border">
                <p className="text-sm text-gray-500">{t.loading_dots}</p>
              </div>
            )}
            {!loading && loadError && (
              <div className="py-8 text-center border-y xvn-hairline-border">
                <p className="text-sm text-red-400">{translateApiError(loadError, t)}</p>
                <button
                  type="button"
                  onClick={() => void loadReferralData()}
                  className="mt-3 min-h-[44px] rounded-xl border border-aurevix-electric/35 px-4 py-2 text-xs font-semibold text-aurevix-sky btn-press"
                >
                  {t.try_again}
                </button>
              </div>
            )}
            {!loading && !loadError && referrals.length === 0 && (
              <div className="py-10 text-center border-y xvn-hairline-border">
                <Network size={28} className="text-gray-600 mx-auto mb-2" />
                <p className="text-sm text-gray-400">{t.no_referrals}</p>
                <p className="text-xs text-gray-500 mt-1">{t.share_to_earn}</p>
              </div>
            )}
            {!loading && !loadError && referrals.length > 0 && (
              <div className="xvn-divide-hairline border-y xvn-hairline-border">
                {referrals.map((ref) => {
                  const name = ref.referred_username
                    ? `@${ref.referred_username}`
                    : ref.referred_first_name || t.anonymous;
                  const isActive = walletConnectionRequired
                    ? (hasReferredConnectedWallet(ref) && ref.referred_has_confirmed_deposit)
                    : ref.referred_has_confirmed_deposit;
                  return (
                    <div key={ref.id} className="py-3.5 flex items-center justify-between gap-3 min-w-0">
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div className="w-9 h-9 rounded-lg bg-aurevix-electric/12 border border-aurevix-electric/25 flex items-center justify-center shrink-0">
                          <Users size={15} className="text-aurevix-sky" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-white truncate">{name}</p>
                          <p className="text-[11px] text-gray-500">{formatDate(ref.created_at, lang)}</p>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        {isActive ? (
                          <span className="text-[11px] font-bold text-emerald-400 flex items-center gap-1">
                            <TrendingUp size={11} /> {t.active}
                          </span>
                        ) : (
                          <span className="text-[11px] text-gray-500">{t.inactive}</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </PageShell>
  );
}
