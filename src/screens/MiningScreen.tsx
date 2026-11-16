import { useState, useEffect } from 'react';
import { useProfile } from '@/hooks/useProfile';
import { useWallet } from '@/hooks/useWallet';
import { formatBalance, formatMiningRate } from '@/lib/format';
import { haptic } from '@/lib/telegram';
import { fetchInvestmentPlans, purchasePlan } from '@/lib/api';
import type { InvestmentPlan } from '@/lib/supabase';
import { Pickaxe, Zap, Rocket, Crown, Gem, Diamond, Award, Star, Sparkles, Lock, Check, Loader2, Wallet, ArrowUp, AlertCircle } from 'lucide-react';
import { useLanguage } from '@/hooks/useLanguage';
import { getPlanName } from '@/lib/planNames';
import { useSound } from '@/hooks/useSound';
import { PageShell } from '@/components/PageShell';
import { useLiveCounter } from '@/hooks/useLiveCounter';


const planIcons: Record<string, typeof Pickaxe> = {
  'Free Plan': Pickaxe,
  'Starter': Rocket,
  'Bronze': Award,
  'Silver': Star,
  'Gold': Crown,
  'Platinum': Sparkles,
  'Diamond': Diamond,
  'Emerald': Gem,
  'Ruby': Gem,
  'Whale': Crown,
};

const planColors: Record<string, { text: string; bg: string; border: string }> = {
  'Free Plan': { text: 'text-gray-400', bg: 'bg-gray-400/10', border: 'border-gray-400/20' },
  'Starter': { text: 'text-blue-400', bg: 'bg-blue-400/10', border: 'border-blue-400/30' },
  'Bronze': { text: 'text-orange-400', bg: 'bg-orange-400/10', border: 'border-orange-400/30' },
  'Silver': { text: 'text-slate-300', bg: 'bg-slate-300/10', border: 'border-slate-300/30' },
  'Gold': { text: 'text-yellow-400', bg: 'bg-yellow-400/10', border: 'border-yellow-400/30' },
  'Platinum': { text: 'text-neon-cyan', bg: 'bg-neon-cyan/10', border: 'border-neon-cyan/30' },
  'Diamond': { text: 'text-neon-green', bg: 'bg-neon-green/10', border: 'border-neon-green/30' },
  'Emerald': { text: 'text-emerald-400', bg: 'bg-emerald-400/10', border: 'border-emerald-400/30' },
  'Ruby': { text: 'text-red-400', bg: 'bg-red-400/10', border: 'border-red-400/30' },
  'Whale': { text: 'text-pink-400', bg: 'bg-pink-400/10', border: 'border-pink-400/30' },
};

export function MiningScreen() {
  const { profile, refresh, miningRate } = useProfile();
  const { connected, walletAddress, connect, walletError } = useWallet();
  const { t, lang } = useLanguage();
  const { play } = useSound();
  const [plans, setPlans] = useState<InvestmentPlan[]>([]);
  const [purchasing, setPurchasing] = useState<string | null>(null);
  const [purchaseError, setPurchaseError] = useState<string | null>(null);
  const [purchaseSuccess, setPurchaseSuccess] = useState<string | null>(null);

  const displayMined = useLiveCounter(profile?.total_mined ?? 0, miningRate, Boolean(profile && connected), profile?.last_mine_at);

  useEffect(() => {
    if (!profile) return;
    fetchInvestmentPlans().then(setPlans);
  }, [profile?.id]);

  // Mining accrual is now handled globally in AppContent so it continues on every screen

  const handlePurchasePlan = async (plan: InvestmentPlan) => {
    if (!profile) return;
    if (profile.plan_id === plan.id) return;

    setPurchasing(plan.id);
    setPurchaseError(null);
    setPurchaseSuccess(null);

    const result = await purchasePlan(profile.id, plan.id, profile.tg_id);
    if (result && !result.error) {
      haptic('success');
      play('reward');
      setPurchaseSuccess(t.activated_plan.replace('{plan}', getPlanName(plan.name, lang)));
      await refresh();
      setTimeout(() => setPurchaseSuccess(null), 3000);
    } else {
      haptic('error');
      play('error');
      setPurchaseError(result?.error || t.failed_activate);
      setTimeout(() => setPurchaseError(null), 4000);
    }
    setPurchasing(null);
  };

  if (!profile) return null;

  const currentPlan = plans.find((p) => p.id === profile.plan_id);
  const currentPlanPrice = currentPlan ? currentPlan.price : 0;

  // Wallet gate — must connect before mining
  if (!connected) {
    return (
      <PageShell centered>
        <div className="glass-card rounded-3xl p-8 text-center max-w-sm w-full">
          <div className="w-16 h-16 rounded-full bg-neon-cyan/10 flex items-center justify-center mx-auto mb-4">
            <Wallet size={32} className="text-neon-cyan" />
          </div>
          <h2 className="text-xl font-bold text-white mb-2">{t.connect_wallet}</h2>
          <p className="text-sm text-gray-400 mb-6">{t.connect_wallet_desc}</p>
          <button
            onClick={() => { haptic('medium'); connect(); }}
            className="w-full py-3 rounded-xl bg-gradient-to-r from-neon-green to-neon-cyan text-navy-300 font-bold btn-press flex items-center justify-center gap-2"
          >
            <Wallet size={18} />
            {t.connect_ton_wallet}
          </button>
          {walletError && (
            <div className="mt-4 flex items-center gap-2 p-3 bg-red-500/10 border border-red-500/20 rounded-xl">
              <AlertCircle size={15} className="text-red-400 flex-shrink-0" />
              <p className="text-xs text-red-400 text-left">{t.wallet_in_use}</p>
            </div>
          )}
        </div>
      </PageShell>
    );
  }

  return (
    <PageShell>
      {/* Title */}
      <h1 className="text-2xl font-bold gradient-text mb-2 text-center">{t.auto_mining}</h1>
      <p className="text-sm text-gray-400 mb-1 text-center">{t.mining_runs_247}</p>
      <p className="text-[11px] text-neon-cyan/70 mb-6 font-mono text-center">{walletAddress?.slice(0, 10)}...{walletAddress?.slice(-6)}</p>

      {/* Live balance counter */}
      <div className="glass-card rounded-3xl p-5 mb-5 w-full relative overflow-hidden">
        <div className="absolute -top-10 -right-10 w-32 h-32 rounded-full bg-neon-green/10 blur-3xl animate-pulse-slow" />
        <div className="relative text-center">
          <p className="text-xs text-gray-400 mb-1">{t.total_mined}</p>
          <div className="inline-flex items-baseline justify-center gap-1.5">
            <span className="numeric-display text-4xl font-bold text-neon-green glow-green tabular-nums">{formatBalance(displayMined)}</span>
            <span className="text-sm text-neon-green/60 font-medium flex-shrink-0">MNX</span>
          </div>
          <div className="flex items-center justify-center gap-2 mt-3">
            <div className="w-2 h-2 rounded-full bg-neon-green animate-pulse" />
            <span className="numeric-display text-[11px] text-gray-400 tabular-nums">
              {t.mining_at} {formatMiningRate(miningRate)} MNX/hr
            </span>
          </div>
        </div>
      </div>

      {/* Current plan + stats */}
      <div className="grid grid-cols-2 gap-3 w-full mb-2">
        <div className="glass-card-cyan rounded-xl p-3 text-center">
          <Zap size={18} className="text-neon-cyan mx-auto mb-1" />
          <p className="numeric-display text-xs font-bold text-white tabular-nums">{formatMiningRate(miningRate)}</p>
          <p className="text-[10px] text-gray-500">{t.mnx_per_hour}</p>
        </div>
        <div className="glass-card rounded-xl p-3 text-center">
          <Crown size={18} className="text-yellow-400 mx-auto mb-1" />
          <p className="text-xs font-bold text-white truncate">{currentPlan ? getPlanName(currentPlan.name, lang) : t.free}</p>
          <p className="text-[10px] text-gray-500">{t.plan}</p>
        </div>
      </div>

      {/* Mining animation */}
      <div className="relative w-40 h-40 mb-4 mx-auto flex items-center justify-center">
        <div className="absolute inset-0 rounded-full bg-neon-green/10 blur-2xl animate-pulse-slow" />
        <div className="absolute inset-2 rounded-full border-2 border-dashed border-neon-green/20 animate-spin-slow" />
        <div className="absolute inset-6 rounded-full border-2 border-neon-green/10 animate-spin-slow" style={{ animationDirection: 'reverse' }} />
        <div className="absolute inset-8 rounded-full bg-gradient-to-br from-navy-100 to-navy-300 border-2 border-neon-green/40 flex items-center justify-center shadow-neon-green">
          <Pickaxe size={48} className="text-neon-green drop-shadow-[0_0_15px_rgba(0,255,157,0.8)] animate-pulse" />
        </div>
      </div>

      {/* Purchase feedback */}
      {purchaseError && (
        <div className="w-full bg-red-500/10 border border-red-500/20 rounded-xl px-4 py-2 mb-3 text-center animate-slide-up">
          <p className="text-xs text-red-400">{purchaseError}</p>
        </div>
      )}
      {purchaseSuccess && (
        <div className="w-full bg-neon-green/10 border border-neon-green/20 rounded-xl px-4 py-2 mb-3 text-center animate-bounce-in">
          <p className="text-xs text-neon-green flex items-center justify-center gap-1">
            <Check size={14} /> {purchaseSuccess}
          </p>
        </div>
      )}

      {/* Investment Plans */}
      <div className="w-full mt-2">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-gray-300">{t.mining_plans}</h2>
          <span className="text-[10px] text-gray-500">{t.upgrade_faster}</span>
        </div>

        <div className="space-y-2">
          {plans.map((plan) => {
            const Icon = planIcons[plan.name] || Pickaxe;
            const colors = planColors[plan.name] || planColors['Free Plan'];
            const isCurrent = profile.plan_id === plan.id;
            const canAfford = plan.price === 0 || profile.ton_balance >= plan.price;
            const isPurchasing = purchasing === plan.id;
            const isLowerOrEqualTier = plan.price > 0 && plan.price <= currentPlanPrice && !isCurrent;

            return (
              <div
                key={plan.id}
                className={`rounded-2xl p-3 flex items-center justify-between border transition-all ${
                  isCurrent
                    ? 'glass-card border-neon-green/40 shadow-neon-green'
                    : isLowerOrEqualTier
                    ? 'bg-navy-100/60 border-gray-600/40 opacity-70'
                    : `bg-navy-100/60 ${colors.border}`
                }`}
              >
                <div className="flex items-center gap-3 flex-1 min-w-0">
                  <div className={`w-11 h-11 rounded-xl ${colors.bg} flex items-center justify-center flex-shrink-0`}>
                    <Icon size={20} className={colors.text} />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-semibold text-white truncate">{getPlanName(plan.name, lang)}</p>
                      {isCurrent && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-neon-green/20 text-neon-green font-bold flex items-center gap-0.5">
                          <Check size={10} /> {t.active}
                        </span>
                      )}
                      {isLowerOrEqualTier && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-gray-600/20 text-gray-500 font-bold flex items-center gap-0.5">
                          <Lock size={10} /> {t.locked}
                        </span>
                      )}
                    </div>
                    <p className="text-[10px] text-gray-500 truncate">{plan.description}</p>
                    <div className="flex items-center gap-3 mt-0.5">
                      <span className="numeric-display text-[10px] text-neon-cyan font-mono tabular-nums">{formatMiningRate(plan.mining_rate * 24)} MNX/daily</span>
                      {plan.daily_roi > 0 && (
                        <span className="numeric-display text-[10px] text-yellow-400 tabular-nums">{plan.daily_roi}% {t.daily_roi}</span>
                      )}

                    </div>
                  </div>
                </div>

                <button
                  onClick={() => handlePurchasePlan(plan)}
                  disabled={isCurrent || isPurchasing || isLowerOrEqualTier || (!canAfford && plan.price > 0)}
                  className={`px-3 py-2 rounded-lg text-xs font-bold btn-press flex-shrink-0 ml-2 ${
                    isCurrent
                      ? 'bg-neon-green/10 text-neon-green'
                      : isLowerOrEqualTier
                      ? 'bg-gray-600/20 text-gray-400'
                      : !canAfford && plan.price > 0
                      ? 'bg-navy-50 text-gray-500'
                      : `bg-gradient-to-r from-neon-green/20 to-neon-cyan/20 ${colors.text} border ${colors.border}`
                  }`}
                >
                  {isCurrent ? (
                    <span className="flex items-center gap-1"><Check size={12} /> {t.active}</span>
                  ) : isLowerOrEqualTier ? (
                    <span className="flex items-center gap-1"><Lock size={12} /></span>
                  ) : isPurchasing ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : plan.price === 0 ? (
                    <span className="flex items-center gap-1">{t.free}</span>
                  ) : !canAfford ? (
                    <span className="flex items-center gap-1 tabular-nums"><Lock size={12} /> {plan.price}</span>
                  ) : (
                    <span className="flex items-center gap-1 tabular-nums"><ArrowUp size={12} /> {plan.price}</span>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      <p className="text-[11px] text-gray-600 text-center mt-4 max-w-sm">{t.mining_desc}</p>
    </PageShell>
  );
}
