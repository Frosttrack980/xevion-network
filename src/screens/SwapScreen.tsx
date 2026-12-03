import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useProfile } from '@/hooks/useProfile';
import { useLanguage } from '@/hooks/useLanguage';
import { useSound } from '@/hooks/useSound';
import { useWallet } from '@/hooks/useWallet';
import { executeSwap, fetchSwapHistory, fetchSwapSettingsResult } from '@/lib/api';
import { createAsyncCoalescer, promiseWithTimeout } from '@/lib/requestCache';
import { formatBalance, formatDateTime } from '@/lib/format';
import { computeMaxSwapInput, computeSwapPreview, DEFAULT_SWAP_SETTINGS } from '@/lib/swapHelpers';
import { haptic } from '@/lib/telegram';
import { supabase } from '@/lib/supabase';
import type { SwapDirection, SwapSettings, SwapTransaction } from '@/lib/supabase';
import { PageShell } from '@/components/PageShell';
import { useLiveCounter } from '@/hooks/useLiveCounter';
import { AlertCircle, ArrowDownUp, ArrowLeft, ArrowLeftRight, ArrowRight, Check, ChevronDown, Clock, Loader2, XCircle } from 'lucide-react';

type Direction = SwapDirection;

const PRICE_FALLBACK_TIMEOUT_MS = 4500;
const liveTonPriceCoalescer = createAsyncCoalescer<number | null>(15_000, 2);

function isValidPrice(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= 1_000_000;
}

async function fetchJsonPrice(url: string): Promise<unknown | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), PRICE_FALLBACK_TIMEOUT_MS);
  try {
    const response = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
    if (!response.ok) return null;
    return await response.json().catch(() => null);
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

async function loadLiveTonPriceUncached(): Promise<number | null> {
  try {
    const { data, error } = await promiseWithTimeout(
      supabase.functions.invoke('ton-market-price', { method: 'GET' }),
      PRICE_FALLBACK_TIMEOUT_MS,
      'Price lookup timed out',
    );
    const edgePrice = (data as { price?: unknown } | null)?.price;
    if (!error && isValidPrice(edgePrice)) return edgePrice;
  } catch {
    // Fall through to direct public feeds if edge function fails or is rate-limited.
  }

  const tonapi = await fetchJsonPrice('https://tonapi.io/v2/rates?tokens=ton&currencies=usd') as {
    rates?: { TON?: { prices?: { USD?: unknown } } };
  } | null;
  const tonapiPrice = tonapi?.rates?.TON?.prices?.USD;
  if (isValidPrice(tonapiPrice)) return tonapiPrice;

  const coingecko = await fetchJsonPrice('https://api.coingecko.com/api/v3/simple/price?ids=the-open-network&vs_currencies=usd') as {
    ['the-open-network']?: { usd?: unknown };
  } | null;
  const cgPrice = coingecko?.['the-open-network']?.usd;
  if (isValidPrice(cgPrice)) return cgPrice;

  const binance = await fetchJsonPrice('https://api.binance.com/api/v3/ticker/price?symbol=TONUSDT') as {
    price?: unknown;
  } | null;
  const binancePrice = typeof binance?.price === 'string' || typeof binance?.price === 'number'
    ? Number(binance.price)
    : NaN;
  if (isValidPrice(binancePrice)) return binancePrice;

  return null;
}

function fetchLiveTonPrice(forceRefresh = false): Promise<number | null> {
  return liveTonPriceCoalescer.run(
    'ton-usd',
    loadLiveTonPriceUncached,
    {
      bypassCache: forceRefresh,
      shouldCache: (price) => price !== null,
    },
  );
}

export function SwapScreen({ onBack, isActive = true }: { onBack: () => void; isActive?: boolean }) {
  const { profile, refresh, miningRate } = useProfile();
  const { connected } = useWallet();
  const { t } = useLanguage();
  const { play } = useSound();
  const [direction, setDirection] = useState<Direction>('mnx_to_ton');
  const [amount, setAmount] = useState('');
  const [settings, setSettings] = useState<SwapSettings>(DEFAULT_SWAP_SETTINGS);
  const [history, setHistory] = useState<SwapTransaction[]>([]);
  const [tonPrice, setTonPrice] = useState<number | null>(null);
  const [priceLoadFailed, setPriceLoadFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const inFlight = useRef(false);

  const mnxBalance = useLiveCounter(profile?.balance ?? 0, miningRate, Boolean(profile && connected), profile?.last_mine_at, true);
  const tonBalance = profile?.ton_balance ?? 0;
  const fromToken = direction === 'mnx_to_ton' ? 'AVX' : 'TON';
  const toToken = direction === 'mnx_to_ton' ? 'TON' : 'AVX';
  const available = direction === 'mnx_to_ton' ? mnxBalance : tonBalance;
  const amountNumber = Number.parseFloat(amount) || 0;
  const swapsDisabled = !settings.swaps_enabled;
  const minSwapAmount = settings.min_swap_amount;
  const maxSwapLimit = settings.max_swap_amount;

  const preview = computeSwapPreview({
    direction,
    amountIn: amountNumber,
    settings,
    tonMarketPriceUsd: tonPrice,
  });

  const displayRate = preview.displayRate;
  const fee = preview.fee;
  const receive = preview.amountOut;
  const total = preview.totalDeduct;
  const maxAmount = computeMaxSwapInput(available, direction, settings);

  const hasEnteredAmount = amount !== '' && amountNumber > 0 && Number.isFinite(amountNumber);
  const belowMin = hasEnteredAmount && amountNumber < minSwapAmount;
  const aboveMax = hasEnteredAmount && maxSwapLimit !== null && amountNumber > maxSwapLimit;
  const hasValidAmount = hasEnteredAmount && !belowMin && !aboveMax;
  const insufficient = hasValidAmount && total > available;
  const canSwap = !swapsDisabled && hasValidAmount && displayRate !== null && !insufficient && total > 0 && receive > 0;

  useEffect(() => {
    if (!isActive) return;
    let active = true;
    void fetchSwapSettingsResult().then(({ data }) => {
      if (active) setSettings(data);
    });
    return () => { active = false; };
  }, [isActive]);

  useEffect(() => {
    if (!profile || !isActive) return;
    let active = true;
    const load = async () => {
      const rows = await fetchSwapHistory(profile.id, profile.tg_id);
      if (active) setHistory(rows);
    };
    void load();
    return () => { active = false; };
  }, [profile?.id, profile?.tg_id, isActive]);

  const loadPrice = useCallback(async (forceRefresh = false) => {
    const price = await fetchLiveTonPrice(forceRefresh);
    if (price !== null) {
      setTonPrice(price);
      setPriceLoadFailed(false);
      return true;
    }
    setPriceLoadFailed(true);
    return false;
  }, []);

  const hasTonPrice = tonPrice !== null;

  useEffect(() => {
    if (!isActive || settings.rate_mode !== 'market') {
      if (settings.rate_mode === 'fixed') {
        setPriceLoadFailed(false);
      }
      return;
    }
    let active = true;
    const tick = async () => {
      if (!active || document.visibilityState !== 'visible') return;
      await loadPrice();
    };
    void tick();
    const interval = window.setInterval(() => {
      void tick();
    }, hasTonPrice ? 15000 : 8000);
    const onResume = () => {
      if (document.visibilityState === 'visible') {
        void tick();
      }
    };
    document.addEventListener('visibilitychange', onResume);
    return () => {
      active = false;
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onResume);
    };
  }, [isActive, loadPrice, hasTonPrice, settings.rate_mode]);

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
    if (swapsDisabled) { setError(t.swap_disabled_notice); return; }
    if (!hasEnteredAmount || belowMin) {
      setError(t.swap_min_error.replace('{amount}', String(minSwapAmount)).replace('{token}', fromToken));
      return;
    }
    if (aboveMax && maxSwapLimit !== null) {
      setError(t.swap_max_error.replace('{amount}', String(maxSwapLimit)).replace('{token}', fromToken));
      return;
    }
    if (displayRate === null) { setError(t.swap_price_error); return; }
    if (insufficient) { setError(null); return; }
    setError(null);
    setConfirming(true);
  };

  const confirm = useCallback(async () => {
    if (!profile || inFlight.current) return;
    if (!settings.swaps_enabled) {
      setError(t.swap_disabled_notice);
      setConfirming(false);
      return;
    }
    if (amountNumber < settings.min_swap_amount) {
      setError(t.swap_min_error.replace('{amount}', String(settings.min_swap_amount)).replace('{token}', fromToken));
      setConfirming(false);
      return;
    }
    if (settings.max_swap_amount !== null && amountNumber > settings.max_swap_amount) {
      setError(t.swap_max_error.replace('{amount}', String(settings.max_swap_amount)).replace('{token}', fromToken));
      setConfirming(false);
      return;
    }
    inFlight.current = true;
    setSubmitting(true);
    const result = await executeSwap(profile.id, profile.tg_id, direction, amountNumber, tonPrice ?? 0);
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
  }, [amountNumber, direction, fromToken, play, profile, refresh, settings, t.swap_disabled_notice, t.swap_max_error, t.swap_min_error, tonPrice]);

  if (!profile) return null;
  if (success) return <PageShell centered><div className="glass-card-cyan w-full max-w-sm rounded-3xl p-8 text-center"><div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-500/10 border border-emerald-500/25"><Check size={32} className="text-emerald-400" /></div><h2 className="mb-5 text-xl font-bold text-white">{t.swap_success}</h2><button onClick={() => setSuccess(false)} className="w-full rounded-xl btn-aurevix-primary py-3 font-bold">{t.done}</button></div></PageShell>;

  const feeLabel = settings.fee_type === 'percentage'
    ? `${formatBalance(fee)} ${fromToken} (${settings.fee_percentage}%)`
    : `${formatBalance(fee)} ${fromToken}`;

  const rateLabel = displayRate === null
    ? t.swap_loading_rate
    : direction === 'mnx_to_ton'
      ? `1 AVX = ${formatBalance(displayRate)} TON`
      : `1 TON = ${formatBalance(displayRate)} AVX`;

  if (confirming) return <PageShell><Header title={t.swap_confirm} onBack={() => setConfirming(false)} /><div className="glass-card mb-4 space-y-4 rounded-3xl p-5"><Summary label={t.swap_from} value={`${formatBalance(amountNumber)} ${fromToken}`} /><Summary label={t.swap_to} value={`${formatBalance(receive)} ${toToken}`} tone="green" /><Summary label={t.swap_fee} value={feeLabel} tone="yellow" /><Summary label={t.swap_rate} value={displayRate === null ? t.swap_loading : rateLabel} tone="cyan" /><Summary label={t.swap_total_debited} value={`${formatBalance(total)} ${fromToken}`} /></div>{error && <ErrorMessage message={error} />}<button onClick={() => void confirm()} disabled={submitting} className="w-full rounded-2xl btn-aurevix-primary py-4 font-bold disabled:opacity-50">{submitting ? <span className="flex justify-center gap-2"><Loader2 size={18} className="animate-spin" />{t.processing_dots}</span> : t.swap_confirm}</button></PageShell>;

  return <PageShell>
    <Header title={t.swap_header_title} subtitle={t.swap_header_subtitle} onBack={onBack} showSwapIcon />

    <div className="glass-card-cyan mb-4 rounded-2xl border border-aurevix-electric/25 p-4">
      <div className="grid grid-cols-2 gap-4">
        <div className="min-w-0">
          <p className="mb-1 text-xs font-medium text-gray-500 truncate">{t.swap_ton_balance}</p>
          <p className="tabular-nums text-xl sm:text-2xl font-bold tracking-tight text-aurevix-sky break-all">{formatBalance(tonBalance)}</p>
          <p className="mt-1 text-sm font-semibold text-aurevix-sky/80">TON</p>
        </div>
        <div className="min-w-0 text-right">
          <p className="mb-1 text-xs font-medium text-gray-500 truncate">{t.swap_mnx_balance}</p>
          <p className="tabular-nums text-xl sm:text-2xl font-bold tracking-tight text-white break-all">{formatBalance(mnxBalance)}</p>
          <p className="mt-1 text-sm font-semibold text-aurevix-silver">AVX</p>
        </div>
      </div>
    </div>

    {swapsDisabled && (
      <div className="mb-4 flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
        <AlertCircle size={15} className="shrink-0 text-amber-400" />
        <span>{t.swap_disabled_notice}</span>
      </div>
    )}

    <div className="glass-card rounded-2xl border border-aurevix-electric/30 p-3 sm:p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h2 className="text-base font-semibold text-gray-300 shrink-0">{t.swap_you_pay}</h2>
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-sm text-aurevix-sky min-w-0">
          <span className="text-xs break-words">{t.swap_available.replace('{amount}', formatBalance(available)).replace('{token}', fromToken)}</span>
          <button onClick={handleMax} disabled={maxAmount <= 0 || swapsDisabled} className="font-bold text-aurevix-electric underline underline-offset-2 transition-colors hover:text-aurevix-sky disabled:opacity-40 shrink-0">{t.swap_max_btn}</button>
        </div>
      </div>
      <div className="min-w-0 rounded-2xl border border-aurevix-silver/20 bg-navy-200/70 p-3">
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,44%)] items-center gap-2 sm:gap-3">
          <input type="text" inputMode="decimal" value={amount} onChange={(event) => handleAmountChange(event.target.value)} placeholder="0" disabled={swapsDisabled} className="tabular-nums min-w-0 w-full bg-transparent text-2xl font-bold tracking-tight text-white outline-none placeholder:text-gray-600 disabled:opacity-50" />
          <button type="button" onClick={switchDirection} className="flex min-w-0 w-full max-w-full items-center justify-center gap-1.5 overflow-hidden rounded-full border border-aurevix-electric/40 bg-navy-100 px-2 py-2.5 text-base font-bold text-white sm:gap-2 sm:px-4">
            <span className="text-on-accent flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-aurevix-electric to-aurevix-deep border border-aurevix-sky/40">{fromToken === 'AVX' ? 'A' : 'T'}</span>
            <span className="truncate">{fromToken}</span><ChevronDown size={18} className="shrink-0 text-aurevix-sky" />
          </button>
        </div>
        <p className="mt-1 text-sm text-gray-400">≈ {hasValidAmount && receive > 0 ? formatBalance(receive) : '0.000000'} {toToken}</p>
      </div>

      <div className="relative my-5 flex items-center justify-center">
        <div className="absolute inset-x-0 h-px bg-aurevix-silver/20" />
        <button type="button" onClick={switchDirection} className="relative flex h-12 w-12 items-center justify-center rounded-full border border-aurevix-electric bg-navy-200 text-aurevix-sky shadow-aurevix hover:border-aurevix-sky transition-colors" aria-label={t.swap_switch}><ArrowDownUp size={22} /></button>
      </div>

      <div className="mb-4 min-w-0 rounded-2xl border border-aurevix-silver/20 bg-navy-200/70 p-3">
        <div className="mb-2 text-base font-semibold text-gray-300">{t.swap_you_receive} <span className="text-sm font-normal text-gray-500">{t.swap_estimated}</span></div>
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,44%)] items-center gap-2 sm:gap-3">
          <span className="tabular-nums min-w-0 truncate text-2xl font-bold tracking-tight text-emerald-400">{hasValidAmount && receive > 0 ? formatBalance(receive) : '0.000000'}</span>
          <button type="button" onClick={switchDirection} className="flex min-w-0 w-full max-w-full items-center justify-center gap-1.5 overflow-hidden rounded-full border border-aurevix-electric/40 bg-navy-100 px-2 py-2.5 text-base font-bold text-white sm:gap-2 sm:px-4">
            <span className="text-on-accent flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-aurevix-sky to-aurevix-electric">{toToken === 'TON' ? 'T' : 'A'}</span>
            <span className="truncate">{toToken}</span><ChevronDown size={18} className="shrink-0 text-aurevix-sky" />
          </button>
        </div>
        <p className="mt-1 text-sm text-gray-400">≈ {hasValidAmount && receive > 0 ? formatBalance(receive) : '0.000000'} {toToken}</p>
      </div>

      <div className="mb-4 space-y-1 rounded-2xl border border-aurevix-silver/15 bg-navy-300/60 px-3.5 py-2.5">
        <Info label={t.swap_exchange_rate} value={displayRate === null && priceLoadFailed ? '—' : rateLabel.replace(t.swap_loading_rate, t.swap_loading)} tone={displayRate === null && priceLoadFailed ? 'yellow' : 'cyan'} />
        <Info label={t.swap_swap_fee} value={feeLabel} tone="yellow" />
        <Info label={t.swap_you_will_receive} value={`${formatBalance(receive)} ${toToken}`} tone="green" />
        <Info label={t.swap_you_will_pay} value={`${formatBalance(total)} ${fromToken}`} tone="muted" />
      </div>
      {displayRate === null && settings.rate_mode === 'market' && priceLoadFailed && !error && (
        <div className="mb-4 flex items-center justify-between gap-2 rounded-xl border border-amber-500/20 bg-amber-500/10 px-4 py-3 text-xs text-amber-300">
          <span className="flex items-center gap-2"><AlertCircle size={14} className="shrink-0" />{t.swap_price_error}</span>
          <button type="button" onClick={() => void loadPrice(true)} className="shrink-0 font-bold underline underline-offset-2 hover:text-white">{t.retry}</button>
        </div>
      )}
      {error && <ErrorMessage message={error} />}
      {!error && belowMin && <div className="mb-4 flex items-center gap-2 rounded-xl border border-amber-500/20 bg-amber-500/10 px-4 py-3 text-xs text-amber-300"><AlertCircle size={14} className="shrink-0" />{t.swap_min_error.replace('{amount}', String(minSwapAmount)).replace('{token}', fromToken)}</div>}
      {!error && aboveMax && maxSwapLimit !== null && <div className="mb-4 flex items-center gap-2 rounded-xl border border-amber-500/20 bg-amber-500/10 px-4 py-3 text-xs text-amber-300"><AlertCircle size={14} className="shrink-0" />{t.swap_max_error.replace('{amount}', String(maxSwapLimit)).replace('{token}', fromToken)}</div>}
      {insufficient && !error && <div className="mb-4 flex items-center gap-2 rounded-xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-xs text-red-400"><AlertCircle size={14} className="shrink-0" />{direction === 'mnx_to_ton' ? t.swap_insufficient : t.swap_insufficient_ton}</div>}
      <button onClick={submit} disabled={!canSwap} className="w-full rounded-2xl btn-aurevix-primary py-3.5 text-base font-bold transition-all disabled:cursor-not-allowed disabled:opacity-40">{t.swap_review} <ArrowRight className="ml-2 inline" size={20} /></button>
    </div>

    <div className="mt-6">
      <p className="mb-2 text-sm font-semibold text-gray-300">{t.swap_history}</p>
      {history.length === 0 ? (
        <div className="glass-card flex flex-col items-center justify-center rounded-xl border border-aurevix-silver/15 p-6 text-center">
          <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-navy-100/70">
            <Clock size={20} className="text-gray-600" />
          </div>
          <p className="text-xs text-gray-500">{t.swap_no_history}</p>
        </div>
      ) : (
        <div className="space-y-2">
          {history.map((item) => {
            const itemFrom = item.direction === 'mnx_to_ton' ? 'AVX' : 'TON';
            const itemTo = item.direction === 'mnx_to_ton' ? 'TON' : 'AVX';
            return (
              <div key={item.id} className="glass-card rounded-xl border border-aurevix-silver/15 p-3">
                <div className="mb-1 grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
                  <div className="flex min-w-0 items-center gap-2 whitespace-nowrap tabular-nums text-xs font-bold text-white">
                    <span className="min-w-0 truncate">{formatBalance(item.amount_in)} {itemFrom}</span>
                    <ArrowRight size={14} className="shrink-0 text-gray-400" aria-hidden="true" />
                    <span className="min-w-0 truncate text-right">{formatBalance(item.amount_out)} {itemTo}</span>
                  </div>
                  <SwapStatusBadge status={item.status} t={t} />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <DirectionLabel from={itemFrom} to={itemTo} className="text-[10px] font-semibold text-aurevix-sky" />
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
  if (status === 'completed') return <span className="flex items-center gap-1 text-[10px] font-bold text-emerald-400"><Check size={10} /> {t.swap_status_completed}</span>;
  return <span className="flex items-center gap-1 text-[10px] font-bold text-red-400"><XCircle size={10} /> {t.swap_status_failed}</span>;
}

function Header({ title, subtitle, onBack, showSwapIcon = false }: { title: ReactNode; subtitle?: string; onBack?: () => void; showSwapIcon?: boolean }) { return <div className="mb-6 flex items-center gap-3">{onBack && <button onClick={onBack} className="rounded-xl p-2 glass-card btn-press shrink-0"><ArrowLeft size={20} className="text-aurevix-sky" /></button>}{showSwapIcon && <ArrowLeftRight size={36} strokeWidth={2.2} className="shrink-0 text-aurevix-sky" /> }<div className="min-w-0 flex-1"><h1 className="text-2xl font-bold leading-tight gradient-text">{title}</h1>{subtitle && <p className="text-aurevix-silver/80 mt-1 text-xs font-medium tracking-wide">{subtitle}</p>}</div></div>; }
function Summary({ label, value, tone = 'white' }: { label: string; value: string; tone?: 'white' | 'green' | 'yellow' | 'cyan' }) { const colors = { white: 'text-white', green: 'text-emerald-400', yellow: 'text-amber-400', cyan: 'text-aurevix-sky' }; return <div className="flex justify-between gap-3"><span className="text-sm text-gray-500 shrink-0">{label}</span><span className={`numeric-display tabular-nums font-bold text-right break-words ${colors[tone]}`}>{value}</span></div>; }
function Info({ label, value, tone, icon }: { label: string; value: string; tone: 'cyan' | 'yellow' | 'green' | 'muted'; icon?: ReactNode }) { const colors = { cyan: 'text-aurevix-sky', yellow: 'text-amber-400', green: 'text-emerald-400', muted: 'text-gray-400' }; return <div className="flex items-center justify-between gap-3 text-[11px]"><span className="flex items-center gap-1 text-gray-500 min-w-0">{icon}{label}</span><span className={`numeric-display tabular-nums font-medium text-right shrink-0 ${colors[tone]}`}>{value}</span></div>; }
function ErrorMessage({ message }: { message: string }) { return <div className="mb-3 flex items-start gap-2 rounded-xl border border-red-500/20 bg-red-500/10 p-3 text-red-400"><AlertCircle size={15} className="mt-0.5 shrink-0" /><p className="text-sm">{message}</p></div>; }
