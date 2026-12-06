import type { LangCode, Translations } from './i18n';
import { formatBonusSpinLocalDeadline, parseBonusSpinDeadline } from './format';
import { getPlanName } from './planNames';

function interpolate(template: string, vars: Record<string, string | number>): string {
  let result = template;
  for (const [k, v] of Object.entries(vars)) {
    result = result.split(`{${k}}`).join(String(v));
  }
  return result;
}

export function translateApiError(error: string | null | undefined, t: Translations): string {
  if (!error) return '';
  const trimmed = error.trim();
  if (!trimmed) return '';
  const lower = trimmed.toLowerCase();

  // Demo mode / Telegram session
  if (lower.includes('open aurevix in telegram') || lower.includes('open xevion in telegram')) {
    return t.err_telegram_feature;
  }
  if (lower.includes('telegram verification timed out') || lower.includes('timed out')) {
    return lower.includes('verification') ? t.err_verification_timeout : t.err_request_timeout;
  }
  if (
    lower.includes('telegram session expired') ||
    lower.includes('telegram session is invalid') ||
    lower.includes('telegram session data is missing') ||
    lower.includes('verify your telegram session')
  ) {
    return t.wd_err_identity;
  }
  if (lower.includes('telegram verification service is unavailable')) {
    return t.err_verification_unavailable;
  }
  if (
    lower.includes('telegram account could not be verified') ||
    lower.includes('telegram verification failed') ||
    lower.includes('could not create your profile')
  ) {
    return t.verification_failed;
  }
  if (lower.includes('banned') || lower.includes('suspended')) {
    return t.err_account_banned;
  }
  if (lower.includes('unknown error')) {
    return t.err_unknown;
  }

  // Wallet errors
  if (lower.includes('wallet is already connected to another account') || lower.includes('already in use')) {
    return t.wallet_in_use;
  }
  if (lower.includes('reconnect your wallet')) {
    return t.err_wallet_reconnect;
  }
  if (lower.includes('could not disconnect')) {
    return t.err_wallet_disconnect;
  }
  if (lower.includes('could not connect this wallet') || lower.includes('could not open wallet connection')) {
    return t.err_wallet_connect;
  }

  // Balance / Daily / Spin
  if (lower.includes('insufficient demo balance')) {
    return t.err_insufficient_demo;
  }
  if (lower.includes('already claimed today')) {
    return t.err_already_claimed_today;
  }
  if (lower.includes('insufficient avx')) {
    return t.swap_insufficient;
  }
  if (lower.includes('insufficient ton')) {
    return t.swap_insufficient_ton;
  }
  if (lower.includes('insufficient')) {
    return t.err_insufficient_balance;
  }

  // Bonus spin claim errors
  if (lower.includes('already claimed')) {
    return t.already_claimed_bonus;
  }
  if (lower.includes('expired')) {
    return t.bonus_period_expired;
  }

  // Verification / Tasks
  if (lower.includes('verification service unavailable')) {
    return t.err_verification_unavailable;
  }
  if (
    lower.includes('have not joined the channel yet') ||
    lower.includes('not sent a joining request yet') ||
    lower.includes('could not find your account in this channel')
  ) {
    return t.not_joined;
  }
  if (lower.includes('verification failed') || lower.includes('rejected the channel membership')) {
    return t.verification_failed;
  }
  if (lower.includes('task completion failed') || lower.includes('could not complete task')) {
    return t.failed_complete;
  }

  // Swap errors
  if (lower.includes('swaps are temporarily disabled')) {
    return t.swap_disabled_notice;
  }
  const minSwapMatch = trimmed.match(/minimum swap amount is\s+([0-9.,]+)(?:\s+(AVX|TON))?/i);
  if (minSwapMatch) {
    return interpolate(t.swap_min_error, {
      amount: minSwapMatch[1],
      token: minSwapMatch[2] ?? '',
    }).trim();
  }
  const maxSwapMatch = trimmed.match(/maximum swap amount is\s+([0-9.,]+)(?:\s+(AVX|TON))?/i);
  if (maxSwapMatch) {
    return interpolate(t.swap_max_error, {
      amount: maxSwapMatch[1],
      token: maxSwapMatch[2] ?? '',
    }).trim();
  }
  if (lower.includes('ton market price') || lower.includes('price_unavailable')) {
    return t.swap_price_error;
  }
  if (lower.includes('swap failed') || lower.includes('swap amount too small')) {
    return t.swap_failed;
  }

  // Deposit errors
  if (lower.includes('amount must be positive')) {
    return t.wd_err_amount_invalid;
  }
  if (lower.includes('minimum custom deposit') || lower.includes('minimum deposit is')) {
    const numMatch = trimmed.match(/([0-9.,]+)/);
    return interpolate(t.min_custom_deposit, { amount: numMatch ? numMatch[1] : '5' });
  }
  if (lower.includes('transaction was already submitted')) {
    return t.tx_already_submitted;
  }
  if (lower.includes('transaction cancelled') || lower.includes('rejected')) {
    return t.tx_cancelled;
  }
  if (lower.includes('deposit history')) {
    return t.deposit_history_load_error;
  }
  if (
    lower.includes('transaction hash required') ||
    lower.includes('deposit verification') ||
    lower.includes('invalid deposit submission')
  ) {
    return t.tx_failed;
  }

  // Notification / generic loading errors
  if (lower.includes('could not load notifications')) {
    return t.notifications_load_error;
  }
  if (lower.includes('could not load tasks') || lower.includes('could not load task progress')) {
    return t.tasks_load_error;
  }
  if (lower.includes('could not load swap history')) {
    return t.swap_history_error;
  }
  if (lower.includes('could not load') || lower.includes('could not verify referral') || lower.includes('could not be completed')) {
    return t.err_load_failed;
  }
  if (lower.includes('could not update notification')) {
    return t.err_unknown;
  }
  if (lower.includes('failed to send') || lower.includes('could not send')) {
    return t.err_send_message;
  }

  return trimmed;
}

export function translateTransactionType(type: string, t: Translations): string {
  switch (type.toLowerCase()) {
    case 'all':
      return t.tx_type_all;
    case 'mining':
      return t.tx_type_mining;
    case 'deposit':
      return t.tx_type_deposit;
    case 'plan':
    case 'plan_purchase':
      return t.tx_type_plan;
    case 'swap':
      return t.tx_type_swap;
    case 'withdraw':
    case 'withdrawal':
      return t.tx_type_withdraw;
    case 'referral':
      return t.tx_type_referral;
    case 'daily':
      return t.tx_type_daily;
    case 'spin':
      return t.tx_type_spin;
    case 'task':
      return t.tx_type_task;
    default:
      return type;
  }
}

export function translateTransactionStatus(status: string, t: Translations): string {
  switch (status.toLowerCase()) {
    case 'completed':
    case 'confirmed':
      return t.tx_status_completed;
    case 'pending':
      return t.tx_status_pending;
    case 'approved':
      return t.tx_status_approved;
    case 'paid':
      return t.tx_status_paid;
    case 'rejected':
    case 'declined':
      return t.tx_status_rejected;
    case 'failed':
      return t.tx_status_failed;
    default:
      return status;
  }
}

export function translateTaskText(
  task: { title: string; description?: string | null },
  t: Translations,
): { title: string; description: string | null } {
  let title = task.title;
  let description = task.description ?? null;

  const lowerTitle = title.trim().toLowerCase();
  if (lowerTitle === 'join aurevix announcements' || lowerTitle === 'join xevion announcements') {
    title = t.task_join_announcements_title;
  } else if (lowerTitle === 'follow aurevix on x' || lowerTitle === 'follow xevion on x') {
    title = t.task_follow_x_title;
  }

  if (description) {
    const lowerDesc = description.trim().toLowerCase();
    if (
      lowerDesc === 'stay updated with official aurevix news'
      || lowerDesc === 'stay updated with official xevion news'
    ) {
      description = t.task_join_announcements_desc;
    } else if (lowerDesc === 'follow our official x account') {
      description = t.task_follow_x_desc;
    }
  }

  return { title, description };
}

export function translateTransactionDescription(
  description: string | null | undefined,
  t: Translations,
  lang: LangCode,
  fallbackType?: string,
): string {
  const raw = description?.trim() ?? '';
  if (!raw) {
    return fallbackType ? translateTransactionType(fallbackType, t) : '';
  }

  const lower = raw.toLowerCase();
  if (lower === 'daily login bonus') return t.tx_desc_daily_login;
  if (lower === 'mining reward' || lower === 'auto mining') return t.tx_desc_mining;
  if (lower === 'lucky spin reward' || lower === 'lucky spin' || lower === 'spin & win reward' || lower === 'spin wheel reward') {
    return t.tx_desc_lucky_spin;
  }
  if (lower === 'bonus spin reward') return t.tx_desc_bonus_spin;
  if (lower === 'withdrawal request' || lower === 'ton withdrawal request') return t.tx_desc_withdrawal_request;
  if (lower === 'deposit confirmed' || lower === 'verified ton deposit') return t.tx_desc_deposit_confirmed;
  if (lower === 'referral bonus' || lower === '15% referral bonus from deposit') return t.tx_desc_referral_bonus;
  if (lower === 'account verification') return t.tx_desc_verification;

  const dayMatch =
    raw.match(/^Day\s+(\d+)\s+daily\s+reward$/i) ??
    raw.match(/^Daily\s+(?:login\s+)?reward\s*-\s*Day\s+(\d+)$/i);
  if (dayMatch) {
    return interpolate(t.tx_desc_daily_day, { day: dayMatch[1] });
  }

  const planMatch = raw.match(/^(?:Mining\s+)?[Pp]lan\s+purchase:\s+(.+)$/);
  if (planMatch) {
    return interpolate(t.tx_desc_plan_purchase, { plan: getPlanName(planMatch[1].trim(), lang) });
  }

  const taskMatch = raw.match(/^Task(?:\s+completed)?:\s+(.+)$/i);
  if (taskMatch) {
    const localizedTask = translateTaskText({ title: taskMatch[1].trim() }, t);
    return interpolate(t.tx_desc_task_completed, { title: localizedTask.title });
  }

  if (/^swap\s+(?:avx|mnx)\s*(?:to|->|→)\s*ton$/i.test(raw)) {
    return `${t.tx_type_swap}: ${t.swap_mnx_to_ton}`;
  }
  if (/^swap\s+ton\s*(?:to|->|→)\s*(?:avx|mnx)$/i.test(raw)) {
    return `${t.tx_type_swap}: ${t.swap_ton_to_mnx}`;
  }

  return raw;
}

const LEGACY_NOTIFICATION_PHRASES: Array<[RegExp, string]> = [
  [/\bWelcome to AUREVIX\b/gi, 'Welcome to XEVION'],
  [/\bAUREVIX Support Team\b/gi, 'XEVION Support Team'],
  [/\bAUREVIX Support\b/gi, 'XEVION Support'],
  [/\bAUREVIX Mini App\b/gi, 'XEVION Mini App'],
  [/\bAUREVIX Channel\b/gi, 'XEVION Channel'],
  [/\byour AUREVIX account\b/gi, 'your XEVION account'],
  [/\bpart of AUREVIX\b/gi, 'part of XEVION'],
  [/\brewards with AUREVIX\b/gi, 'rewards with XEVION'],
  [/\bfrom AUREVIX\b/gi, 'from XEVION'],
];

function applyLegacyPhraseNormalization(text: string): string {
  let result = text.replace(/\bMintrix\b/gi, 'XEVION').replace(/\bMNX\b/g, 'AVX');
  for (const [pattern, replacement] of LEGACY_NOTIFICATION_PHRASES) {
    result = result.replace(pattern, replacement);
  }
  return result;
}

export function normalizeLegacyNotificationTitle(title: string): string {
  return applyLegacyPhraseNormalization(title.replace(/^📥\s*/, ''));
}

export function normalizeLegacyNotificationMessage(title: string, message: string): string {
  const normalized = applyLegacyPhraseNormalization(message);
  if (normalizeLegacyNotificationTitle(title) !== 'Mining Plan Activated') {
    return normalized;
  }
  const match = normalized.match(
    /^Your\s+(?:["'“”‘’]([^"'“”‘’]+)["'“”‘’]|(.+?))\s+mining plan is active(?:\.\s*Your TON payment was verified successfully)?\s+and mining has started\.?$/i,
  );
  if (match) {
    const planName = (match[1] ?? match[2] ?? '').trim();
    if (planName) {
      return `Your ${planName} mining plan is active and mining has started.`;
    }
  }
  return normalized;
}

export function translateNotificationTitle(title: string, t: Translations): string {
  const clean = title.trim();
  const lower = clean.toLowerCase();

  if (lower === 'welcome to aurevix' || lower === 'welcome to xevion') return t.notif_welcome_title;
  if (lower === 'mining plan activated') return t.notif_plan_activated_title;
  if (lower === 'deposit confirmed') return t.notif_deposit_confirmed_title;
  if (lower === 'referral reward' || lower === 'referral reward credited') return t.notif_referral_reward_title;
  if (lower === 'bonus spins granted' || lower === 'bonus spins available' || lower === '🎁 bonus spins available') {
    return t.notif_bonus_spins_title;
  }
  if (lower === 'support reply' || lower === 'new support reply' || lower === '💬 new support reply') {
    return t.notif_support_reply_title;
  }
  if (lower === 'withdrawal request received' || lower === '📥 withdrawal request received') return t.wd_notif_pending;
  if (lower === 'withdrawal approved') return t.wd_notif_approved;
  if (lower === 'withdrawal paid') return t.wd_notif_paid;
  if (lower === 'withdrawal request declined' || lower === 'withdrawal declined') return t.wd_notif_declined;

  return clean;
}

export function translateNotificationMessage(
  title: string,
  message: string,
  t: Translations,
  lang: LangCode,
  timeZone?: string | null,
): string {
  const clean = message.trim();
  const lower = clean.toLowerCase();
  const lowerTitle = title.trim().toLowerCase();

  if (
    lower.includes('connect your ton wallet to start mining avx automatically') ||
    lower.includes('stay tuned for rewards, updates, and account activity')
  ) {
    return t.notif_welcome_body;
  }

  const planMatch = clean.match(/^Your\s+(.+?)\s+mining plan is active and mining has started\.?$/i);
  if (planMatch) {
    return interpolate(t.notif_plan_activated_body, { plan: getPlanName(planMatch[1].trim(), lang) });
  }

  const depositMatch =
    clean.match(/^Your\s+([0-9.,]+)\s+TON\s+deposit\s+(?:was|has been)\s+verified(?:\s+on-chain)?\s+and\s+credited\s+to\s+your\s+balance\.?$/i) ??
    clean.match(/^Your\s+deposit\s+of\s+([0-9.,]+)\s+TON\s+has\s+been\s+verified(?:\s+on\s+the\s+TON\s+blockchain)?\s+and\s+credited\s+to\s+your\s+balance\.?$/i);
  if (depositMatch) {
    return interpolate(t.notif_deposit_confirmed_body, { amount: depositMatch[1] });
  }

  const refMatch =
    clean.match(/earned\s+(?:a\s+)?([0-9.,]+)\s+TON\s+referral\s+bonus/i) ??
    clean.match(/15%\s+referral\s+reward\s+of\s+([0-9.,]+)\s+TON\s+has\s+been\s+credited/i);
  if (refMatch) {
    return interpolate(t.notif_referral_reward_body, { amount: refMatch[1] });
  }

  const bonusDeadlineMatch = clean.match(
    /received\s+(\d+)\s+bonus\s+spins?\.\s*Claim them before\s+(.+?)\.?$/i,
  );
  if (bonusDeadlineMatch) {
    const amount = bonusDeadlineMatch[1];
    const parsedDeadline = parseBonusSpinDeadline(bonusDeadlineMatch[2]);
    if (parsedDeadline) {
      const localDeadline = formatBonusSpinLocalDeadline(parsedDeadline, timeZone);
      const formatted = interpolate(t.notif_bonus_spins_deadline_body, {
        amount,
        deadline: localDeadline,
      });
      return lang === 'en' && Number(amount) === 1
        ? formatted.replace(/\bbonus spins\b/, 'bonus spin')
        : formatted;
    }
    const fallbackFormatted = interpolate(t.notif_bonus_spins_body, { amount });
    return lang === 'en' && Number(amount) === 1
      ? fallbackFormatted.replace(/\bbonus spins\b/, 'bonus spin')
      : fallbackFormatted;
  }

  const bonusAnytimeMatch = clean.match(
    /received\s+(\d+)\s+bonus\s+spins?\.\s*Claim them anytime\b/i,
  );
  if (bonusAnytimeMatch) {
    const amount = bonusAnytimeMatch[1];
    const formatted = interpolate(t.notif_bonus_spins_anytime_body, { amount });
    return lang === 'en' && Number(amount) === 1
      ? formatted.replace(/\bbonus spins\b/, 'bonus spin')
      : formatted;
  }

  const bonusMatch = clean.match(/received\s+(\d+)\s+bonus\s+spins?\b/i);
  if (bonusMatch) {
    const amount = bonusMatch[1];
    const formatted = interpolate(t.notif_bonus_spins_body, { amount });
    return lang === 'en' && Number(amount) === 1
      ? formatted.replace(/\bbonus spins\b/, 'bonus spin')
      : formatted;
  }

  const wdPendingMatch = clean.match(/^Your withdrawal request of\s+([0-9.,]+)\s+TON has been submitted/i);
  if (wdPendingMatch || lowerTitle.includes('withdrawal request received')) {
    const amount = wdPendingMatch?.[1] ?? (clean.match(/([0-9.,]+)\s*TON/i)?.[1] ?? '');
    if (amount) return interpolate(t.wd_chat_pending_1, { amount });
  }

  const wdApprovedMatch = clean.match(/^Your withdrawal request of\s+([0-9.,]+)\s+TON has been approved/i);
  if (wdApprovedMatch || lowerTitle.includes('withdrawal approved')) {
    const amount = wdApprovedMatch?.[1] ?? (clean.match(/([0-9.,]+)\s*TON/i)?.[1] ?? '');
    if (amount) return interpolate(t.wd_chat_approved_1, { amount });
  }

  const wdDeclinedMatch = clean.match(/^Your withdrawal request of\s+([0-9.,]+)\s+TON was declined/i);
  if (wdDeclinedMatch || lowerTitle.includes('declined')) {
    const amount = wdDeclinedMatch?.[1] ?? (clean.match(/([0-9.,]+)\s*TON/i)?.[1] ?? '');
    if (amount) return interpolate(t.wd_chat_declined_1, { amount });
  }

  const wdPaidMatch = clean.match(/Your withdrawal of\s+([0-9.,]+)\s+TON has been processed/i);
  if (wdPaidMatch || lowerTitle.includes('withdrawal paid')) {
    const amount = wdPaidMatch?.[1] ?? (clean.match(/([0-9.,]+)\s*TON/i)?.[1] ?? '');
    if (amount) return interpolate(t.wd_chat_paid_1, { amount });
  }

  if (
    lower.includes('aurevix support has replied to your message') ||
    lower.includes('aurevix support team has replied to your message') ||
    lower.includes('xevion support has replied to your message') ||
    lower.includes('xevion support team has replied to your message')
  ) {
    return t.support_chat_1;
  }

  return clean;
}

export function formatCountdownLocalized(ms: number, t: Translations): string {
  if (ms <= 0) return interpolate(t.countdown_m, { minutes: 0 });
  const totalMinutes = Math.floor(ms / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) return interpolate(t.countdown_d_h, { days, hours });
  if (hours > 0) return interpolate(t.countdown_h_m, { hours, minutes });
  return interpolate(t.countdown_m, { minutes });
}
