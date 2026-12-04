import type { SwapDirection, SwapFeeType, SwapRateMode, SwapSettings } from './supabase';

export const DEFAULT_SWAP_SETTINGS: SwapSettings = {
  swaps_enabled: true,
  rate_mode: 'market',
  avx_reference_price_usd: 1,
  mnx_to_ton_rate: 1,
  ton_to_mnx_rate: 1,
  fee_type: 'fixed',
  swap_fee_mnx: 0.1,
  swap_fee_ton: 0.1,
  fee_percentage: 0,
  min_swap_amount: 1,
  max_swap_amount: null,
};

export function roundSwapAmount(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const sign = value < 0 ? -1 : 1;
  return (sign * Math.round(Math.abs(value) * 1_000_000 + 1e-9)) / 1_000_000;
}

function finiteOr(value: unknown, fallback: number, predicate: (n: number) => boolean): number {
  const num = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
  return Number.isFinite(num) && predicate(num) ? num : fallback;
}

export function normalizeSwapSettings(raw?: Partial<SwapSettings> | null): SwapSettings {
  const maxRaw = raw?.max_swap_amount as unknown;
  let maxSwapAmount: number | null = null;
  if (maxRaw !== null && maxRaw !== undefined && maxRaw !== '') {
    const parsed = finiteOr(maxRaw, NaN, (n) => n > 0 && n <= 1_000_000_000);
    if (Number.isFinite(parsed)) {
      maxSwapAmount = roundSwapAmount(parsed);
    }
  }
  const minSwapAmount = roundSwapAmount(finiteOr(raw?.min_swap_amount, DEFAULT_SWAP_SETTINGS.min_swap_amount, (n) => n >= 0.000001 && n <= 1_000_000));
  if (maxSwapAmount !== null && maxSwapAmount < minSwapAmount) {
    maxSwapAmount = minSwapAmount;
  }
  return {
    swaps_enabled: typeof raw?.swaps_enabled === 'boolean' ? raw.swaps_enabled : DEFAULT_SWAP_SETTINGS.swaps_enabled,
    rate_mode: raw?.rate_mode === 'fixed' ? 'fixed' : 'market',
    avx_reference_price_usd: roundSwapAmount(finiteOr(raw?.avx_reference_price_usd, DEFAULT_SWAP_SETTINGS.avx_reference_price_usd, (n) => n > 0 && n <= 1_000_000)),
    mnx_to_ton_rate: roundSwapAmount(finiteOr(raw?.mnx_to_ton_rate, DEFAULT_SWAP_SETTINGS.mnx_to_ton_rate, (n) => n > 0 && n <= 1_000_000)),
    ton_to_mnx_rate: roundSwapAmount(finiteOr(raw?.ton_to_mnx_rate, DEFAULT_SWAP_SETTINGS.ton_to_mnx_rate, (n) => n > 0 && n <= 1_000_000)),
    fee_type: raw?.fee_type === 'percentage' ? 'percentage' : 'fixed',
    swap_fee_mnx: roundSwapAmount(finiteOr(raw?.swap_fee_mnx, DEFAULT_SWAP_SETTINGS.swap_fee_mnx, (n) => n >= 0 && n <= 100_000)),
    swap_fee_ton: roundSwapAmount(finiteOr(raw?.swap_fee_ton, DEFAULT_SWAP_SETTINGS.swap_fee_ton, (n) => n >= 0 && n <= 100_000)),
    fee_percentage: roundSwapAmount(finiteOr(raw?.fee_percentage, DEFAULT_SWAP_SETTINGS.fee_percentage, (n) => n >= 0 && n < 100)),
    min_swap_amount: minSwapAmount,
    max_swap_amount: maxSwapAmount,
  };
}

export type SwapQuoteResult =
  | {
    ok: true;
    direction: SwapDirection;
    rateMode: SwapRateMode;
    feeType: SwapFeeType;
    rate: number;
    displayRate: number;
    fee: number;
    feeToken: 'AVX' | 'TON';
    amountOut: number;
    totalDeduct: number;
  }
  | {
    ok: false;
    error: string;
    message: string;
  };

export function computeSwapQuote(input: {
  direction: SwapDirection;
  amountIn: number;
  settings: SwapSettings;
  tonMarketPriceUsd?: number | null;
}): SwapQuoteResult {
  const { direction, amountIn, settings, tonMarketPriceUsd } = input;
  if (!settings.swaps_enabled) {
    return { ok: false, error: 'SWAPS_DISABLED', message: 'Swaps are temporarily disabled.' };
  }
  if (!Number.isFinite(amountIn) || amountIn <= 0) {
    return { ok: false, error: 'AMOUNT_INVALID', message: 'Amount must be positive' };
  }
  if (amountIn < settings.min_swap_amount) {
    return { ok: false, error: 'MINIMUM_AMOUNT', message: `Minimum swap amount is ${settings.min_swap_amount}` };
  }
  if (settings.max_swap_amount !== null && amountIn > settings.max_swap_amount) {
    return { ok: false, error: 'MAXIMUM_AMOUNT', message: `Maximum swap amount is ${settings.max_swap_amount}` };
  }

  let rate: number;
  let displayRate: number;
  let outputMultiplier: number;
  if (settings.rate_mode === 'fixed') {
    const dirRate = direction === 'mnx_to_ton' ? settings.mnx_to_ton_rate : settings.ton_to_mnx_rate;
    if (!Number.isFinite(dirRate) || dirRate <= 0 || dirRate > 1_000_000) {
      return { ok: false, error: 'INVALID_RATE', message: 'Configured swap rate is invalid' };
    }
    rate = dirRate;
    displayRate = dirRate;
    outputMultiplier = dirRate;
  } else {
    if (typeof tonMarketPriceUsd !== 'number' || !Number.isFinite(tonMarketPriceUsd) || tonMarketPriceUsd <= 0 || tonMarketPriceUsd > 1_000_000) {
      return { ok: false, error: 'PRICE_UNAVAILABLE', message: 'Live TON market price is invalid or unavailable' };
    }
    const avxRefUsd = settings.avx_reference_price_usd;
    if (typeof avxRefUsd !== 'number' || !Number.isFinite(avxRefUsd) || avxRefUsd <= 0 || avxRefUsd > 1_000_000) {
      return { ok: false, error: 'INVALID_RATE', message: 'Configured AVX reference price is invalid' };
    }
    rate = avxRefUsd / tonMarketPriceUsd;
    displayRate = direction === 'mnx_to_ton'
      ? avxRefUsd / tonMarketPriceUsd
      : tonMarketPriceUsd / avxRefUsd;
    outputMultiplier = displayRate;
  }

  const fee = settings.fee_type === 'percentage'
    ? roundSwapAmount(amountIn * (settings.fee_percentage / 100))
    : roundSwapAmount(direction === 'mnx_to_ton' ? settings.swap_fee_mnx : settings.swap_fee_ton);

  const amountOut = roundSwapAmount(amountIn * outputMultiplier);
  if (amountOut <= 0) {
    return { ok: false, error: 'AMOUNT_TOO_SMALL', message: 'Swap amount too small' };
  }

  return {
    ok: true,
    direction,
    rateMode: settings.rate_mode,
    feeType: settings.fee_type,
    rate,
    displayRate,
    fee,
    feeToken: direction === 'mnx_to_ton' ? 'AVX' : 'TON',
    amountOut,
    totalDeduct: roundSwapAmount(amountIn + fee),
  };
}

export function computeSwapPreview(input: {
  direction: SwapDirection;
  amountIn: number;
  settings: SwapSettings;
  tonMarketPriceUsd?: number | null;
}): {
  displayRate: number | null;
  fee: number;
  amountOut: number;
  totalDeduct: number;
} {
  const { direction, amountIn, settings, tonMarketPriceUsd } = input;
  let displayRate: number | null = null;
  if (settings.rate_mode === 'fixed') {
    displayRate = direction === 'mnx_to_ton' ? settings.mnx_to_ton_rate : settings.ton_to_mnx_rate;
  } else if (
    typeof tonMarketPriceUsd === 'number'
    && Number.isFinite(tonMarketPriceUsd)
    && tonMarketPriceUsd > 0
    && tonMarketPriceUsd <= 1_000_000
    && typeof settings.avx_reference_price_usd === 'number'
    && Number.isFinite(settings.avx_reference_price_usd)
    && settings.avx_reference_price_usd > 0
    && settings.avx_reference_price_usd <= 1_000_000
  ) {
    displayRate = direction === 'mnx_to_ton'
      ? settings.avx_reference_price_usd / tonMarketPriceUsd
      : tonMarketPriceUsd / settings.avx_reference_price_usd;
  }

  const validAmount = Number.isFinite(amountIn) && amountIn > 0 ? amountIn : 0;
  const fee = settings.fee_type === 'percentage'
    ? roundSwapAmount(validAmount * (settings.fee_percentage / 100))
    : roundSwapAmount(direction === 'mnx_to_ton' ? settings.swap_fee_mnx : settings.swap_fee_ton);
  const amountOut = displayRate !== null && validAmount > 0 ? roundSwapAmount(validAmount * displayRate) : 0;
  const totalDeduct = roundSwapAmount(validAmount + fee);

  return { displayRate, fee, amountOut, totalDeduct };
}

export function computeMaxSwapInput(
  available: number,
  direction: SwapDirection,
  settings: SwapSettings,
): number {
  if (!Number.isFinite(available) || available <= 0) return 0;
  let maxVal: number;
  if (settings.fee_type === 'percentage') {
    const pct = settings.fee_percentage;
    if (!Number.isFinite(pct) || pct < 0 || pct >= 100) return 0;
    maxVal = Math.floor((available / (1 + pct / 100)) * 1_000_000 + 1e-9) / 1_000_000;
    let guard = 0;
    while (maxVal > 0 && roundSwapAmount(maxVal + roundSwapAmount(maxVal * (pct / 100))) > available + 1e-12 && guard < 10) {
      maxVal = Math.max(0, Math.round((maxVal - 0.000001) * 1_000_000) / 1_000_000);
      guard += 1;
    }
  } else {
    const fixedFee = direction === 'mnx_to_ton' ? settings.swap_fee_mnx : settings.swap_fee_ton;
    maxVal = Math.floor(Math.max(available - fixedFee, 0) * 1_000_000 + 1e-9) / 1_000_000;
  }
  if (settings.max_swap_amount !== null) {
    maxVal = Math.min(maxVal, settings.max_swap_amount);
  }
  return Math.max(0, roundSwapAmount(maxVal));
}

export function formatUsdPrice(value: number): string {
  const rounded = roundSwapAmount(value);
  if (!Number.isFinite(rounded) || rounded <= 0) return '0.00';
  const trimmed = rounded.toFixed(6).replace(/0+$/, '');
  const [whole, frac = ''] = trimmed.split('.');
  if (frac.length <= 2) return rounded.toFixed(2);
  return `${whole}.${frac}`;
}

export type SwapSettingsFormInput = {
  swapsEnabled: boolean;
  rateMode: SwapRateMode;
  avxReferencePriceUsd: string;
  mnxToTonRate: string;
  tonToMnxRate: string;
  feeType: SwapFeeType;
  swapFeeMnx: string;
  swapFeeTon: string;
  feePercentage: string;
  minSwapAmount: string;
  maxSwapAmount: string;
};

export function validateAdminSwapSettingsForm(form: SwapSettingsFormInput):
  | {
    ok: true;
    payload: {
      swapsEnabled: boolean;
      rateMode: SwapRateMode;
      avxReferencePriceUsd: number;
      mnxToTonRate: number;
      tonToMnxRate: number;
      feeType: SwapFeeType;
      swapFeeMnx: number;
      swapFeeTon: number;
      feePercentage: number;
      minSwapAmount: number;
      maxSwapAmount: number | null;
    };
  }
  | { ok: false; error: string } {
  const parseField = (raw: string): number | null => {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  };

  const avxReferencePriceUsd = parseField(form.avxReferencePriceUsd);
  if (avxReferencePriceUsd === null || avxReferencePriceUsd < 0.000001 || avxReferencePriceUsd > 1_000_000) {
    return { ok: false, error: 'AVX Reference Price (USD) must be between 0.000001 and 1,000,000.' };
  }

  const mnxToTonRate = parseField(form.mnxToTonRate);
  if (mnxToTonRate === null || mnxToTonRate < 0.000001 || mnxToTonRate > 1_000_000) {
    return { ok: false, error: 'AVX to TON exchange rate must be between 0.000001 and 1,000,000.' };
  }

  const tonToMnxRate = parseField(form.tonToMnxRate);
  if (tonToMnxRate === null || tonToMnxRate < 0.000001 || tonToMnxRate > 1_000_000) {
    return { ok: false, error: 'TON to AVX exchange rate must be between 0.000001 and 1,000,000.' };
  }

  const swapFeeMnx = parseField(form.swapFeeMnx);
  if (swapFeeMnx === null || swapFeeMnx < 0 || swapFeeMnx > 100_000) {
    return { ok: false, error: 'AVX swap fee must be between 0 and 100,000.' };
  }

  const swapFeeTon = parseField(form.swapFeeTon);
  if (swapFeeTon === null || swapFeeTon < 0 || swapFeeTon > 100_000) {
    return { ok: false, error: 'TON swap fee must be between 0 and 100,000.' };
  }

  const feePercentage = parseField(form.feePercentage);
  if (feePercentage === null || feePercentage < 0 || feePercentage >= 100) {
    return { ok: false, error: 'Percentage swap fee must be at least 0% and less than 100%.' };
  }

  const minSwapAmount = parseField(form.minSwapAmount);
  if (minSwapAmount === null || minSwapAmount < 0.000001 || minSwapAmount > 1_000_000) {
    return { ok: false, error: 'Minimum swap amount must be between 0.000001 and 1,000,000.' };
  }

  let maxSwapAmount: number | null = null;
  if (form.maxSwapAmount.trim() !== '') {
    const parsedMax = parseField(form.maxSwapAmount);
    if (parsedMax === null || parsedMax <= 0 || parsedMax > 1_000_000_000) {
      return { ok: false, error: 'Maximum swap amount must be greater than 0 and up to 1,000,000,000.' };
    }
    if (parsedMax < minSwapAmount) {
      return { ok: false, error: 'Maximum swap amount must be greater than or equal to the minimum swap amount.' };
    }
    maxSwapAmount = roundSwapAmount(parsedMax);
  }

  return {
    ok: true,
    payload: {
      swapsEnabled: form.swapsEnabled,
      rateMode: form.rateMode,
      avxReferencePriceUsd: roundSwapAmount(avxReferencePriceUsd),
      mnxToTonRate: roundSwapAmount(mnxToTonRate),
      tonToMnxRate: roundSwapAmount(tonToMnxRate),
      feeType: form.feeType,
      swapFeeMnx: roundSwapAmount(swapFeeMnx),
      swapFeeTon: roundSwapAmount(swapFeeTon),
      feePercentage: roundSwapAmount(feePercentage),
      minSwapAmount: roundSwapAmount(minSwapAmount),
      maxSwapAmount,
    },
  };
}

export function formatSwapTxRef(id: string): string {
  const compact = id.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  if (!compact) return '—';
  return `#${compact.slice(0, 8)}`;
}

export function resolveHistoricalSwapRate(item: {
  direction: SwapDirection;
  amount_in: number;
  amount_out: number;
  rate: number;
}): {
  fromToken: 'AVX' | 'TON';
  toToken: 'AVX' | 'TON';
  displayRate: number;
  label: string;
} {
  const fromToken = item.direction === 'mnx_to_ton' ? 'AVX' : 'TON';
  const toToken = item.direction === 'mnx_to_ton' ? 'TON' : 'AVX';
  const amountIn = Number(item.amount_in);
  const amountOut = Number(item.amount_out);
  const storedRate = Number(item.rate);

  let displayRate = 0;
  if (item.direction === 'mnx_to_ton') {
    if (Number.isFinite(storedRate) && storedRate > 0) {
      displayRate = storedRate;
    } else if (Number.isFinite(amountIn) && amountIn > 0 && Number.isFinite(amountOut) && amountOut > 0) {
      displayRate = amountOut / amountIn;
    }
  } else if (Number.isFinite(storedRate) && storedRate > 0 && Number.isFinite(amountIn) && amountIn > 0 && Number.isFinite(amountOut) && amountOut > 0) {
    const directOut = amountIn * storedRate;
    const inverseOut = amountIn / storedRate;
    displayRate = Math.abs(directOut - amountOut) <= Math.abs(inverseOut - amountOut)
      ? storedRate
      : 1 / storedRate;
  } else if (Number.isFinite(amountIn) && amountIn > 0 && Number.isFinite(amountOut) && amountOut > 0) {
    displayRate = amountOut / amountIn;
  } else if (Number.isFinite(storedRate) && storedRate > 0) {
    displayRate = storedRate;
  }

  const rounded = roundSwapAmount(displayRate);
  return {
    fromToken,
    toToken,
    displayRate: rounded,
    label: rounded > 0 ? `1 ${fromToken} = ${rounded.toFixed(6)} ${toToken}` : '—',
  };
}

export type SwapAuditFieldDiff = {
  key: string;
  label: string;
  previous: string;
  next: string;
};

const AUDIT_TRACKED_FIELDS: Array<{
  key: string;
  label: string;
  format: (value: unknown) => string;
}> = [
  {
    key: 'swaps_enabled',
    label: 'Swaps Status',
    format: (v) => (v === undefined ? '—' : v === false ? 'Paused' : 'Enabled'),
  },
  {
    key: 'rate_mode',
    label: 'Exchange Rate Source',
    format: (v) => (v === 'fixed' ? 'Custom Fixed Rates' : v === 'market' ? 'Live Market Price' : '—'),
  },
  {
    key: 'avx_reference_price_usd',
    label: 'AVX Reference Price (USD)',
    format: (v) => (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '') ? `$${formatUsdPrice(Number(v))}` : '—'),
  },
  {
    key: 'mnx_to_ton_rate',
    label: 'AVX → TON Rate',
    format: (v) => (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '') ? `1 AVX = ${roundSwapAmount(Number(v)).toFixed(6)} TON` : '—'),
  },
  {
    key: 'ton_to_mnx_rate',
    label: 'TON → AVX Rate',
    format: (v) => (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '') ? `1 TON = ${roundSwapAmount(Number(v)).toFixed(6)} AVX` : '—'),
  },
  {
    key: 'fee_type',
    label: 'Fee Type',
    format: (v) => (v === 'percentage' ? 'Percentage (%)' : v === 'fixed' ? 'Fixed Amount' : '—'),
  },
  {
    key: 'swap_fee_mnx',
    label: 'AVX → TON Fee',
    format: (v) => (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '') ? `${roundSwapAmount(Number(v)).toFixed(6)} AVX` : '—'),
  },
  {
    key: 'swap_fee_ton',
    label: 'TON → AVX Fee',
    format: (v) => (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '') ? `${roundSwapAmount(Number(v)).toFixed(6)} TON` : '—'),
  },
  {
    key: 'fee_percentage',
    label: 'Percentage Fee',
    format: (v) => (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '') ? `${roundSwapAmount(Number(v))}%` : '—'),
  },
  {
    key: 'min_swap_amount',
    label: 'Minimum Swap',
    format: (v) => (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '') ? `${roundSwapAmount(Number(v))}` : '—'),
  },
  {
    key: 'max_swap_amount',
    label: 'Maximum Swap',
    format: (v) => (v === null ? 'No limit' : typeof v === 'number' || (typeof v === 'string' && v.trim() !== '') ? `${roundSwapAmount(Number(v))}` : '—'),
  },
];

export function getSwapSettingsAuditDiffs(
  oldSettings: Record<string, unknown> | null | undefined,
  newSettings: Record<string, unknown> | null | undefined,
): SwapAuditFieldDiff[] {
  if (!newSettings) return [];
  const diffs: SwapAuditFieldDiff[] = [];
  for (const field of AUDIT_TRACKED_FIELDS) {
    const prevRaw = oldSettings ? oldSettings[field.key] : undefined;
    const nextRaw = newSettings[field.key];
    const prevNorm = prevRaw === undefined ? undefined : prevRaw === null ? null : typeof prevRaw === 'number' || (typeof prevRaw === 'string' && !Number.isNaN(Number(prevRaw)) && field.key !== 'rate_mode' && field.key !== 'fee_type') ? Number(prevRaw) : prevRaw;
    const nextNorm = nextRaw === undefined ? undefined : nextRaw === null ? null : typeof nextRaw === 'number' || (typeof nextRaw === 'string' && !Number.isNaN(Number(nextRaw)) && field.key !== 'rate_mode' && field.key !== 'fee_type') ? Number(nextRaw) : nextRaw;
    if (prevNorm !== nextNorm) {
      diffs.push({
        key: field.key,
        label: field.label,
        previous: prevRaw === undefined ? '—' : field.format(prevRaw),
        next: nextRaw === undefined ? '—' : field.format(nextRaw),
      });
    }
  }
  return diffs;
}

export function mergeSwapAuditLogEntries<T extends { id: number; changed_at: string }>(
  existing: readonly T[],
  incoming: readonly T[],
): T[] {
  const byId = new Map<number, T>();
  for (const item of existing) {
    byId.set(item.id, item);
  }
  for (const item of incoming) {
    byId.set(item.id, item);
  }
  return Array.from(byId.values()).sort((a, b) => {
    const timeDiff = Date.parse(b.changed_at) - Date.parse(a.changed_at);
    if (Number.isFinite(timeDiff) && timeDiff !== 0) {
      return timeDiff;
    }
    return b.id - a.id;
  });
}
