import { createClient } from 'npm:@supabase/supabase-js@2';
import { Cell, loadMessage, beginCell, type Message } from 'npm:@ton/core@0.63.1';
import {
  buildCorsHeaders,
  constantTimeEqual,
  getFallbackTonAddress,
  getMiniAppButtonUrl,
  isAdminAuthorized,
  isPlaceholderValue,
} from '../_shared/config.ts';

const corsHeaders = buildCorsHeaders('GET, POST, PUT, DELETE, OPTIONS', 'X-Admin-Secret');

const RATE_LIMIT_RECHECK_SECONDS = 30;
const RATE_LIMIT_NEW_SUBMITS_WINDOW_SECONDS = 300;
const RATE_LIMIT_NEW_SUBMITS_MAX = 5;

type TelegramUser = { id: number };

function parseNanoValue(value: unknown): bigint | null {
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) return BigInt(value.trim());
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) return BigInt(value);
  return null;
}

function computeNormalizedExtMessageHash(bocBase64: string): string | null {
  try {
    const cell = Cell.fromBase64(bocBase64);
    const message = loadMessage(cell.beginParse());
    return normalizeExtMessageHash(message);
  } catch (err) {
    console.error('Failed to parse BOC or compute message hash:', err);
    return null;
  }
}

function normalizeExtMessageHash(message: Message): string | null {
  if (message.info.type !== 'external-in') return null;
  const cell = beginCell()
    .storeUint(2, 2)
    .storeUint(0, 2)
    .storeAddress(message.info.dest)
    .storeUint(0, 4)
    .storeBit(false)
    .storeBit(true)
    .storeRef(message.body)
    .endCell();
  return Array.from(cell.hash()).map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

type TonApiAddress = string | { address?: string };

type TonApiMsg = {
  value?: string | number;
  source?: TonApiAddress;
  destination?: TonApiAddress;
};

type TonApiTransaction = {
  hash?: string;
  success?: boolean;
  utime?: number;
  account?: { address?: string };
  in_msg?: TonApiMsg;
  out_msgs?: TonApiMsg[];
  block?: { workchain?: number } | string;
};

function getTonAddress(value: TonApiAddress | undefined): string | null {
  if (typeof value === 'string') return value;
  return typeof value?.address === 'string' ? value.address : null;
}

type VerifiedTransaction = {
  tonValue: number;
  onChainTxHash: string;
};

// Look up the exact on-chain transaction by its normalized external-in message
// hash using TonAPI. Verifies: successful execution, sender wallet matches the
// user's connected wallet, an outgoing internal message to the configured
// receiving address, exact TON amount in integer nanotons, and mainnet
// (workchain 0). Returns null if the transaction has not been indexed yet, the
// API is unavailable, or any verification check fails.
async function lookupAndVerifyTransaction(
  msgHash: string,
  expectedReceivingAddress: string,
  declaredAmount: number,
  expectedSenderAddress: string,
  tonApiKey?: string,
): Promise<VerifiedTransaction | null> {
  try {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (tonApiKey) headers['Authorization'] = `Bearer ${tonApiKey}`;
    const resp = await fetch(`https://tonapi.io/v2/blockchain/messages/${msgHash}/transaction`, {
      headers,
    });
    if (!resp.ok) {
      if (resp.status !== 404) console.error('TonAPI message-hash lookup failed:', resp.status);
      return null;
    }
    const data = await resp.json().catch(() => null) as TonApiTransaction | null;
    if (!data?.hash) return null;

    // 1. Transaction must have executed successfully.
    if (data.success !== true) {
      console.error('TonAPI transaction not successful:', data.hash);
      return null;
    }

    // 2. Must be on mainnet (workchain 0).
    if (data.block?.workchain !== undefined && data.block.workchain !== 0) {
      console.error('TonAPI transaction on wrong workchain:', data.block.workchain);
      return null;
    }

    // TonAPI exposes the external sender as the transaction account and addresses as objects.
    const transactionSender = getTonAddress(data.in_msg?.source) ?? data.account?.address ?? null;
    if (!transactionSender || !sameTonAddress(transactionSender, expectedSenderAddress)) {
      console.error('TonAPI transaction sender does not match connected wallet:', data.hash);
      return null;
    }

    // 4. One of the outgoing internal messages must go to the configured
    //    AUREVIX receiving address with the exact declared TON amount,
    //    compared as integer nanotons (no floating-point tolerance).
    const declaredNano = BigInt(Math.round(declaredAmount * 1e9));
    const outMsgs = Array.isArray(data.out_msgs) ? data.out_msgs : [];
    for (const outMsg of outMsgs) {
      const nanoValue = parseNanoValue(outMsg.value);
      if (nanoValue === null || nanoValue <= 0n) continue;

      const destination = getTonAddress(outMsg.destination);
      if (!destination || !sameTonAddress(destination, expectedReceivingAddress)) continue;
      if (nanoValue !== declaredNano) continue;

      const tonValue = Number(nanoValue) / 1e9;
      if (!Number.isFinite(tonValue) || tonValue <= 0) continue;

      return { tonValue, onChainTxHash: data.hash };
    }

    // No matching outgoing internal message found.
    console.error('TonAPI transaction has no out_msg matching receiving address + amount:', data.hash);
    return null;
  } catch (err) {
    console.error('TonAPI message-hash lookup error:', err);
    return null;
  }
}

async function waitForVerifiedTransaction(
  msgHash: string,
  expectedReceivingAddress: string,
  declaredAmount: number,
  expectedSenderAddress: string,
  tonApiKey: string | undefined,
  isAdminRetry: boolean,
): Promise<VerifiedTransaction | null> {
  // Admin retries (monitor) only do a single quick lookup — the cron runs
  // every minute, so there is no need to poll for 60 seconds inside one call.
  // User submissions poll longer since the user is actively waiting.
  const delaysMs = isAdminRetry
    ? [0]
    : [0, 3000, 4000, 4000, 4000, 4000, 4000, 4000, 4000, 4000, 4000, 4000];

  for (const delayMs of delaysMs) {
    if (delayMs > 0) await new Promise<void>((resolve) => setTimeout(resolve, delayMs));
    const verifiedTx = await lookupAndVerifyTransaction(
      msgHash,
      expectedReceivingAddress,
      declaredAmount,
      expectedSenderAddress,
      tonApiKey,
    );
    if (verifiedTx) return verifiedTx;
  }

  return null;
}

async function verifyTelegramInitData(initData: string): Promise<TelegramUser | null> {
  const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN');
  if (!botToken || !initData) return null;

  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  const authDate = Number(params.get('auth_date'));
  if (!hash || !authDate || Date.now() / 1000 - authDate < 0 || Date.now() / 1000 - authDate >= 86400) return null;

  params.delete('hash');
  const dataCheckString = Array.from(params.entries())
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, value]) => `${key}=${value}`)
    .join('\n');

  const encoder = new TextEncoder();
  const secretKey = await crypto.subtle.importKey('raw', encoder.encode('WebAppData'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const secret = await crypto.subtle.sign('HMAC', secretKey, encoder.encode(botToken));
  const validationKey = await crypto.subtle.importKey('raw', secret, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const computed = await crypto.subtle.sign('HMAC', validationKey, encoder.encode(dataCheckString));
  const computedHash = Array.from(new Uint8Array(computed)).map((byte) => byte.toString(16).padStart(2, '0')).join('');
  if (!constantTimeEqual(computedHash, hash)) return null;

  try {
    return JSON.parse(params.get('user') ?? '') as TelegramUser;
  } catch {
    return null;
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

async function sendBotNotification(
  botToken: string,
  chatId: number,
  title: string,
  message: string,
  buttonLabel?: string,
  destination?: 'dashboard' | 'mining' | 'referrals',
): Promise<{ messageId: number } | null> {
  try {
    const buttonUrl = buttonLabel ? getMiniAppButtonUrl(`/${destination ?? 'dashboard'}`) : null;
    const resp = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: `<b>${escapeHtml(title)}</b>\n\n${escapeHtml(message)}`,
        parse_mode: 'HTML',
        ...(buttonLabel && buttonUrl ? {
          reply_markup: {
            inline_keyboard: [[
              { text: `Open ${buttonLabel}`, web_app: { url: buttonUrl } },
            ]],
          },
        } : {}),
      }),
    });
    const data = await resp.json().catch(() => null);
    if (data?.ok && typeof data.result?.message_id === 'number') {
      return { messageId: data.result.message_id };
    }
    console.error('Telegram sendMessage failed:', data?.description ?? 'unknown');
    return null;
  } catch (err) {
    console.error('Telegram sendMessage error:', err);
    return null;
  }
}

async function editBotNotification(
  botToken: string,
  chatId: number,
  messageId: number,
  title: string,
  message: string,
  buttonLabel?: string,
  destination?: 'dashboard' | 'mining' | 'referrals',
): Promise<boolean> {
  try {
    const buttonUrl = buttonLabel ? getMiniAppButtonUrl(`/${destination ?? 'dashboard'}`) : null;
    const resp = await fetch(`https://api.telegram.org/bot${botToken}/editMessageText`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        message_id: messageId,
        text: `<b>${escapeHtml(title)}</b>\n\n${escapeHtml(message)}`,
        parse_mode: 'HTML',
        ...(buttonLabel && buttonUrl ? {
          reply_markup: {
            inline_keyboard: [[
              { text: `Open ${buttonLabel}`, web_app: { url: buttonUrl } },
            ]],
          },
        } : { inline_keyboard: [] }),
      }),
    });
    const data = await resp.json().catch(() => null);
    if (data?.ok) return true;
    console.error('Telegram editMessageText failed:', data?.description ?? 'unknown');
    return false;
  } catch (err) {
    console.error('Telegram editMessageText error:', err);
    return false;
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!supabaseUrl || !serviceKey) {
      return new Response(
        JSON.stringify({ error: 'Server misconfiguration' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    const supabase = createClient(supabaseUrl, serviceKey);

    const body = await req.json();
    const { profileId, txHash, token, amount, receivingAddress, initData, planId } = body as {
      profileId?: unknown; txHash?: unknown; token?: unknown; amount?: unknown;
      receivingAddress?: unknown; initData?: unknown; planId?: unknown;
    };

    if (
      typeof profileId !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(profileId) ||
      typeof txHash !== 'string' ||
      txHash.length === 0 ||
      typeof amount !== 'number' ||
      !Number.isFinite(amount) ||
      amount <= 0 ||
      typeof receivingAddress !== 'string'
    ) {
      return new Response(
        JSON.stringify({ error: 'Missing required fields' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    if (token !== 'TON') {
      return new Response(
        JSON.stringify({ error: 'This deposit token is not supported' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    const isAdminRetry = isAdminAuthorized(req);
    const telegramUser = isAdminRetry ? null : await verifyTelegramInitData(typeof initData === 'string' ? initData : '');
    if (!isAdminRetry && !telegramUser) {
      return new Response(
        JSON.stringify({ error: 'Unauthorized' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    const { data: profile, error: profileErr } = await supabase
      .from('profiles')
      .select('id, tg_id, wallet_address')
      .eq('id', profileId)
      .maybeSingle();
    if (profileErr || !profile || (!isAdminRetry && profile.tg_id !== telegramUser?.id)) {
      return new Response(
        JSON.stringify({ error: 'Profile not found or access denied' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    const { data: depositSettings } = await supabase
      .from('deposit_settings')
      .select('ton_receiving_address')
      .eq('id', 1)
      .maybeSingle();
    const dbAddress = depositSettings?.ton_receiving_address;
    const currentAddress = dbAddress && !isPlaceholderValue(dbAddress) && dbAddress !== 'UQC7glmir0F6g6CTttN3SrPpHLmY6bP3VBY0JqtiRpeZYB0E'
      ? dbAddress
      : getFallbackTonAddress();

    // For admin retries (including the automatic monitor), accept the deposit's
    // original stored receiving address so pending deposits sent to a previous
    // wallet address can still be verified after an admin changes the address.
    if (isAdminRetry) {
      const { data: existingDeposit } = await supabase
        .from('deposit_verifications')
        .select('receiving_address')
        .eq('profile_id', profileId)
        .eq('tx_hash', txHash)
        .maybeSingle();
      if (existingDeposit?.receiving_address && !isPlaceholderValue(existingDeposit.receiving_address)) {
        // Use the stored address — it was valid when the deposit was submitted.
      } else if (!currentAddress || receivingAddress !== currentAddress) {
        return new Response(
          JSON.stringify({ error: 'Invalid receiving address', status: 'failed' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }
    } else if (!currentAddress) {
      return new Response(
        JSON.stringify({ error: 'Deposit receiving address is not configured', status: 'failed' }),
        { status: 503, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    } else if (receivingAddress !== currentAddress) {
      return new Response(
        JSON.stringify({ error: 'Invalid receiving address', status: 'failed' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    const expectedSender = profile.wallet_address ?? null;
    if (!expectedSender) {
      return new Response(
        JSON.stringify({ status: 'pending', message: 'Connect a wallet before verifying a deposit.' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    // Compute the normalized external-in message hash from the TON Connect BOC.
    // This cryptographically binds this deposit submission to one exact on-chain
    // transaction. If the BOC cannot be parsed, the deposit cannot be verified.
    const extMsgHash = computeNormalizedExtMessageHash(txHash);

    // Admin retries: the deposit row already exists. Skip the insert attempt
    // (which always hits a 23505 unique violation) and fetch the row once.
    // This saves 2 DB round-trips per monitor verification.
    if (isAdminRetry) {
      const { data: existingRow } = await supabase
        .from('deposit_verifications')
        .select('status, ext_msg_hash, receiving_address')
        .eq('profile_id', profileId)
        .eq('tx_hash', txHash)
        .maybeSingle();

      if (existingRow?.status === 'confirmed') {
        return new Response(
          JSON.stringify({ status: 'confirmed', message: 'Already credited' }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }

      // Use the stored ext_msg_hash if the row has one (avoids re-parsing BOC).
      const effectiveMsgHash = existingRow?.ext_msg_hash ?? extMsgHash;

      // Stamp last_checked_at for the admin retry.
      await supabase
        .from('deposit_verifications')
        .update({ last_checked_at: new Date().toISOString() })
        .eq('profile_id', profileId)
        .eq('tx_hash', txHash)
        .eq('status', 'pending');

      if (!effectiveMsgHash) {
        return new Response(
          JSON.stringify({ status: 'pending', message: 'Transaction not yet confirmed on-chain. Will be credited once confirmed.' }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }

      const tonApiKey = Deno.env.get('TONAPI_KEY');
      const verifiedTx = await waitForVerifiedTransaction(effectiveMsgHash, receivingAddress, amount, expectedSender, tonApiKey, true);

      if (!verifiedTx) {
        return new Response(
          JSON.stringify({ status: 'pending', message: 'Transaction not yet confirmed on-chain. Will be credited once confirmed.' }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }

      const onChainAmount = verifiedTx.tonValue;
      const matchedTxHash = verifiedTx.onChainTxHash;

      const { data: creditResult, error: creditError } = await supabase.rpc('credit_verified_deposit', {
        p_profile_id: profileId,
        p_tx_hash: txHash,
        p_token: token,
        p_amount: onChainAmount,
        p_receiving_address: receivingAddress,
        p_tg_id: profile.tg_id,
        p_plan_id: typeof planId === 'string' ? planId : null,
        p_on_chain_tx_hash: matchedTxHash,
      });

      if (creditError || (creditResult && creditResult.error)) {
        const msg = creditError?.message || creditResult?.error || 'Credit failed';
        if (msg.includes('ALREADY_CREDITED')) {
          return new Response(
            JSON.stringify({ status: 'confirmed', message: 'Already credited' }),
            { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
          );
        }
        await supabase
          .from('deposit_verifications')
          .update({ status: 'failed', verified_at: new Date().toISOString(), credited: false, failure_reason: msg })
          .eq('profile_id', profileId)
          .eq('tx_hash', txHash)
          .eq('status', 'pending');
        return new Response(
          JSON.stringify({ error: 'Deposit processing failed', status: 'failed' }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }

      // Send Telegram notifications for admin-retry credits (same logic as user path).
      const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN');
      if (botToken && creditResult) {
        const depositEventKey = creditResult.deposit_event_key as string | undefined;
        const depositorTgId = creditResult.notification_tg_id as number | undefined;
        const depositTitle = creditResult.deposit_title as string | undefined;
        const planName = typeof creditResult.plan === 'string' ? creditResult.plan : null;
        const depositMessage = depositTitle === 'Mining Plan Activated' && planName
          ? `⛏️ Your payment has been verified on the TON blockchain, and your ${planName} mining plan is now active.\n\n🚀 Start mining, earn AVX, and grow your rewards with AUREVIX!`
          : `💎 Your deposit of ${Number(creditResult.amount ?? onChainAmount).toFixed(4)} TON has been verified on the TON blockchain and successfully credited to your balance.\n\n💰 Your funds are now available in your AUREVIX account.`;
        const telegramTitle = depositTitle === 'Mining Plan Activated' ? '🎉 Mining Plan Activated!' : '🎉 Deposit Confirmed!';

        if (depositEventKey && depositorTgId && depositTitle && depositMessage) {
          const { data: depNotif } = await supabase
            .from('notifications')
            .select('id, telegram_message_id')
            .eq('event_key', depositEventKey)
            .maybeSingle();
          if (depNotif && !depNotif.telegram_message_id) {
            const tgResp = await sendBotNotification(botToken, depositorTgId, telegramTitle, depositMessage,
              depositTitle === 'Mining Plan Activated' ? 'Mine' : 'AUREVIX',
              depositTitle === 'Mining Plan Activated' ? 'mining' : 'dashboard');
            if (tgResp?.messageId) {
              await supabase.from('notifications').update({ telegram_message_id: tgResp.messageId }).eq('id', depNotif.id);
            }
          } else if (depNotif && typeof depNotif.telegram_message_id === 'number' && depositTitle === 'Mining Plan Activated') {
            await editBotNotification(botToken, depositorTgId, depNotif.telegram_message_id, telegramTitle, depositMessage, 'Mine', 'mining');
          }
        }

        const referralEventKey = creditResult.referral_event_key as string | undefined;
        const referrerTgId = creditResult.notification_referrer_tg_id as number | undefined;
        const referralMessage = creditResult.referral_message as string | undefined;
        const referralTelegramMessage = referralMessage
          ? `👥 ${referralMessage.replace(' made an eligible deposit and', ' made an eligible deposit, and')}\n\n🚀 Keep inviting friends and earn more rewards with AUREVIX!`
          : undefined;
        if (referralEventKey && referrerTgId && referralTelegramMessage) {
          const { data: refNotif } = await supabase
            .from('notifications')
            .select('id, telegram_message_id')
            .eq('event_key', referralEventKey)
            .maybeSingle();
          if (refNotif && !refNotif.telegram_message_id) {
            const tgResp = await sendBotNotification(botToken, referrerTgId, '🎉 Referral Reward Credited!', referralTelegramMessage, 'Referrals', 'referrals');
            if (tgResp?.messageId) {
              await supabase.from('notifications').update({ telegram_message_id: tgResp.messageId }).eq('id', refNotif.id);
            }
          }
        }
      }

      return new Response(
        JSON.stringify({ status: 'confirmed', amount: onChainAmount }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    // --- User submission path (non-admin) ---
    const { error: verificationInsertError } = await supabase
      .from('deposit_verifications')
      .insert({
        profile_id: profileId,
        tx_hash: txHash,
        token,
        amount,
        status: 'pending',
        receiving_address: receivingAddress,
        sender_address: expectedSender,
        credited: false,
        plan_id: typeof planId === 'string' ? planId : null,
        ext_msg_hash: extMsgHash,
      });

    if (verificationInsertError && verificationInsertError.code !== '23505') {
      return new Response(
        JSON.stringify({ error: 'Deposit could not be submitted', status: 'failed' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    if (verificationInsertError?.code === '23505') {
      const { data: existingVerification } = await supabase
        .from('deposit_verifications')
        .select('status, created_at')
        .eq('profile_id', profileId)
        .eq('tx_hash', txHash)
        .maybeSingle();
      if (existingVerification?.status === 'confirmed') {
        const existingBotToken = Deno.env.get('TELEGRAM_BOT_TOKEN');
        if (existingBotToken) {
          const { data: existingNotification } = await supabase
            .from('notifications')
            .select('title, message, telegram_message_id')
            .eq('event_key', `deposit:${txHash}:confirmed`)
            .maybeSingle();
          if (existingNotification && typeof existingNotification.telegram_message_id === 'number') {
            const planName = existingNotification.message.match(/the ["']([^"']+)["'] mining plan is now active/i)?.[1]
              ?? existingNotification.message.match(/Your (.+?) mining plan is active/i)?.[1];
            const isPlan = existingNotification.title === 'Mining Plan Activated' && Boolean(planName);
            const telegramTitle = isPlan ? '🎉 Mining Plan Activated!' : '🎉 Deposit Confirmed!';
            const telegramMessage = isPlan
              ? `⛏️ Your payment has been verified on the TON blockchain, and your ${planName} mining plan is now active.\n\n🚀 Start mining, earn AVX, and grow your rewards with AUREVIX!`
              : existingNotification.message.replace(
                /^Your deposit of (.+?) has been verified on the TON blockchain and credited to your balance\.$/,
                '💎 Your deposit of $1 has been verified on the TON blockchain and successfully credited to your balance.\n\n💰 Your funds are now available in your AUREVIX account.',
              );
            await editBotNotification(
              existingBotToken,
              profile.tg_id,
              existingNotification.telegram_message_id,
              telegramTitle,
              telegramMessage,
              isPlan ? 'Mine' : 'AUREVIX',
              isPlan ? 'mining' : 'dashboard',
            );
          }
        }
        return new Response(
          JSON.stringify({ status: 'confirmed', message: 'Already credited' }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }
    }

    // --- Rate limiting (server-side, database-backed, concurrency-safe) ---
    // Admin retries bypass rate limiting so pending deposits can always be
    // force-checked from the admin panel.
    if (!isAdminRetry) {
      // 1. Per-deposit-record 30-second cooldown.
      // Use an atomic conditional update: only stamps last_checked_at if the
      // previous stamp is older than 30 seconds or null. If zero rows are
      // returned, another request checked recently and we return pending.
      const cooldownResult = await supabase
        .from('deposit_verifications')
        .update({ last_checked_at: new Date().toISOString() })
        .eq('profile_id', profileId)
        .eq('tx_hash', txHash)
        .eq('status', 'pending')
        .or(`last_checked_at.is.null,last_checked_at.lt.${new Date(Date.now() - RATE_LIMIT_RECHECK_SECONDS * 1000).toISOString()}`)
        .select('id');

      if (!cooldownResult.data || cooldownResult.data.length === 0) {
        return new Response(
          JSON.stringify({ status: 'pending', message: 'Transaction not yet confirmed on-chain. Will be credited once confirmed.' }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }

      // 2. Per-Telegram-user new-submission limit (5 per 5 minutes).
      // profile_id maps 1:1 to a Telegram user, so counting by profile_id is
      // equivalent to counting per user.
      const windowStart = new Date(Date.now() - RATE_LIMIT_NEW_SUBMITS_WINDOW_SECONDS * 1000).toISOString();
      const { count: recentSubmitCount } = await supabase
        .from('deposit_verifications')
        .select('id', { count: 'exact', head: true })
        .eq('profile_id', profileId)
        .gte('created_at', windowStart);

      if (recentSubmitCount !== null && recentSubmitCount >= RATE_LIMIT_NEW_SUBMITS_MAX) {
        return new Response(
          JSON.stringify({ error: 'Too many deposit attempts. Please wait a few minutes and try again.', status: 'failed' }),
          { status: 429, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }
    } else {
      // Admin retry: stamp last_checked_at without the cooldown condition.
      await supabase
        .from('deposit_verifications')
        .update({ last_checked_at: new Date().toISOString() })
        .eq('profile_id', profileId)
        .eq('tx_hash', txHash)
        .eq('status', 'pending');
    }

    // --- Exact transaction verification via normalized message hash ---
    // There is no fuzzy-scan fallback. If the exact lookup fails, the deposit
    // remains pending and will be retried with the same hash.
    if (!extMsgHash) {
      return new Response(
        JSON.stringify({ status: 'pending', message: 'Transaction not yet confirmed on-chain. Will be credited once confirmed.' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    const tonApiKey = Deno.env.get('TONAPI_KEY');
    const verifiedTx = await waitForVerifiedTransaction(extMsgHash, receivingAddress, amount, expectedSender, tonApiKey, isAdminRetry);

    if (!verifiedTx) {
      return new Response(
        JSON.stringify({ status: 'pending', message: 'Transaction not yet confirmed on-chain. Will be credited once confirmed.' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    const onChainAmount = verifiedTx.tonValue;
    const matchedTxHash = verifiedTx.onChainTxHash;
    const creditTxHash = txHash;

    const { data: creditResult, error: creditError } = await supabase.rpc('credit_verified_deposit', {
      p_profile_id: profileId,
      p_tx_hash: creditTxHash,
      p_token: token,
      p_amount: onChainAmount,
      p_receiving_address: receivingAddress,
      p_tg_id: profile.tg_id,
      p_plan_id: typeof planId === 'string' ? planId : null,
      p_on_chain_tx_hash: matchedTxHash,
    });

    if (creditError || (creditResult && creditResult.error)) {
      const msg = creditError?.message || creditResult?.error || 'Credit failed';
      await supabase
        .from('deposit_verifications')
        .update({ status: 'failed', verified_at: new Date().toISOString(), credited: false, failure_reason: msg })
        .eq('profile_id', profileId)
        .eq('tx_hash', txHash)
        .eq('status', 'pending');
      if (msg.includes('ALREADY_CREDITED')) {
        const { data: existingNotification } = await supabase
          .from('notifications')
          .select('id, title, message, telegram_message_id')
          .eq('event_key', `deposit:${txHash}:confirmed`)
          .maybeSingle();
        const existingBotToken = Deno.env.get('TELEGRAM_BOT_TOKEN');
        if (
          existingBotToken &&
          existingNotification &&
          typeof existingNotification.telegram_message_id === 'number'
        ) {
          const planName = existingNotification.message.match(/the ["']([^"']+)["'] mining plan is now active/i)?.[1]
            ?? existingNotification.message.match(/Your (.+?) mining plan is active/i)?.[1];
          const isPlan = existingNotification.title === 'Mining Plan Activated' && Boolean(planName);
          const telegramTitle = isPlan ? '🎉 Mining Plan Activated!' : '🎉 Deposit Confirmed!';
          const telegramMessage = isPlan
            ? `⛏️ Your payment has been verified on the TON blockchain, and your ${planName} mining plan is now active.\n\n🚀 Start mining, earn AVX, and grow your rewards with AUREVIX!`
            : existingNotification.message.replace(
              /^Your deposit of (.+?) has been verified on the TON blockchain and credited to your balance\.$/,
              '💎 Your deposit of $1 has been verified on the TON blockchain and successfully credited to your balance.\n\n💰 Your funds are now available in your AUREVIX account.',
            );
          await editBotNotification(
            existingBotToken,
            profile.tg_id,
            existingNotification.telegram_message_id,
            telegramTitle,
            telegramMessage,
            isPlan ? 'Mine' : 'AUREVIX',
            isPlan ? 'mining' : 'dashboard',
          );
        }
        return new Response(
          JSON.stringify({ status: 'confirmed', message: 'Already credited' }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }
      if (msg.includes('DEPOSIT_BELOW_MINIMUM')) {
        return new Response(
          JSON.stringify({ error: creditResult?.message || msg, status: 'failed' }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({ error: 'Deposit processing failed', status: 'failed' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    // Send Telegram bot notifications for deposit-confirmed and referral-reward.
    const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN');
    if (botToken && creditResult) {
      const depositEventKey = creditResult.deposit_event_key as string | undefined;
      const depositorTgId = creditResult.notification_tg_id as number | undefined;
      const depositTitle = creditResult.deposit_title as string | undefined;
      const planName = typeof creditResult.plan === 'string' ? creditResult.plan : null;
      const depositMessage = depositTitle === 'Mining Plan Activated' && planName
        ? `⛏️ Your payment has been verified on the TON blockchain, and your ${planName} mining plan is now active.\n\n🚀 Start mining, earn AVX, and grow your rewards with AUREVIX!`
        : `💎 Your deposit of ${Number(creditResult.amount ?? onChainAmount).toFixed(4)} TON has been verified on the TON blockchain and successfully credited to your balance.\n\n💰 Your funds are now available in your AUREVIX account.`;
      const telegramTitle = depositTitle === 'Mining Plan Activated'
        ? '🎉 Mining Plan Activated!'
        : '🎉 Deposit Confirmed!';

      if (depositEventKey && depositorTgId && depositTitle && depositMessage) {
        const { data: depNotif } = await supabase
          .from('notifications')
          .select('id, telegram_message_id')
          .eq('event_key', depositEventKey)
          .maybeSingle();

        if (depNotif && depositTitle === 'Mining Plan Activated' && typeof depNotif.telegram_message_id === 'number') {
          await editBotNotification(
            botToken,
            depositorTgId,
            depNotif.telegram_message_id,
            telegramTitle,
            depositMessage,
            'Mine',
            'mining',
          );
        } else if (depNotif && !depNotif.telegram_message_id) {
          const tgResp = await sendBotNotification(
            botToken,
            depositorTgId,
            telegramTitle,
            depositMessage,
            depositTitle === 'Mining Plan Activated' ? 'Mine' : 'AUREVIX',
            depositTitle === 'Mining Plan Activated' ? 'mining' : 'dashboard',
          );
          if (tgResp?.messageId) {
            await supabase
              .from('notifications')
              .update({ telegram_message_id: tgResp.messageId })
              .eq('id', depNotif.id);
          }
        }
      }

      const referralEventKey = creditResult.referral_event_key as string | undefined;
      const referrerTgId = creditResult.notification_referrer_tg_id as number | undefined;
      const referralTitle = creditResult.referral_title as string | undefined;
      const referralMessage = creditResult.referral_message as string | undefined;
      const referralTelegramMessage = referralMessage
        ? `👥 ${referralMessage.replace(' made an eligible deposit and', ' made an eligible deposit, and')}\n\n🚀 Keep inviting friends and earn more rewards with AUREVIX!`
        : undefined;

      if (referralEventKey && referrerTgId && referralTitle && referralTelegramMessage) {
        const { data: refNotif } = await supabase
          .from('notifications')
          .select('id, telegram_message_id')
          .eq('event_key', referralEventKey)
          .maybeSingle();

        if (refNotif && !refNotif.telegram_message_id) {
          const tgResp = await sendBotNotification(
            botToken,
            referrerTgId,
            '🎉 Referral Reward Credited!',
            referralTelegramMessage,
            'Referrals',
            'referrals',
          );
          if (tgResp?.messageId) {
            await supabase
              .from('notifications')
              .update({ telegram_message_id: tgResp.messageId })
              .eq('id', refNotif.id);
          }
        }
      }
    }

    return new Response(
      JSON.stringify({ status: 'confirmed', amount: onChainAmount }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );

  } catch (err) {
    console.error('verify-deposit error:', err);
    return new Response(
      JSON.stringify({ error: 'Internal error', status: 'failed' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  }
});

function sameTonAddress(a: string, b: string): boolean {
  const normalizedA = normalizeTonAddress(a);
  const normalizedB = normalizeTonAddress(b);
  return normalizedA !== null && normalizedA === normalizedB;
}

function normalizeTonAddress(address: string): string | null {
  const value = address.trim();
  const rawMatch = value.toLowerCase().match(/^(-?1|0):([0-9a-f]{64})$/);
  if (rawMatch) return `${rawMatch[1]}:${rawMatch[2]}`;

  if (!/^[a-z0-9_-]{48}$/i.test(value)) return null;
  try {
    const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const bytes = Uint8Array.from(atob(padded), (character) => character.charCodeAt(0));
    if (bytes.length !== 36) return null;
    const workchain = bytes[1] >= 128 ? bytes[1] - 256 : bytes[1];
    const hash = Array.from(bytes.slice(2, 34)).map((byte) => byte.toString(16).padStart(2, '0')).join('');
    return `${workchain}:${hash}`;
  } catch {
    return null;
  }
}

// verify-deposit v4 — exact transaction binding only, no fuzzy scan
// Supports admin retries with stored receiving address for wallet address changes.
