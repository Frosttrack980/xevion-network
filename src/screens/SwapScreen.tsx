import { useCallback, useEffect, useRef, useState } from 'react';
import { useProfile } from '@/hooks/useProfile';
import { useLanguage } from '@/hooks/useLanguage';
import { useSound } from '@/hooks/useSound';
import { useWallet } from '@/hooks/useWallet';
import { executeSwap, fetchSwapHistoryResult, fetchSwapSettingsResult } from '@/lib/api';
import { copyText } from '@/lib/clipboard';
import { createAsyncCoalescer, promiseWithTimeout } from '@/lib/requestCache';
import { formatBalance, formatDateTime } from '@/lib/format';
import {
  computeMaxSwapInput,
  computeSwapPreview,
  DEFAULT_SWAP_SETTINGS,
  formatSwapTxRef,
  formatUsdPrice,
  resolveHistoricalSwapRate,
} from '@/lib/swapHelpers';
import { haptic } from '@/lib/telegram';
import { translateApiError } from '@/lib/localizeDynamic';
import { supabase } from '@/lib/supabase';
import type { SwapDirection, SwapSettings, SwapTransaction } from '@/lib/supabase';
import { PageShell } from '@/components/PageShell';
import { ScreenHeader } from '@/components/ScreenHeader';
import { AssetBadge, AvxMark, TonMark } from '@/components/xevion/AssetMark';
import { XevionLoader } from '@/components/xevion/XevionLoader';
import { AnimatedCheck, KineticBurst } from '@/components/xevion/KineticBurst';
import { getXevionCopy } from '@/lib/xevionCopy';
import { useLiveCounter } from '@/hooks/useLiveCounter';
import {
  AlertCircle,
  ArrowDownUp,
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';

type Direction = SwapDirection;

const PRICE_FALLBACK_TIMEOUT_MS = 4500;
const SETTINGS_REFRESH_INTERVAL_MS = 15_000;
const SWAP_HISTORY_PAGE_SIZE = 5;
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
    // Fall through to public feeds.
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
  const { t, lang } = useLanguage();
  const { play } = useSound();
  const copy = getXevionCopy(lang);
  const [direction, setDirection] = useState<Direction>('mnx_to_ton');
  const [amount, setAmount] = useState('');
  const [settings, setSettings] = useState<SwapSettings>(DEFAULT_SWAP_SETTINGS);
  const [history, setHistory] = useState<SwapTransaction[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyRefreshing, setHistoryRefreshing] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historyPage, setHistoryPage] = useState(1);
  const [copiedTxId, setCopiedTxId] = useState<string | null>(null);
  const [tonPrice, setTonPrice] = useState<number | null>(null);
  const [priceRefreshing, setPriceRefreshing] = useState(false);
  const [priceLoadFailed, setPriceLoadFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const inFlight = useRef(false);
  const lastSettingsSyncRef = useRef(0);
  const historyLoadedRef = useRef(false);

  const mnxBalance = useLiveCounter(profile?.balance ?? 0, miningRate, Boolean(profile && connected), profile?.last_mine_at, true);
  const tonBalance = profile?.ton_balance ?? 0;
  const fromToken: 'AVX' | 'TON' = direction === 'mnx_to_ton' ? 'AVX' : 'TON';
  const toToken: 'AVX' | 'TON' = direction === 'mnx_to_ton' ? 'TON' : 'AVX';
  const available = direction === 'mnx_to_ton' ? mnxBalance : tonBalance;
  const receiveAvailable = direction === 'mnx_to_ton' ? tonBalance : mnxBalance;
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

  const loadSettings = useCallback(async (force = false) => {
    const now = Date.now();
    if (!force && now - lastSettingsSyncRef.current < 1000) return;
    lastSettingsSyncRef.current = now;
    const result = await fetchSwapSettingsResult();
    if (!result.error) {
      setSettings(result.data);
    }
  }, []);

  const profileId = profile?.id;
  const profileTgId = profile?.tg_id;

  const loadHistory = useCallback(async (options?: { bypassCache?: boolean; isManual?: boolean; resetPage?: boolean }) => {
    if (!profileId || profileTgId === undefined) return;
    if (options?.isManual) {
      setHistoryRefreshing(true);
    } else if (!historyLoadedRef.current) {
      setHistoryLoading(true);
    }
    const result = await fetchSwapHistoryResult(profileId, profileTgId, {
      bypassCache: options?.bypassCache,
    });
    if (result.error) {
      setHistoryError(t.swap_history_error);
    } else {
      historyLoadedRef.current = true;
      setHistory(result.data);
      setHistoryError(null);
      if (options?.resetPage) {
        setHistoryPage(1);
      }
    }
    setHistoryLoading(false);
    setHistoryRefreshing(false);
  }, [profileId, profileTgId, t.swap_history_error]);

  useEffect(() => {
    if (!isActive) return;
    let active = true;
    const sync = () => {
      if (!active || document.visibilityState !== 'visible') return;
      void loadSettings();
    };
    void loadSettings(true);
    const interval = window.setInterval(sync, SETTINGS_REFRESH_INTERVAL_MS);
    const onResume = () => {
      if (document.visibilityState === 'visible') {
        void loadSettings(true);
      }
    };
    document.addEventListener('visibilitychange', onResume);
    window.addEventListener('focus', onResume);
    window.addEventListener('pageshow', onResume);
    return () => {
      active = false;
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onResume);
      window.removeEventListener('focus', onResume);
      window.removeEventListener('pageshow', onResume);
    };
  }, [isActive, loadSettings]);

  useEffect(() => {
    if (!profileId || profileTgId === undefined || !isActive) return;
    let active = true;
    if (!historyLoadedRef.current) {
      setHistoryLoading(true);
    }
    void fetchSwapHistoryResult(profileId, profileTgId).then((result) => {
      if (!active) return;
      if (result.error) {
        setHistoryError(t.swap_history_error);
      } else {
        historyLoadedRef.current = true;
        setHistory(result.data);
        setHistoryError(null);
      }
      setHistoryLoading(false);
    });
    return () => { active = false; };
  }, [profileId, profileTgId, isActive, t.swap_history_error]);

  useEffect(() => {
    const totalPages = Math.max(1, Math.ceil(history.length / SWAP_HISTORY_PAGE_SIZE));
    setHistoryPage((current) => Math.min(Math.max(1, current), totalPages));
  }, [history.length]);

  const loadPrice = useCallback(async (forceRefresh = false) => {
    if (forceRefresh) setPriceRefreshing(true);
    const price = await fetchLiveTonPrice(forceRefresh);
    if (forceRefresh) setPriceRefreshing(false);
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

  const setExactDirection = (next: Direction) => {
    if (next === direction) return;
    haptic('light');
    play('tap');
    setDirection(next);
    setAmount('');
    setError(null);
  };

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

  const applyFraction = (fraction: number) => {
    haptic('light');
    play('tap');
    const nextVal = Math.max(0, maxAmount * fraction);
    setAmount(nextVal > 0 ? formatBalance(nextVal) : '0');
    setError(null);
  };

  const handleMax = () => applyFraction(1);

  const handleCopyTxRef = async (txId: string) => {
    const copied = await copyText(txId);
    if (!copied) return;
    haptic('light');
    setCopiedTxId(txId);
    window.setTimeout(() => {
      setCopiedTxId((current) => (current === txId ? null : current));
    }, 1800);
  };

  const handleRefreshHistory = async () => {
    haptic('light');
    await Promise.all([
      loadSettings(true),
      loadHistory({ bypassCache: true, isManual: true }),
    ]);
  };

  const submit = () => {
    void loadSettings(true);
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
      setError(translateApiError(result.error, t));
      setConfirming(false);
      void loadSettings(true);
      haptic('error');
      play('error');
    } else {
      setSuccess(true);
      setConfirming(false);
      setAmount('');
      await Promise.all([
        refresh(),
        loadSettings(true),
        loadHistory({ bypassCache: true, resetPage: true }),
      ]);
      haptic('success');
      play('success');
    }
    setSubmitting(false);
    inFlight.current = false;
  }, [amountNumber, direction, fromToken, loadHistory, loadSettings, play, profile, refresh, settings, t, tonPrice]);

  if (!profile) return null;

  const feeLabel = settings.fee_type === 'percentage'
    ? `${formatBalance(fee)} ${fromToken} (${settings.fee_percentage}%)`
    : `${formatBalance(fee)} ${fromToken}`;

  const rateLabel = displayRate === null
    ? t.swap_loading_rate
    : direction === 'mnx_to_ton'
      ? `1 AVX = ${formatBalance(displayRate)} TON`
      : `1 TON = ${formatBalance(displayRate)} AVX`;

  const executionModeLabel = settings.rate_mode === 'market' ? copy.swap_mode_market : copy.swap_mode_fixed;
  const limitsLabel = maxSwapLimit !== null
    ? `${formatBalance(minSwapAmount)} – ${formatBalance(maxSwapLimit)} ${fromToken}`
    : `>= ${formatBalance(minSwapAmount)} ${fromToken}`;

  if (success) {
    return (
      <PageShell centered>
        <div className="xvn-desk-panel w-full max-w-md rounded-2xl p-7 text-center xvn-pop-in relative overflow-hidden">
          <div className="relative mx-auto mb-4 flex h-16 w-16 items-center justify-center">
            <KineticBurst active tone="emerald" size={140} />
            <div className="relative z-10 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/15 border border-emerald-500/35 xvn-pop-in">
              <AnimatedCheck size={28} className="text-emerald-400" />
            </div>
          </div>
          <p className="xvn-kicker-label text-emerald-400 mb-1.5">{copy.vault_convert}</p>
          <h2 className="font-display mb-5 text-xl font-bold text-white">{t.swap_success}</h2>
          <button
            type="button"
            onClick={() => setSuccess(false)}
            className="w-full min-h-[48px] rounded-xl btn-xvn-primary py-3 text-sm font-bold btn-press"
          >
            {t.done}
          </button>
        </div>
      </PageShell>
    );
  }

  if (confirming) {
    return (
      <PageShell>
        <ScreenHeader
          kicker={`${copy.vault_title} · ${executionModeLabel}`}
          title={t.swap_confirm}
          onBack={() => setConfirming(false)}
        />
        <div className="max-w-xl mx-auto space-y-5 xvn-reveal">
          <div className="xvn-desk-panel rounded-2xl overflow-hidden">
            {/* Ticket Masthead */}
            <div className="px-5 py-3.5 border-b xvn-hairline-border bg-[var(--xvn-surface-inset)] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <ShieldCheck size={16} className="text-xvn-volt shrink-0" />
                <span className="font-mono text-xs font-bold uppercase tracking-wider text-white">
                  {fromToken} / {toToken}
                </span>
              </div>
              <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-xvn-volt">
                {executionModeLabel}
              </span>
            </div>

            {/* Two-Leg Conversion Bridge */}
            <div className="p-5 grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-center gap-4 border-b xvn-hairline-border">
              <div className="xvn-desk-inset rounded-lg p-3.5 min-w-0">
                <p className="xvn-kicker-label mb-1.5">{t.swap_from}</p>
                <div className="flex items-center justify-between gap-2">
                  <AssetBadge asset={fromToken} size={22} />
                  <span className="font-mono text-base font-bold text-white tabular-nums truncate">
                    {formatBalance(amountNumber)}
                  </span>
                </div>
              </div>

              <div className="hidden sm:flex items-center justify-center w-8 h-8 rounded-md border xvn-hairline-border text-xvn-volt">
                <ArrowRight size={15} />
              </div>

              <div className="xvn-desk-inset rounded-lg p-3.5 min-w-0 border-emerald-500/25">
                <p className="xvn-kicker-label mb-1.5">{t.swap_to}</p>
                <div className="flex items-center justify-between gap-2">
                  <AssetBadge asset={toToken} size={22} />
                  <span className="font-mono text-base font-bold text-emerald-400 tabular-nums truncate">
                    +{formatBalance(receive)}
                  </span>
                </div>
              </div>
            </div>

            {/* Ticket Details */}
            <div className="px-5 py-2 xvn-divide-hairline">
              <TicketRow label={t.swap_rate} value={displayRate === null ? t.swap_loading : rateLabel} tone="cyan" />
              <TicketRow label={t.swap_fee} value={feeLabel} tone="yellow" />
              <TicketRow label={t.swap_total_debited} value={`${formatBalance(total)} ${fromToken}`} tone="white" />
            </div>
          </div>

          {error && <ErrorMessage message={error} />}

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <button
              type="button"
              onClick={() => setConfirming(false)}
              disabled={submitting}
              className="sm:col-span-4 min-h-[48px] rounded-lg btn-xvn-secondary px-4 text-sm font-semibold btn-press"
            >
              {t.back}
            </button>
            <button
              type="button"
              onClick={() => void confirm()}
              disabled={submitting}
              className="sm:col-span-8 min-h-[48px] rounded-lg btn-xvn-primary px-5 text-sm font-bold btn-press disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {submitting ? (
                <>
                  <XevionLoader size="xs" tone="on-accent" />
                  <span>{t.processing_dots}</span>
                </>
              ) : (
                <>
                  <span>{t.swap_confirm}</span>
                  <ArrowRight size={16} />
                </>
              )}
            </button>
          </div>
        </div>
      </PageShell>
    );
  }

  const totalHistoryPages = Math.max(1, Math.ceil(history.length / SWAP_HISTORY_PAGE_SIZE));
  const safePage = Math.min(Math.max(1, historyPage), totalHistoryPages);
  const pageStart = (safePage - 1) * SWAP_HISTORY_PAGE_SIZE;
  const pageItems = history.slice(pageStart, pageStart + SWAP_HISTORY_PAGE_SIZE);
  const showingFrom = history.length === 0 ? 0 : pageStart + 1;
  const showingTo = Math.min(pageStart + pageItems.length, history.length);

  return (
    <PageShell>
      {/* A. Trading Terminal Masthead & Instrument Strip */}
      <ScreenHeader
        kicker={copy.vault_title}
        title={copy.vault_convert}
        subtitle={t.swap_header_subtitle}
        onBack={onBack}
        rightSlot={
          <div className="flex items-center gap-2">
            <div className="hidden sm:flex items-center gap-2 rounded-xl border xvn-hairline-border bg-[var(--xvn-surface)] px-3.5 py-2 text-xs font-mono">
              <span className="text-gray-500 uppercase tracking-wider">{executionModeLabel}</span>
              <span className="text-gray-600">|</span>
              <span className="font-semibold text-xvn-volt tabular-nums">
                {displayRate === null ? (priceLoadFailed ? '—' : '...') : rateLabel}
              </span>
            </div>
            {settings.rate_mode === 'market' && (
              <button
                type="button"
                onClick={() => {
                  haptic('light');
                  void Promise.all([loadSettings(true), loadPrice(true)]);
                }}
                disabled={priceRefreshing}
                aria-label={t.swap_history_refresh}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl btn-xvn-secondary btn-press"
              >
                <RefreshCw size={15} className={`text-xvn-volt ${priceRefreshing ? 'animate-spin' : ''}`} />
              </button>
            )}
          </div>
        }
        metaStrip={
          <div className="xvn-desk-panel rounded-2xl px-4 py-3.5 grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-0 sm:divide-x xvn-hairline-border">
            <div className="sm:pr-4 flex items-center justify-between sm:justify-start gap-3 min-w-0">
              <AvxMark size={24} className="shrink-0" />
              <div className="min-w-0">
                <p className="xvn-kicker-label truncate">{t.swap_mnx_balance}</p>
                <p className="font-mono text-sm sm:text-base font-bold text-white tabular-nums truncate">
                  {formatBalance(mnxBalance)} <span className="text-xs text-gray-400">AVX</span>
                </p>
              </div>
            </div>

            <div className="sm:px-4 flex items-center justify-between sm:justify-start gap-3 min-w-0 border-t sm:border-t-0 pt-2.5 sm:pt-0 xvn-hairline-border">
              <TonMark size={24} className="shrink-0" />
              <div className="min-w-0">
                <p className="xvn-kicker-label truncate">{t.swap_ton_balance}</p>
                <p className="font-mono text-sm sm:text-base font-bold text-xvn-volt tabular-nums truncate">
                  {formatBalance(tonBalance)} <span className="text-xs text-xvn-volt/80">TON</span>
                </p>
              </div>
            </div>

            <div className="sm:pl-4 flex items-center justify-between sm:justify-end gap-3 min-w-0 border-t sm:border-t-0 pt-2.5 sm:pt-0 xvn-hairline-border">
              <div className="sm:text-right min-w-0">
                <p className="xvn-kicker-label truncate">
                  {settings.rate_mode === 'market' ? copy.swap_ref_subtitle : `${executionModeLabel} · ${fromToken}/${toToken}`}
                </p>
                <p className="font-mono text-xs sm:text-sm font-semibold text-gray-200 tabular-nums truncate">
                  {settings.rate_mode === 'market'
                    ? (tonPrice !== null ? `$${formatUsdPrice(tonPrice)} · $${formatUsdPrice(settings.avx_reference_price_usd)}` : rateLabel)
                    : rateLabel}
                </p>
              </div>
            </div>
          </div>
        }
      />

      {swapsDisabled && (
        <div className="xvn-notice-banner mb-5 flex items-start gap-2.5">
          <AlertCircle size={16} className="text-xvn-volt flex-shrink-0 mt-0.5" />
          <div className="min-w-0">
            <p className="text-xs font-semibold text-xvn-volt break-words">{t.swap_disabled_title}</p>
            <p className="text-[11px] text-xvn-silver/80 mt-0.5 leading-relaxed break-words">{t.swap_disabled_notice}</p>
          </div>
        </div>
      )}

      {/* B & C. Trading Desk: Order Ticket (7 cols) + Execution Quote Summary (5 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-7 xvn-desk-panel rounded-2xl overflow-hidden min-w-0 xvn-reveal xvn-stagger-1">
          {/* Pair Selector Header Strip */}
          <div className="grid grid-cols-2 border-b xvn-hairline-border bg-[var(--xvn-surface-inset)]">
            <button
              type="button"
              onClick={() => setExactDirection('mnx_to_ton')}
              className={`relative min-h-[48px] px-4 py-2.5 flex items-center justify-center gap-2 text-xs sm:text-sm font-bold transition-colors ${
                direction === 'mnx_to_ton'
                  ? 'bg-[var(--xvn-surface)] text-xvn-volt'
                  : 'text-gray-400 hover:text-gray-200'
              }`}
            >
              <AvxMark size={18} />
              <span className="font-mono">AVX → TON</span>
              {direction === 'mnx_to_ton' && (
                <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[2px] bg-xvn-teal xvn-nav-bar-in" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setExactDirection('ton_to_mnx')}
              className={`relative min-h-[48px] px-4 py-2.5 flex items-center justify-center gap-2 text-xs sm:text-sm font-bold border-l xvn-hairline-border transition-colors ${
                direction === 'ton_to_mnx'
                  ? 'bg-[var(--xvn-surface)] text-xvn-volt'
                  : 'text-gray-400 hover:text-gray-200'
              }`}
            >
              <TonMark size={18} />
              <span className="font-mono">TON → AVX</span>
              {direction === 'ton_to_mnx' && (
                <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[2px] bg-xvn-teal xvn-nav-bar-in" />
              )}
            </button>
          </div>

          <div className="p-4 sm:p-5 space-y-4">
            {/* Pay Asset Order Leg */}
            <div className={`xvn-desk-inset rounded-lg p-4 transition-colors ${insufficient ? 'border-red-500/45' : belowMin || aboveMax ? 'border-amber-500/45' : ''}`}>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <span className="xvn-kicker-label">{t.swap_you_pay}</span>
                <div className="flex items-center gap-2 text-xs min-w-0">
                  <span className="text-gray-400 truncate">
                    {t.swap_available.replace('{amount}', formatBalance(available)).replace('{token}', fromToken)}
                  </span>
                  <button
                    type="button"
                    onClick={handleMax}
                    disabled={maxAmount <= 0 || swapsDisabled}
                    className="min-h-[44px] min-w-[44px] px-2 -my-2 -mr-2 inline-flex items-center justify-center rounded-md font-mono text-[11px] font-bold text-xvn-volt hover:bg-xvn-teal/10 hover:underline underline-offset-2 disabled:opacity-40 shrink-0"
                  >
                    {t.swap_max_btn}
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-3 min-w-0">
                <div className="flex items-center gap-2 rounded-lg border xvn-hairline-border bg-[var(--xvn-surface)] px-3 py-2 shrink-0">
                  <AssetBadge asset={fromToken} size={22} />
                </div>
                <input
                  type="text"
                  inputMode="decimal"
                  value={amount}
                  onChange={(event) => handleAmountChange(event.target.value)}
                  placeholder="0.00"
                  disabled={swapsDisabled}
                  aria-label={t.swap_you_pay}
                  className="font-mono tabular-nums min-h-[44px] py-1 min-w-0 flex-1 bg-transparent text-right text-2xl sm:text-3xl font-bold tracking-tight text-white outline-none placeholder:text-gray-600 disabled:opacity-50"
                />
              </div>

              {/* Precision Allocation Keys */}
              <div className="mt-3.5 grid grid-cols-4 gap-2">
                {[
                  { label: '25%', frac: 0.25 },
                  { label: '50%', frac: 0.5 },
                  { label: '75%', frac: 0.75 },
                  { label: t.swap_max_btn, frac: 1 },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => applyFraction(preset.frac)}
                    disabled={maxAmount <= 0 || swapsDisabled}
                    className="min-h-[40px] rounded-md btn-xvn-secondary font-mono text-[11px] font-semibold disabled:opacity-40 btn-press"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Rail Switch Control with Live Bidirectional Energy Conduit */}
            <div className="relative flex items-center justify-center py-0.5">
              <div className="absolute inset-x-0 flex items-center gap-3 pointer-events-none" aria-hidden="true">
                <svg viewBox="0 0 120 8" className="flex-1 h-2 overflow-visible" preserveAspectRatio="none">
                  <line x1="0" y1="4" x2="120" y2="4" stroke="var(--xvn-border)" strokeWidth="1" />
                  <line
                    x1="0"
                    y1="4"
                    x2="120"
                    y2="4"
                    stroke="var(--xvn-volt)"
                    strokeWidth="1.8"
                    className={hasValidAmount && receive > 0 ? 'xvn-conduit-stream opacity-90' : 'xvn-conduit-stream opacity-35'}
                  />
                </svg>
                <span className="w-12 shrink-0" />
                <svg viewBox="0 0 120 8" className="flex-1 h-2 overflow-visible" preserveAspectRatio="none">
                  <line x1="0" y1="4" x2="120" y2="4" stroke="var(--xvn-border)" strokeWidth="1" />
                  <line
                    x1="0"
                    y1="4"
                    x2="120"
                    y2="4"
                    stroke="var(--xvn-volt)"
                    strokeWidth="1.8"
                    className={hasValidAmount && receive > 0 ? 'xvn-conduit-stream opacity-90' : 'xvn-conduit-stream opacity-35'}
                  />
                </svg>
              </div>
              <button
                type="button"
                onClick={switchDirection}
                className="relative flex h-10 w-10 items-center justify-center rounded-lg border border-xvn-teal/45 bg-[var(--xvn-surface)] text-xvn-volt hover:border-xvn-volt transition-colors btn-press shadow-sm"
                aria-label={t.swap_switch}
                title={t.swap_switch}
              >
                <ArrowDownUp size={16} className={`transition-transform duration-300 ${direction === 'ton_to_mnx' ? 'rotate-180' : 'rotate-0'}`} />
              </button>
            </div>

            {/* Receive Asset Output Leg */}
            <div className="xvn-desk-inset rounded-lg p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <span className="xvn-kicker-label">
                  {t.swap_you_receive} · {t.swap_estimated}
                </span>
                <span className="text-xs text-gray-400 truncate font-mono tabular-nums">
                  {formatBalance(receiveAvailable)} {toToken}
                </span>
              </div>

              <div className="flex items-center justify-between gap-3 min-w-0">
                <button
                  type="button"
                  onClick={switchDirection}
                  className="flex items-center gap-2 rounded-lg border xvn-hairline-border bg-[var(--xvn-surface)] hover:border-xvn-teal/45 px-3 py-2 shrink-0 transition-colors btn-press"
                >
                  <AssetBadge asset={toToken} size={22} />
                </button>
                <span className="font-mono tabular-nums min-w-0 flex-1 text-right truncate text-2xl sm:text-3xl font-bold tracking-tight text-emerald-400">
                  {hasValidAmount && receive > 0 ? formatBalance(receive) : '0.000000'}
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Right: Market Quote & Order Execution */}
        <aside className="lg:col-span-5 xvn-desk-panel rounded-2xl p-5 space-y-4 xvn-reveal xvn-stagger-2">
          <div className="flex items-center justify-between gap-2 pb-3 border-b xvn-hairline-border">
            <div>
              <p className="xvn-kicker-label text-xvn-volt">{copy.swap_rate_ticket}</p>
              <p className="text-xs text-gray-400 mt-0.5 font-mono">{fromToken} / {toToken} · {executionModeLabel}</p>
            </div>
            {settings.rate_mode === 'market' && (
              <span className="font-mono text-[11px] font-semibold text-xvn-volt">
                {tonPrice !== null ? `TON $${formatUsdPrice(tonPrice)}` : '—'}
              </span>
            )}
          </div>

          <div className="space-y-2.5 text-xs">
            <InfoRow
              label={t.swap_exchange_rate}
              value={displayRate === null && priceLoadFailed ? '—' : rateLabel.replace(t.swap_loading_rate, t.swap_loading)}
              tone={displayRate === null && priceLoadFailed ? 'yellow' : 'cyan'}
            />
            <InfoRow label={t.swap_swap_fee} value={feeLabel} tone="yellow" />
            <InfoRow label={copy.swap_limits} value={limitsLabel} tone="muted" />
            <div className="pt-2.5 border-t xvn-hairline-border space-y-2">
              <InfoRow label={t.swap_you_will_pay} value={`${formatBalance(total)} ${fromToken}`} tone="white" />
              <InfoRow label={t.swap_you_will_receive} value={`${formatBalance(receive)} ${toToken}`} tone="green" />
            </div>
          </div>

          {displayRate === null && settings.rate_mode === 'market' && priceLoadFailed && !error && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-500/25 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-300">
              <span className="flex items-center gap-2 min-w-0">
                <AlertCircle size={14} className="shrink-0" />
                <span className="truncate">{t.swap_price_error}</span>
              </span>
              <button
                type="button"
                onClick={() => void loadPrice(true)}
                className="shrink-0 font-bold underline underline-offset-2 hover:text-white"
              >
                {t.retry}
              </button>
            </div>
          )}

          {error && <ErrorMessage message={error} />}
          {!error && belowMin && (
            <div className="flex items-center gap-2 rounded-lg border border-amber-500/25 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-300">
              <AlertCircle size={14} className="shrink-0" />
              <span>{t.swap_min_error.replace('{amount}', String(minSwapAmount)).replace('{token}', fromToken)}</span>
            </div>
          )}
          {!error && aboveMax && maxSwapLimit !== null && (
            <div className="flex items-center gap-2 rounded-lg border border-amber-500/25 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-300">
              <AlertCircle size={14} className="shrink-0" />
              <span>{t.swap_max_error.replace('{amount}', String(maxSwapLimit)).replace('{token}', fromToken)}</span>
            </div>
          )}
          {insufficient && !error && (
            <div className="flex items-center gap-2 rounded-lg border border-red-500/25 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-400">
              <AlertCircle size={14} className="shrink-0" />
              <span>{direction === 'mnx_to_ton' ? t.swap_insufficient : t.swap_insufficient_ton}</span>
            </div>
          )}

          <button
            type="button"
            onClick={submit}
            disabled={!canSwap}
            className="w-full min-h-[48px] rounded-lg btn-xvn-primary px-5 py-3 text-sm font-bold transition-all disabled:cursor-not-allowed flex items-center justify-center gap-2 btn-press"
          >
            <span>{t.swap_review}</span>
            <ArrowRight size={17} />
          </button>
        </aside>
      </div>

      {/* E. Trading Activity Ledger */}
      <section className="mt-8">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <p className="xvn-kicker-label">{t.swap_history}</p>
            {history.length > 0 && (
              <span className="font-mono text-[11px] text-gray-500 tabular-nums">({history.length})</span>
            )}
          </div>
          <button
            type="button"
            onClick={() => void handleRefreshHistory()}
            disabled={historyRefreshing || historyLoading}
            className="inline-flex min-h-[44px] min-w-[44px] items-center gap-1.5 rounded-lg btn-xvn-secondary px-3 py-1.5 text-[11px] font-semibold text-xvn-volt disabled:opacity-50 btn-press"
          >
            <RefreshCw size={12} className={historyRefreshing ? 'animate-spin' : ''} />
            <span>{t.swap_history_refresh}</span>
          </button>
        </div>

        {historyError && (
          <div className="mb-3 flex items-center justify-between gap-2 rounded-lg border border-red-500/25 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300">
            <span className="flex items-center gap-2 min-w-0">
              <AlertCircle size={14} className="shrink-0 text-red-400" />
              <span className="truncate">{historyError}</span>
            </span>
            <button
              type="button"
              onClick={() => void handleRefreshHistory()}
              className="shrink-0 font-bold text-red-200 underline underline-offset-2 hover:text-white"
            >
              {t.retry}
            </button>
          </div>
        )}

        {historyLoading && history.length === 0 ? (
          <div className="xvn-desk-panel rounded-2xl flex items-center justify-center gap-2.5 p-8 text-xs text-gray-400">
            <XevionLoader size="xs" />
            <span>{t.swap_loading}</span>
          </div>
        ) : !historyError && history.length === 0 ? (
          <div className="xvn-desk-panel rounded-2xl flex flex-col items-center justify-center p-8 text-center">
            <Clock size={20} className="text-gray-500 mb-2" />
            <p className="text-xs text-gray-400">{t.swap_no_history}</p>
          </div>
        ) : history.length > 0 ? (
          <div className="space-y-3">
            {/* Desktop Tabular Trade Ledger */}
            <div className="hidden md:block xvn-desk-panel rounded-2xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b xvn-hairline-border bg-[var(--xvn-surface-inset)]">
                      <th className="py-3 px-4 xvn-kicker-label">{copy.swap_pair}</th>
                      <th className="py-3 px-4 xvn-kicker-label">{t.swap_history_paid}</th>
                      <th className="py-3 px-4 xvn-kicker-label">{t.swap_history_received}</th>
                      <th className="py-3 px-4 xvn-kicker-label">{t.swap_history_rate}</th>
                      <th className="py-3 px-4 xvn-kicker-label">{t.swap_history_fee}</th>
                      <th className="py-3 px-4 xvn-kicker-label">{t.swap_history_ref}</th>
                      <th className="py-3 px-4 xvn-kicker-label text-right">{t.status}</th>
                    </tr>
                  </thead>
                  <tbody className="xvn-divide-hairline text-xs">
                    {pageItems.map((item) => {
                      const historicalRate = resolveHistoricalSwapRate(item);
                      const itemFrom = historicalRate.fromToken;
                      const itemTo = historicalRate.toToken;
                      const txRef = formatSwapTxRef(item.id);
                      const isCopied = copiedTxId === item.id;
                      return (
                        <tr key={item.id} className="hover:bg-[var(--xvn-surface-inset)]/60 transition-colors">
                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="flex items-center gap-2">
                              <DirectionLabel from={itemFrom} to={itemTo} className="font-mono font-bold text-white" />
                            </div>
                            <p className="text-[10px] text-gray-500 mt-0.5">{formatDateTime(item.created_at, lang)}</p>
                          </td>
                          <td className="py-3 px-4 font-mono font-semibold text-white tabular-nums whitespace-nowrap">
                            {formatBalance(item.amount_in)} {itemFrom}
                          </td>
                          <td className="py-3 px-4 font-mono font-bold text-emerald-400 tabular-nums whitespace-nowrap">
                            +{formatBalance(item.amount_out)} {itemTo}
                          </td>
                          <td className="py-3 px-4 font-mono text-xvn-volt tabular-nums whitespace-nowrap">
                            {historicalRate.label}
                          </td>
                          <td className="py-3 px-4 font-mono text-amber-300 tabular-nums whitespace-nowrap">
                            {formatBalance(item.fee)} {itemFrom}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => void handleCopyTxRef(item.id)}
                              className="inline-flex items-center gap-1.5 rounded-md border xvn-hairline-border px-2 py-1 font-mono text-[10px] text-gray-300 hover:border-xvn-teal/45 hover:text-white transition-colors"
                              title={item.id}
                            >
                              <span>{txRef}</span>
                              {isCopied ? <Check size={11} className="text-emerald-400" /> : <Copy size={11} className="text-gray-400" />}
                            </button>
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <SwapStatusBadge status={item.status} t={t} />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Mobile Trade Activity Ledger */}
            <div className="md:hidden xvn-desk-panel rounded-2xl xvn-divide-hairline overflow-hidden">
              {pageItems.map((item) => {
                const historicalRate = resolveHistoricalSwapRate(item);
                const itemFrom = historicalRate.fromToken;
                const itemTo = historicalRate.toToken;
                const txRef = formatSwapTxRef(item.id);
                const isCopied = copiedTxId === item.id;
                return (
                  <div key={item.id} className="p-3.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <DirectionLabel from={itemFrom} to={itemTo} className="font-mono text-xs font-bold text-xvn-volt" />
                      <SwapStatusBadge status={item.status} t={t} />
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div className="min-w-0">
                        <span className="text-[10px] text-gray-500 block">{t.swap_history_paid}</span>
                        <span className="font-mono font-bold text-white tabular-nums truncate block">
                          {formatBalance(item.amount_in)} {itemFrom}
                        </span>
                      </div>
                      <div className="min-w-0 text-right">
                        <span className="text-[10px] text-gray-500 block">{t.swap_history_received}</span>
                        <span className="font-mono font-bold text-emerald-400 tabular-nums truncate block">
                          +{formatBalance(item.amount_out)} {itemTo}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-gray-400 pt-1 border-t xvn-hairline-border">
                      <span className="font-mono text-xvn-volt tabular-nums">{historicalRate.label}</span>
                      <span className="font-mono text-amber-300 tabular-nums">
                        {t.swap_history_fee}: {formatBalance(item.fee)} {itemFrom}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[10px] text-gray-500">
                      <span>{formatDateTime(item.created_at, lang)}</span>
                      <button
                        type="button"
                        onClick={() => void handleCopyTxRef(item.id)}
                        className="inline-flex min-h-[30px] items-center gap-1 rounded border xvn-hairline-border px-2 py-0.5 font-mono text-[10px] text-gray-300 hover:text-white"
                        title={item.id}
                      >
                        {isCopied ? <Check size={10} className="text-emerald-400" /> : <Copy size={10} />}
                        <span>{isCopied ? t.swap_history_copied : txRef}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {history.length > SWAP_HISTORY_PAGE_SIZE && (
              <div className="flex items-center justify-between gap-2 pt-1 text-xs">
                <span className="text-[11px] text-gray-500 font-mono tabular-nums">
                  {t.swap_history_showing
                    .replace('{from}', String(showingFrom))
                    .replace('{to}', String(showingTo))
                    .replace('{total}', String(history.length))}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setHistoryPage((p) => Math.max(1, p - 1))}
                    disabled={safePage <= 1}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-lg btn-xvn-secondary px-2.5 py-1.5 text-[11px] font-semibold disabled:opacity-40"
                  >
                    <ChevronLeft size={13} />
                    <span>{t.swap_history_prev}</span>
                  </button>
                  <span className="font-mono tabular-nums px-1.5 text-[11px] font-semibold text-xvn-volt">
                    {safePage} / {totalHistoryPages}
                  </span>
                  <button
                    type="button"
                    onClick={() => setHistoryPage((p) => Math.min(totalHistoryPages, p + 1))}
                    disabled={safePage >= totalHistoryPages}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-lg btn-xvn-secondary px-2.5 py-1.5 text-[11px] font-semibold disabled:opacity-40"
                  >
                    <span>{t.swap_history_next}</span>
                    <ChevronRight size={13} />
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : null}
      </section>
    </PageShell>
  );
}

function DirectionLabel({ from, to, className = '' }: { from: string; to: string; className?: string }) {
  return (
    <span className={`inline-flex items-center justify-center gap-1 whitespace-nowrap ${className}`}>
      <span>{from}</span>
      <span className="inline-flex w-3 shrink-0 justify-center">
        <ArrowRight size={11} strokeWidth={2.4} aria-hidden="true" />
      </span>
      <span>{to}</span>
    </span>
  );
}

function SwapStatusBadge({ status, t }: { status: 'completed' | 'failed'; t: ReturnType<typeof useLanguage>['t'] }) {
  if (status === 'completed') {
    return (
      <span className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-emerald-400">
        <Check size={12} /> {t.swap_status_completed}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-red-400">
      <XCircle size={12} /> {t.swap_status_failed}
    </span>
  );
}

function TicketRow({
  label,
  value,
  tone = 'white',
}: {
  label: string;
  value: string;
  tone?: 'white' | 'green' | 'yellow' | 'cyan';
}) {
  const colors = {
    white: 'text-white',
    green: 'text-emerald-400',
    yellow: 'text-amber-300',
    cyan: 'text-xvn-volt',
  };
  return (
    <div className="py-3 flex items-center justify-between gap-3 text-xs sm:text-sm">
      <span className="text-gray-400 shrink-0">{label}</span>
      <span className={`font-mono tabular-nums font-semibold text-right break-words ${colors[tone]}`}>
        {value}
      </span>
    </div>
  );
}

function InfoRow({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone: 'cyan' | 'yellow' | 'green' | 'white' | 'muted';
}) {
  const colors = {
    cyan: 'text-xvn-volt',
    yellow: 'text-amber-300',
    green: 'text-emerald-400',
    white: 'text-white',
    muted: 'text-gray-300',
  };
  return (
    <div className="flex items-center justify-between gap-3 text-xs">
      <span className="text-gray-400 min-w-0 truncate">{label}</span>
      <span className={`font-mono tabular-nums font-semibold text-right shrink-0 ${colors[tone]}`}>{value}</span>
    </div>
  );
}

function ErrorMessage({ message }: { message: string }) {
  return (
    <div className="flex items-start gap-2 rounded-lg border border-red-500/25 bg-red-500/10 p-3 text-red-400 xvn-shake">
      <AlertCircle size={15} className="mt-0.5 shrink-0" />
      <p className="text-xs leading-relaxed">{message}</p>
    </div>
  );
}
