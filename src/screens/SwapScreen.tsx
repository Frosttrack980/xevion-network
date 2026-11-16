import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useProfile } from '@/hooks/useProfile';
import { useLanguage } from '@/hooks/useLanguage';
import { useSound } from '@/hooks/useSound';
import { useWallet } from '@/hooks/useWallet';
import { executeSwap, fetchSwapHistory, fetchSwapSettings } from '@/lib/api';
import { formatBalance, formatDateTime } from '@/lib/format';
import { haptic } from '@/lib/telegram';
import { supabase } from '@/lib/supabase';
import type { SwapSettings, SwapTransaction } from '@/lib/supabase';
import { PageShell } from '@/components/PageShell';
import { useLiveCounter } from '@/hooks/useLiveCounter';
import { AlertCircle, ArrowDownUp, ArrowLeft, ArrowLeftRight, ArrowRight, Check, ChevronDown, Clock, Loader2, XCircle } from 'lucide-react';

const DEFAULT_SETTINGS: SwapSettings = { mnx_to_ton_rate: 1, swap_fee_mnx: 0.1, swap_fee_ton: 0.1 };
const MIN_SWAP_AMOUNT = 1;
const REQUIRED_SWAP_FEE = 0.1;

type Direction = 'mnx_to_ton' | 'ton_to_mnx';

export function SwapScreen({ onBack }: { onBack: () => void }) {
  const { profile, refresh, miningRate } = useProfile();
  const { connected } = useWallet();
  const { t } = useLanguage();
  const { play } = useSound();
  const [direction, setDirection] = useState<Direction>('mnx_to_ton');
  const [amount, setAmount] = useState('');
  const [settings, setSettings] = useState<SwapSettings>(DEFAULT_SETTINGS);
  const [history, setHistory] = useState<SwapTransaction[]>([]);
  const [tonPrice, setTonPrice] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const inFlight = useRef(false);

  const mnxBalance = useLiveCounter(profile?.balance ?? 0, miningRate, Boolean(profile && connected), profile?.last_mine_at, true);
  const tonBalance = profile?.ton_balance ?? 0;
  const rate = tonPrice !== null && tonPrice > 0 ? 1 / tonPrice : null;
  const configuredFee = direction === 'mnx_to_ton' ? settings.swap_fee_mnx : settings.swap_fee_ton;
  const fee = Number.isFinite(configuredFee) ? Math.max(configuredFee, REQUIRED_SWAP_FEE) : REQUIRED_SWAP_FEE;
  const fromToken = direction === 'mnx_to_ton' ? 'MNX' : 'TON';
  const toToken = direction === 'mnx_to_ton' ? 'TON' : 'MNX';
  const available = direction === 'mnx_to_ton' ? mnxBalance : tonBalance;
  const amountNumber = Number.parseFloat(amount) || 0;
  const hasEnteredAmount = amount !== '' && amountNumber > 0 && Number.isFinite(amountNumber);
  const hasValidAmount = hasEnteredAmount && amountNumber >= MIN_SWAP_AMOUNT;
  const receive = rate === null ? 0 : direction === 'mnx_to_ton' ? amountNumber * rate : amountNumber / rate;
  const total = amountNumber + fee;
  const maxAmount = Math.floor(Math.max(available - fee, 0) * 1_000_000) / 1_000_000;
  const insufficient = hasValidAmount && total > available;
  const canSwap = hasValidAmount && rate !== null && !insufficient && total > 0;

  useEffect(() => { void fetchSwapSettings().then(setSettings); }, []);

  useEffect(() => {
    if (!profile) return;
    let active = true;
    const load = async () => {
      const rows = await fetchSwapHistory(profile.id, profile.tg_id);
      if (active) setHistory(rows);
    };
    void load();
    return () => { active = false; };
  }, [profile?.id]);

  useEffect(() => {
    let active = true;
    const loadPrice = async () => {
      try {
        const { data, error } = await supabase.functions.invoke('ton-market-price');
        const price = (data as { price?: unknown } | null)?.price;
        if (active && !error && typeof price === 'number' && Number.isFinite(price) && price > 0) setTonPrice(price);
      } catch {
        // Keep the last known market price.
      }
    };
    void loadPrice();
    const interval = setInterval(loadPrice, 15000);
    return () => { active = false; clearInterval(interval); };
  }, []);

  const switchDirection = () => {
    haptic('light');
    play('tap');
    setDirection((current) => current === 'mnx_to_ton' ? 'ton_to_mnx' : 'mnx_to_ton');
    setAmount('');
    setError(null);
  };

  const handleAmountChange = (value: string) => {
    if (value === '') { setAmount(''); setError(null); return; }
    if (!/^\d*\.?\d*$/.test(value)) return;
    setAmount(value);
    setError(null);
  };

  const handleMax = () => {
    haptic('light');
    setAmount(maxAmount > 0 ? formatBalance(maxAmount) : '0');
    setError(null);
  };

  const submit = () => {
    if (!hasValidAmount) { setError(t.swap_min_error.replace('{amount}', String(MIN_SWAP_AMOUNT)).replace('{token}', fromToken)); return; }
    if (rate === null) { setError(t.swap_price_error); return; }
    if (insufficient) { setError(null); return; }
    setError(null);
    setConfirming(true);
  };

  const confirm = useCallback(async () => {
    if (!profile || inFlight.current) return;
    inFlight.current = true;
    setSubmitting(true);
    const result = await executeSwap(profile.id, profile.tg_id, direction, amountNumber, tonPrice ?? 0);
    if (amountNumber < MIN_SWAP_AMOUNT) {
      setError(t.swap_min_error.replace('{amount}', String(MIN_SWAP_AMOUNT)).replace('{token}', fromToken));
      setConfirming(false);
      setSubmitting(false);
      inFlight.current = false;
      return;
    }
    if (result.error) {
      setError(result.error);
      setConfirming(false);
      haptic('error');
      play('error');
    } else {
      setSuccess(true);
      setConfirming(false);
      setAmount('');
      await refresh();
      setHistory(await fetchSwapHistory(profile.id, profile.tg_id));
      haptic('success');
      play('success');
    }
    setSubmitting(false);
    inFlight.current = false;
  }, [amountNumber, direction, fromToken, play, profile, refresh, tonPrice]);

  if (!profile) return null;
  if (success) return <PageShell centered><div className="glass-card w-full max-w-sm rounded-3xl p-8 text-center"><div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-neon-green/10"><Check size={32} className="text-neon-green" /></div><h2 className="mb-5 text-xl font-bold text-white">{t.swap_success}</h2><button onClick={() => setSuccess(false)} className="w-full rounded-xl bg-gradient-to-r from-neon-green to-neon-cyan py-3 font-bold text-navy-300">{t.done}</button></div></PageShell>;

  if (confirming) return <PageShell><Header title={t.swap_confirm} onBack={() => setConfirming(false)} /><div className="glass-card mb-4 space-y-4 rounded-3xl p-5"><Summary label={t.swap_from} value={`${formatBalance(amountNumber)} ${fromToken}`} /><Summary label={t.swap_to} value={`${formatBalance(receive)} ${toToken}`} tone="green" /><Summary label={t.swap_fee} value={`${formatBalance(fee)} ${fromToken}`} tone="yellow" /><Summary label={t.swap_rate} value={rate === null ? t.swap_loading : direction === 'mnx_to_ton' ? `1 MNX = ${formatBalance(rate)} TON` : `1 TON = ${formatBalance(1 / rate)} MNX`} tone="cyan" /><Summary label={t.swap_total_debited} value={`${formatBalance(total)} ${fromToken}`} /></div>{error && <ErrorMessage message={error} />}<button onClick={() => void confirm()} disabled={submitting} className="w-full rounded-2xl bg-gradient-to-r from-neon-green to-neon-cyan py-4 font-bold text-navy-300 disabled:opacity-50">{submitting ? <span className="flex justify-center gap-2"><Loader2 size={18} className="animate-spin" />{t.processing_dots}</span> : t.swap_confirm}</button></PageShell>;

  const rateLabel = rate === null ? t.swap_loading_rate : direction === 'mnx_to_ton'
    ? `1 MNX = ${formatBalance(rate)} TON`
    : `1 TON = ${formatBalance(1 / rate)} MNX`;

  return <PageShell>
    <Header title={t.swap_header_title} subtitle={t.swap_header_subtitle} onBack={onBack} showSwapIcon />

    <div className="glass-card-cyan mb-4 rounded-2xl border border-neon-cyan/15 p-4 shadow-[0_12px_32px_rgba(0,180,255,0.06)]">
      <div className="grid grid-cols-2 gap-4">
        <div>
          <p className="mb-1 text-xs font-medium text-gray-500">{t.swap_ton_balance}</p>
          <p className="tabular-nums text-2xl font-bold tracking-tight text-neon-cyan">{formatBalance(tonBalance)}</p>
          <p className="mt-1 text-sm font-semibold text-neon-cyan/80">TON</p>
        </div>
        <div className="text-right">
          <p className="mb-1 text-xs font-medium text-gray-500">{t.swap_mnx_balance}</p>
          <p className="tabular-nums text-2xl font-bold tracking-tight text-white">{formatBalance(mnxBalance)}</p>
          <p className="mt-1 text-sm font-semibold text-gray-300">MNX</p>
        </div>
      </div>
    </div>

    <div className="rounded-2xl border border-neon-cyan/30 bg-navy-100/70 p-3 shadow-[0_16px_40px_rgba(0,180,255,0.08)] sm:p-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold text-gray-300">{t.swap_you_pay}</h2>
        <div className="flex items-center gap-3 text-sm text-neon-cyan">
          <span className="text-xs">{t.swap_available.replace('{amount}', formatBalance(available)).replace('{token}', fromToken)}</span>
          <button onClick={handleMax} disabled={maxAmount <= 0} className="font-bold text-neon-green underline underline-offset-2 transition-colors hover:text-white disabled:opacity-40">{t.swap_max_btn}</button>
        </div>
      </div>
      <div className="min-w-0 rounded-2xl border border-neon-cyan/40 bg-navy-50/45 p-3">
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,44%)] items-center gap-2 sm:gap-3">
          <input type="text" inputMode="decimal" value={amount} onChange={(event) => handleAmountChange(event.target.value)} placeholder="0" className="tabular-nums min-w-0 w-full bg-transparent text-2xl font-bold tracking-tight text-white outline-none placeholder:text-gray-600" />
          <button type="button" onClick={switchDirection} className="flex min-w-0 w-full max-w-full items-center justify-center gap-1.5 overflow-hidden rounded-full border border-neon-cyan/40 bg-navy-100 px-2 py-2.5 text-base font-bold text-white shadow-inner shadow-neon-cyan/10 sm:gap-2 sm:px-4">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-neon-green to-neon-cyan text-navy-300">{fromToken === 'MNX' ? 'M' : 'T'}</span>
            <span className="truncate">{fromToken}</span><ChevronDown size={18} className="shrink-0 text-neon-cyan" />
          </button>
        </div>
        <p className="mt-1 text-sm text-gray-400">≈ {hasValidAmount && receive > 0 ? formatBalance(receive) : '0.000000'} {toToken}</p>
      </div>

      <div className="relative my-5 flex items-center justify-center">
        <div className="absolute inset-x-0 h-px bg-neon-cyan/35" />
        <button type="button" onClick={switchDirection} className="relative flex h-14 w-14 items-center justify-center rounded-full border border-neon-green bg-navy-100 text-neon-green shadow-[0_0_18px_rgba(0,255,157,0.16)]" aria-label={t.swap_switch}><ArrowDownUp size={27} /></button>
      </div>

      <div className="mb-4 min-w-0 rounded-2xl border border-neon-cyan/40 bg-navy-50/45 p-3">
        <div className="mb-2 text-base font-semibold text-gray-300">{t.swap_you_receive} <span className="text-sm font-normal text-gray-500">{t.swap_estimated}</span></div>
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,44%)] items-center gap-2 sm:gap-3">
          <span className="tabular-nums min-w-0 truncate text-2xl font-bold tracking-tight text-neon-green">{hasValidAmount && receive > 0 ? formatBalance(receive) : '0.000000'}</span>
          <button type="button" onClick={switchDirection} className="flex min-w-0 w-full max-w-full items-center justify-center gap-1.5 overflow-hidden rounded-full border border-neon-cyan/40 bg-navy-100 px-2 py-2.5 text-base font-bold text-white shadow-inner shadow-neon-cyan/10 sm:gap-2 sm:px-4">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-neon-cyan to-blue-500 text-white">{toToken === 'TON' ? 'T' : 'M'}</span>
            <span className="truncate">{toToken}</span><ChevronDown size={18} className="shrink-0 text-neon-cyan" />
          </button>
        </div>
        <p className="mt-1 text-sm text-gray-400">≈ {hasValidAmount && receive > 0 ? formatBalance(receive) : '0.000000'} {toToken}</p>
      </div>

      <div className="mb-4 space-y-0 rounded-2xl border border-neon-cyan/25 bg-navy-50/30 px-3 py-2.5">
        <Info label={t.swap_exchange_rate} value={rateLabel.replace(t.swap_loading_rate, t.swap_loading)} tone="cyan" />
        <Info label={t.swap_swap_fee} value={`${formatBalance(fee)} ${fromToken}`} tone="yellow" />
        <Info label={t.swap_you_will_receive} value={`${formatBalance(receive)} ${toToken}`} tone="green" />
        <Info label={t.swap_you_will_pay} value={`${formatBalance(total)} ${fromToken}`} tone="muted" />
      </div>
      {error && <ErrorMessage message={error} />}
      {insufficient && !error && <div className="mb-4 flex items-center gap-2 rounded-xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-xs text-red-400"><AlertCircle size={14} className="shrink-0" />{direction === 'mnx_to_ton' ? t.swap_insufficient : t.swap_insufficient_ton}</div>}
      <button onClick={submit} disabled={!canSwap} className="w-full rounded-2xl bg-gradient-to-r from-neon-green to-neon-cyan py-3.5 text-base font-bold text-navy-300 shadow-neon-green-lg transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40">{t.swap_review} <ArrowRight className="ml-2 inline" size={22} /></button>
    </div>

    <div className="mt-6">
      <p className="mb-2 text-sm font-semibold text-gray-300">{t.swap_history}</p>
      {history.length === 0 ? (
        <div className="glass-card flex flex-col items-center justify-center rounded-xl border border-neon-cyan/10 p-6 text-center">
          <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-navy-50/60">
            <Clock size={20} className="text-gray-600" />
          </div>
          <p className="text-xs text-gray-500">{t.swap_no_history}</p>
        </div>
      ) : (
        <div className="space-y-2">
          {history.map((item) => {
            const itemFrom = item.direction === 'mnx_to_ton' ? 'MNX' : 'TON';
            const itemTo = item.direction === 'mnx_to_ton' ? 'TON' : 'MNX';
            return (
              <div key={item.id} className="glass-card rounded-xl border border-neon-cyan/10 p-3">
                <div className="mb-1 grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
                  <div className="flex min-w-0 items-center gap-2 whitespace-nowrap tabular-nums text-xs font-bold text-white">
                    <span className="min-w-0 truncate">{formatBalance(item.amount_in)} {itemFrom}</span>
                    <ArrowRight size={14} className="shrink-0 text-gray-400" aria-hidden="true" />
                    <span className="min-w-0 truncate text-right">{formatBalance(item.amount_out)} {itemTo}</span>
                  </div>
                  <SwapStatusBadge status={item.status} t={t} />
                </div>
                <div className="flex items-center justify-between">
                  <DirectionLabel from={itemFrom} to={itemTo} className="text-[10px] font-semibold text-neon-cyan" />
                  <p className="text-[10px] text-gray-600">{formatDateTime(item.created_at)}</p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  </PageShell>;
}

function DirectionLabel({ from, to, className = '' }: { from: string; to: string; className?: string }) { return <span className={`inline-flex items-center justify-center gap-1 whitespace-nowrap ${className}`}><span>{from}</span><span className="inline-flex w-3 shrink-0 justify-center"><ArrowRight size={12} strokeWidth={2.5} aria-hidden="true" /></span><span>{to}</span></span>; }

function SwapStatusBadge({ status, t }: { status: 'completed' | 'failed'; t: ReturnType<typeof useLanguage>['t'] }) {
  if (status === 'completed') return <span className="flex items-center gap-1 text-[10px] font-bold text-neon-green"><Check size={10} /> {t.swap_status_completed}</span>;
  return <span className="flex items-center gap-1 text-[10px] font-bold text-red-400"><XCircle size={10} /> {t.swap_status_failed}</span>;
}

function Header({ title, subtitle, onBack, showSwapIcon = false }: { title: ReactNode; subtitle?: string; onBack?: () => void; showSwapIcon?: boolean }) { return <div className="mb-6 flex items-center gap-3">{onBack && <button onClick={onBack} className="rounded-xl p-2 glass-card btn-press"><ArrowLeft size={20} className="text-neon-green" /></button>}{showSwapIcon && <ArrowLeftRight size={42} strokeWidth={2.5} className="shrink-0 text-neon-cyan" /> }<div className="min-w-0"><h1 className="text-2xl font-bold leading-tight gradient-text">{title}</h1>{subtitle && <p className="gradient-text mt-1 text-xs font-semibold tracking-wide">{subtitle}</p>}</div></div>; }
function Summary({ label, value, tone = 'white' }: { label: string; value: string; tone?: 'white' | 'green' | 'yellow' | 'cyan' }) { const colors = { white: 'text-white', green: 'text-neon-green', yellow: 'text-yellow-400', cyan: 'text-neon-cyan' }; return <div className="flex justify-between"><span className="text-sm text-gray-500">{label}</span><span className={`numeric-display tabular-nums font-bold ${colors[tone]}`}>{value}</span></div>; }
function Info({ label, value, tone, icon }: { label: string; value: string; tone: 'cyan' | 'yellow' | 'green' | 'muted'; icon?: ReactNode }) { const colors = { cyan: 'text-neon-cyan', yellow: 'text-yellow-400', green: 'text-neon-green', muted: 'text-gray-400' }; return <div className="flex items-center justify-between text-[11px]"><span className="flex items-center gap-1 text-gray-500">{icon}{label}</span><span className={`numeric-display tabular-nums font-medium ${colors[tone]}`}>{value}</span></div>; }
function ErrorMessage({ message }: { message: string }) { return <div className="mb-3 flex items-start gap-2 rounded-xl border border-red-500/20 bg-red-500/10 p-3 text-red-400"><AlertCircle size={15} className="mt-0.5 shrink-0" /><p className="text-sm">{message}</p></div>; }
