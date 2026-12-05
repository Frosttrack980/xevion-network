import {
  fetchWithTimeout,
  formatBonusSpinTelegramMessage,
  normalizeClientTimeZone,
  parseRetryAfterMs,
  runWithConcurrency,
} from './core.ts';

export type BonusSpinInlineButton = {
  text: string;
  web_app?: { url: string };
  callback_data?: string;
  url?: string;
};

export type BonusSpinReplyMarkup = {
  inline_keyboard: BonusSpinInlineButton[][];
};

export type BonusSpinDeliveryRecord = {
  id: string;
  grant_id: string;
  profile_id: string;
  tg_id: number;
  telegram_chat_id: number;
  telegram_message_id: number;
  rendered_timezone: string;
  claim_deadline: string | null;
  reply_markup?: BonusSpinReplyMarkup | null;
  edit_disabled?: boolean;
};

export type BonusSpinGrantVerificationRow = {
  id: string;
  profile_id: string;
  amount: number;
  status: string;
  remaining: number;
  claim_deadline: string | null;
};

export type BonusSpinSyncSummary = {
  checked: number;
  edited: number;
  skippedUnchanged: number;
  skippedInvalid: number;
  failed: number;
};

export function resolveEffectiveBonusSpinTimeZone(timeZone: unknown): string {
  return normalizeClientTimeZone(timeZone) ?? 'UTC';
}

export function buildBonusSpinReplyMarkup(claimUrl: string | null): BonusSpinReplyMarkup | undefined {
  if (!claimUrl) return undefined;
  return {
    inline_keyboard: [[
      { text: 'Claim Bonus Spins', web_app: { url: claimUrl } },
    ]],
  };
}

export function buildBonusSpinTelegramPayload(params: {
  amount: number;
  claimDeadline: string | Date | null | undefined;
  recipientTimeZone?: string | null;
  claimUrl?: string | null;
  storedReplyMarkup?: BonusSpinReplyMarkup | null;
}): {
  text: string;
  parse_mode: 'HTML';
  reply_markup?: BonusSpinReplyMarkup;
} {
  const effectiveTimeZone = resolveEffectiveBonusSpinTimeZone(params.recipientTimeZone);
  const replyMarkup = params.storedReplyMarkup && Array.isArray(params.storedReplyMarkup.inline_keyboard)
    ? params.storedReplyMarkup
    : buildBonusSpinReplyMarkup(params.claimUrl ?? null);
  return {
    text: formatBonusSpinTelegramMessage({
      amount: params.amount,
      claimDeadline: params.claimDeadline,
      recipientTimeZone: effectiveTimeZone,
    }),
    parse_mode: 'HTML',
    ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
  };
}

export function isTelegramNotModifiedDescription(description: string | undefined): boolean {
  return typeof description === 'string' && description.toLowerCase().includes('message is not modified');
}

export function isTelegramPermanentEditDescription(description: string | undefined): boolean {
  if (typeof description !== 'string' || !description.trim()) return false;
  const normalized = description.toLowerCase();
  return (
    normalized.includes('message to edit not found')
    || normalized.includes('message_id_invalid')
    || normalized.includes('chat not found')
    || normalized.includes('bot was blocked')
    || normalized.includes('user is deactivated')
    || normalized.includes("message can't be edited")
    || normalized.includes('message cannot be edited')
    || normalized.includes('message is too old')
  );
}

export function verifyBonusSpinDeliveryOwnership(params: {
  delivery: Pick<BonusSpinDeliveryRecord, 'grant_id' | 'profile_id' | 'tg_id' | 'telegram_chat_id' | 'telegram_message_id' | 'edit_disabled'>;
  grant: BonusSpinGrantVerificationRow | null | undefined;
  profileId: string;
  tgId: number;
}): boolean {
  const { delivery, grant, profileId, tgId } = params;
  if (!profileId || !Number.isSafeInteger(tgId) || tgId <= 0) return false;
  if (delivery.edit_disabled === true) return false;
  if (delivery.profile_id !== profileId) return false;
  if (delivery.tg_id !== tgId) return false;
  if (delivery.telegram_chat_id !== tgId) return false;
  if (!Number.isSafeInteger(delivery.telegram_message_id) || delivery.telegram_message_id <= 0) return false;
  if (!grant) return false;
  if (grant.id !== delivery.grant_id) return false;
  if (grant.profile_id !== profileId) return false;
  if (grant.status !== 'granted' || !Number.isFinite(grant.remaining) || grant.remaining <= 0) return false;
  if (!grant.claim_deadline) return false;
  return true;
}

export type TelegramSendResult =
  | { ok: true; chatId: number; messageId: number }
  | { ok: false; error: string };

export type TelegramEditResult =
  | { ok: true; notModified?: boolean }
  | { ok: false; permanent: boolean; error: string };

type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

function defaultTelegramFetch(url: string, init: RequestInit): Promise<Response> {
  return fetchWithTimeout(url, init, 8000);
}

function getRetryDelayMs(res: Response, body: { parameters?: { retry_after?: number } } | null): number {
  const bodySeconds = body?.parameters?.retry_after;
  if (typeof bodySeconds === 'number' && Number.isFinite(bodySeconds) && bodySeconds > 0) {
    return Math.min(Math.max(Math.round(bodySeconds * 1000), 1000), 5000);
  }
  return Math.min(Math.max(parseRetryAfterMs(res.headers.get('Retry-After'), 1000), 1000), 5000);
}

export async function sendBonusSpinTelegramMessageWithRetry(params: {
  botToken: string;
  chatId: number;
  text: string;
  replyMarkup?: BonusSpinReplyMarkup;
  fetchImpl?: FetchLike;
  sleepImpl?: (ms: number) => Promise<void>;
}): Promise<TelegramSendResult> {
  const doFetch = params.fetchImpl ?? defaultTelegramFetch;
  const sleep = params.sleepImpl ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const url = `https://api.telegram.org/bot${params.botToken}/sendMessage`;
  const bodyJson = JSON.stringify({
    chat_id: params.chatId,
    text: params.text,
    parse_mode: 'HTML',
    ...(params.replyMarkup ? { reply_markup: params.replyMarkup } : {}),
  });

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const res = await doFetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: bodyJson,
      });
      const data = await res.json().catch(() => null) as {
        ok?: boolean;
        description?: string;
        result?: { message_id?: unknown; chat?: { id?: unknown } };
        parameters?: { retry_after?: number };
      } | null;

      if (res.status === 429 && attempt === 0) {
        await sleep(getRetryDelayMs(res, data));
        continue;
      }
      if (res.status >= 500 && attempt === 0) {
        await sleep(500);
        continue;
      }

      const messageId = Number(data?.result?.message_id);
      const chatId = Number(data?.result?.chat?.id ?? params.chatId);
      if (data?.ok && Number.isSafeInteger(messageId) && messageId > 0 && Number.isSafeInteger(chatId) && chatId !== 0) {
        return { ok: true, chatId, messageId };
      }
      return { ok: false, error: data?.description || `HTTP ${res.status}` };
    } catch (err) {
      if (attempt === 0) {
        await sleep(500);
        continue;
      }
      return { ok: false, error: err instanceof Error ? err.message : 'Network error' };
    }
  }
  return { ok: false, error: 'Telegram send failed' };
}

export async function editBonusSpinTelegramMessageWithRetry(params: {
  botToken: string;
  chatId: number;
  messageId: number;
  text: string;
  replyMarkup?: BonusSpinReplyMarkup;
  fetchImpl?: FetchLike;
  sleepImpl?: (ms: number) => Promise<void>;
}): Promise<TelegramEditResult> {
  const doFetch = params.fetchImpl ?? defaultTelegramFetch;
  const sleep = params.sleepImpl ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const url = `https://api.telegram.org/bot${params.botToken}/editMessageText`;
  const bodyJson = JSON.stringify({
    chat_id: params.chatId,
    message_id: params.messageId,
    text: params.text,
    parse_mode: 'HTML',
    ...(params.replyMarkup ? { reply_markup: params.replyMarkup } : {}),
  });

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const res = await doFetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: bodyJson,
      });
      const data = await res.json().catch(() => null) as {
        ok?: boolean;
        description?: string;
        parameters?: { retry_after?: number };
      } | null;

      if (res.status === 429 && attempt === 0) {
        await sleep(getRetryDelayMs(res, data));
        continue;
      }
      if (res.status >= 500 && attempt === 0) {
        await sleep(500);
        continue;
      }

      if (data?.ok) {
        return { ok: true };
      }
      const description = typeof data?.description === 'string' ? data.description : `HTTP ${res.status}`;
      if (isTelegramNotModifiedDescription(description)) {
        return { ok: true, notModified: true };
      }
      return {
        ok: false,
        permanent: isTelegramPermanentEditDescription(description),
        error: description,
      };
    } catch (err) {
      if (attempt === 0) {
        await sleep(500);
        continue;
      }
      return {
        ok: false,
        permanent: false,
        error: err instanceof Error ? err.message : 'Network error',
      };
    }
  }
  return { ok: false, permanent: false, error: 'Telegram edit failed' };
}

export type BonusSpinQueryResult = PromiseLike<{
  data: unknown;
  error: { code?: string; message?: string } | null;
}>;

export type BonusSpinQueryChain = BonusSpinQueryResult & {
  select: (columns?: string) => BonusSpinQueryChain;
  upsert: (values: Record<string, unknown>, options?: { onConflict?: string }) => BonusSpinQueryResult;
  update: (values: Record<string, unknown>) => BonusSpinQueryChain;
  eq: (column: string, value: unknown) => BonusSpinQueryChain;
  neq: (column: string, value: unknown) => BonusSpinQueryChain;
  is: (column: string, value: null) => BonusSpinQueryChain;
  not: (column: string, operator: string, value: unknown) => BonusSpinQueryChain;
  in: (column: string, values: readonly unknown[]) => BonusSpinQueryChain;
  order: (column: string, options?: { ascending?: boolean }) => BonusSpinQueryChain;
  limit: (count: number) => BonusSpinQueryChain;
  maybeSingle: () => BonusSpinQueryResult;
};

export type BonusSpinDeliverySupabaseClient = {
  from: (table: string) => BonusSpinQueryChain;
};

export async function hasRecordedBonusSpinDelivery(
  supabase: BonusSpinDeliverySupabaseClient,
  grantId: string,
): Promise<boolean> {
  try {
    const { data, error } = await supabase
      .from('bonus_spin_telegram_deliveries')
      .select('id')
      .eq('grant_id', grantId)
      .maybeSingle();
    if (error) return false;
    return Boolean((data as { id?: unknown } | null)?.id);
  } catch {
    return false;
  }
}

export async function recordBonusSpinTelegramDelivery(
  supabase: BonusSpinDeliverySupabaseClient,
  params: {
    grantId: string;
    profileId: string;
    tgId: number;
    telegramChatId: number;
    telegramMessageId: number;
    renderedTimeZone: string;
    claimDeadline: string | null;
    replyMarkup?: BonusSpinReplyMarkup;
  },
): Promise<void> {
  try {
    const { error } = await supabase
      .from('bonus_spin_telegram_deliveries')
      .upsert(
        {
          grant_id: params.grantId,
          profile_id: params.profileId,
          tg_id: params.tgId,
          telegram_chat_id: params.telegramChatId,
          telegram_message_id: params.telegramMessageId,
          rendered_timezone: resolveEffectiveBonusSpinTimeZone(params.renderedTimeZone),
          claim_deadline: params.claimDeadline,
          reply_markup: params.replyMarkup ?? null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'grant_id' },
      );
    if (error && error.code !== '42P01' && error.code !== '42703') {
      console.error('recordBonusSpinTelegramDelivery error:', error.code ?? error.message);
    }
  } catch (err) {
    console.error('recordBonusSpinTelegramDelivery exception:', err instanceof Error ? err.message : 'unknown error');
  }

  try {
    await supabase
      .from('notifications')
      .update({ telegram_message_id: params.telegramMessageId })
      .eq('event_key', `bonus_grant:${params.grantId}`)
      .eq('profile_id', params.profileId)
      .is('telegram_message_id', null);
  } catch {
    // Non-fatal fallback notification sync
  }
}

const BONUS_SPIN_EDIT_CONCURRENCY = 5;
const syncStateByProfile = new Map<string, { targetTz: string; promise: Promise<BonusSpinSyncSummary> }>();
const latestRequestedTzByProfile = new Map<string, string>();

export function scheduleBackgroundTask(task: Promise<unknown>): void {
  const edgeRuntime = (globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }).EdgeRuntime;
  const safeTask = task.catch((err) => {
    console.error('background task error:', err instanceof Error ? err.message : 'unknown error');
  });
  if (edgeRuntime && typeof edgeRuntime.waitUntil === 'function') {
    edgeRuntime.waitUntil(safeTask);
  } else {
    void safeTask;
  }
}

export async function syncBonusSpinTelegramMessagesForProfile(params: {
  supabase: BonusSpinDeliverySupabaseClient;
  botToken: string | undefined;
  appUrl: string | null;
  profileId: string;
  tgId: number;
  targetTimeZone: unknown;
  fetchImpl?: FetchLike;
  sleepImpl?: (ms: number) => Promise<void>;
}): Promise<BonusSpinSyncSummary> {
  const empty: BonusSpinSyncSummary = {
    checked: 0,
    edited: 0,
    skippedUnchanged: 0,
    skippedInvalid: 0,
    failed: 0,
  };
  if (!params.botToken || !params.profileId || !Number.isSafeInteger(params.tgId) || params.tgId <= 0) {
    return empty;
  }

  const targetTz = resolveEffectiveBonusSpinTimeZone(params.targetTimeZone);
  const existingInFlight = syncStateByProfile.get(params.profileId);
  if (existingInFlight) {
    const queuedTz = latestRequestedTzByProfile.get(params.profileId);
    if (existingInFlight.targetTz === targetTz && (!queuedTz || queuedTz === targetTz)) {
      return existingInFlight.promise;
    }
    latestRequestedTzByProfile.set(params.profileId, targetTz);
    await existingInFlight.promise.catch(() => undefined);
    if (latestRequestedTzByProfile.get(params.profileId) !== targetTz) {
      return empty;
    }
    const postWaitInFlight = syncStateByProfile.get(params.profileId);
    if (postWaitInFlight && postWaitInFlight.targetTz === targetTz) {
      return postWaitInFlight.promise;
    }
  }

  const runPromise = (async (): Promise<BonusSpinSyncSummary> => {
    const summary: BonusSpinSyncSummary = { ...empty };
    try {
      const { data: deliveries, error: deliveriesError } = await params.supabase
        .from('bonus_spin_telegram_deliveries')
        .select('id, grant_id, profile_id, tg_id, telegram_chat_id, telegram_message_id, rendered_timezone, claim_deadline, reply_markup, edit_disabled')
        .eq('profile_id', params.profileId)
        .eq('edit_disabled', false)
        .not('claim_deadline', 'is', null)
        .neq('rendered_timezone', targetTz)
        .order('created_at', { ascending: false })
        .limit(50);

      if (deliveriesError) {
        if (deliveriesError.code !== '42P01' && deliveriesError.code !== '42703') {
          console.error('syncBonusSpinTelegramMessages deliveries query error:', deliveriesError.code ?? deliveriesError.message);
        }
        return summary;
      }

      const candidateDeliveries = (Array.isArray(deliveries) ? deliveries : []) as BonusSpinDeliveryRecord[];
      if (candidateDeliveries.length === 0) {
        return summary;
      }
      summary.checked = candidateDeliveries.length;

      const grantIds = [...new Set(candidateDeliveries.map((item) => item.grant_id))];
      const { data: grantsData, error: grantsError } = await params.supabase
        .from('bonus_spin_grants')
        .select('id, profile_id, amount, status, remaining, claim_deadline')
        .in('id', grantIds)
        .eq('profile_id', params.profileId);

      if (grantsError) {
        console.error('syncBonusSpinTelegramMessages grants query error:', grantsError.code ?? grantsError.message);
        return summary;
      }

      const grantById = new Map(
        ((Array.isArray(grantsData) ? grantsData : []) as BonusSpinGrantVerificationRow[]).map((grant) => [grant.id, grant]),
      );

      await runWithConcurrency(candidateDeliveries, BONUS_SPIN_EDIT_CONCURRENCY, async (delivery) => {
        const grant = grantById.get(delivery.grant_id);
        if (!verifyBonusSpinDeliveryOwnership({
          delivery,
          grant,
          profileId: params.profileId,
          tgId: params.tgId,
        }) || !grant) {
          summary.skippedInvalid += 1;
          return;
        }

        const claimUrl = params.appUrl ? `${params.appUrl}#bonus-grant=${grant.id}` : null;
        const previousPayload = buildBonusSpinTelegramPayload({
          amount: grant.amount,
          claimDeadline: grant.claim_deadline,
          recipientTimeZone: delivery.rendered_timezone,
          claimUrl,
          storedReplyMarkup: delivery.reply_markup ?? null,
        });
        const nextPayload = buildBonusSpinTelegramPayload({
          amount: grant.amount,
          claimDeadline: grant.claim_deadline,
          recipientTimeZone: targetTz,
          claimUrl,
          storedReplyMarkup: delivery.reply_markup ?? null,
        });

        // Prevent unnecessary repeated Telegram edit calls when formatted text is identical
        if (nextPayload.text === previousPayload.text) {
          summary.skippedUnchanged += 1;
          await params.supabase
            .from('bonus_spin_telegram_deliveries')
            .update({
              rendered_timezone: targetTz,
              updated_at: new Date().toISOString(),
            })
            .eq('id', delivery.id)
            .eq('rendered_timezone', delivery.rendered_timezone);
          return;
        }

        const editResult = await editBonusSpinTelegramMessageWithRetry({
          botToken: params.botToken!,
          chatId: delivery.telegram_chat_id,
          messageId: delivery.telegram_message_id,
          text: nextPayload.text,
          replyMarkup: nextPayload.reply_markup,
          fetchImpl: params.fetchImpl,
          sleepImpl: params.sleepImpl,
        });

        const nowIso = new Date().toISOString();
        if (editResult.ok) {
          if (editResult.notModified) {
            summary.skippedUnchanged += 1;
          } else {
            summary.edited += 1;
          }
          await params.supabase
            .from('bonus_spin_telegram_deliveries')
            .update({
              rendered_timezone: targetTz,
              claim_deadline: grant.claim_deadline,
              last_edited_at: nowIso,
              last_edit_error: null,
              updated_at: nowIso,
            })
            .eq('id', delivery.id)
            .eq('rendered_timezone', delivery.rendered_timezone);
        } else {
          summary.failed += 1;
          await params.supabase
            .from('bonus_spin_telegram_deliveries')
            .update({
              edit_disabled: editResult.permanent,
              last_edit_error: editResult.error.slice(0, 500),
              updated_at: nowIso,
            })
            .eq('id', delivery.id);
        }
      });
      return summary;
    } catch (err) {
      console.error('syncBonusSpinTelegramMessages exception:', err instanceof Error ? err.message : 'unknown error');
      return summary;
    }
  })();

  syncStateByProfile.set(params.profileId, { targetTz, promise: runPromise });
  try {
    return await runPromise;
  } finally {
    if (syncStateByProfile.get(params.profileId)?.promise === runPromise) {
      syncStateByProfile.delete(params.profileId);
    }
    if (latestRequestedTzByProfile.get(params.profileId) === targetTz) {
      latestRequestedTzByProfile.delete(params.profileId);
    }
  }
}
