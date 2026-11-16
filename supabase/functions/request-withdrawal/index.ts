import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Client-Info, Apikey',
};
const jsonHeaders = { ...corsHeaders, 'Content-Type': 'application/json' };
const appUrl = 'https://mintrix-preview.pages.dev';

const RPC_ERROR_CODES: Record<string, string> = {
  'Amount must be positive': 'AMOUNT_INVALID',
  MINIMUM_WITHDRAWAL: 'MINIMUM_WITHDRAWAL',
  'Wallet address required': 'WALLET_REQUIRED',
  'Wallet address must match your connected wallet': 'WALLET_MISMATCH',
  'You can only make one withdrawal request per day': 'DAILY_LIMIT',
  'Amount exceeds withdrawable balance': 'EXCEEDS_WITHDRAWABLE',
  FREE_MEMBER_BLOCKED: 'FREE_MEMBER_BLOCKED',
};

type RequestBody = {
  profileId?: unknown;
  amount?: unknown;
  wallet?: unknown;
  tgId?: unknown;
  initData?: unknown;
};

type TelegramUser = { id?: unknown };

function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: jsonHeaders });
}

function constantTimeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}

function bytesToHex(bytes: ArrayBuffer): string {
  return Array.from(new Uint8Array(bytes)).map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function verifyTelegramInitData(initData: string, botToken: string): Promise<number | null> {
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  const authDate = Number(params.get('auth_date'));
  const userJson = params.get('user');
  if (!hash || !userJson || !Number.isFinite(authDate)) return null;
  const age = Date.now() / 1000 - authDate;
  if (age < 0 || age >= 86400) return null;

  params.delete('hash');
  const dataCheckString = Array.from(params.entries())
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
    .map(([key, value]) => `${key}=${value}`)
    .join('\n');
  const encoder = new TextEncoder();
  const secretKey = await crypto.subtle.importKey('raw', encoder.encode('WebAppData'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const secret = await crypto.subtle.sign('HMAC', secretKey, encoder.encode(botToken));
  const hmacKey = await crypto.subtle.importKey('raw', secret, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const computedHash = bytesToHex(await crypto.subtle.sign('HMAC', hmacKey, encoder.encode(dataCheckString)));
  if (!constantTimeEqual(computedHash, hash)) return null;

  try {
    const user = JSON.parse(userJson) as TelegramUser;
    return typeof user.id === 'number' ? user.id : null;
  } catch {
    return null;
  }
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

async function sendTelegramMessage(botToken: string, chatId: number, text: string): Promise<number> {
  const telegramResponse = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      reply_markup: { inline_keyboard: [[{ text: 'Open Mintrix', web_app: { url: appUrl } }]] },
    }),
  });
  const data = await telegramResponse.json().catch(() => null) as { ok?: boolean; result?: { message_id?: number }; description?: string } | null;
  if (!telegramResponse.ok || !data?.ok || typeof data.result?.message_id !== 'number') {
    throw new Error(data?.description || 'Telegram message could not be sent');
  }
  return data.result.message_id;
}

async function deliverTelegram(supabase: ReturnType<typeof createClient>, botToken: string, eventKey: string, chatId: number, text: string) {
  const { data: claimToken, error: claimError } = await supabase.rpc('claim_withdrawal_telegram_delivery', { p_event_key: eventKey });
  if (claimError) throw new Error('Telegram delivery claim failed');
  if (!claimToken) return { sent: true, duplicate: true };

  try {
    const messageId = await sendTelegramMessage(botToken, chatId, text);
    const { error } = await supabase.rpc('complete_withdrawal_telegram_delivery', {
      p_event_key: eventKey,
      p_claim_token: claimToken,
      p_telegram_message_id: messageId,
    });
    if (error) throw new Error('Telegram delivery confirmation failed');
    return { sent: true, duplicate: false };
  } catch (error) {
    await supabase.rpc('fail_withdrawal_telegram_delivery', {
      p_event_key: eventKey,
      p_claim_token: claimToken,
      p_error: error instanceof Error ? error.message : 'Telegram delivery failed',
    });
    throw error;
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 200, headers: corsHeaders });

  try {
    if (req.method !== 'POST') return response({ error: 'WITHDRAWAL_FAILED' }, 405);
    const body = await req.json() as RequestBody;
    if (typeof body.profileId !== 'string' || typeof body.wallet !== 'string' || typeof body.initData !== 'string' || typeof body.tgId !== 'number' || typeof body.amount !== 'number') {
      return response({ error: 'WITHDRAWAL_FAILED' }, 400);
    }

    const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN');
    if (!botToken) return response({ error: 'SERVICE_UNAVAILABLE' }, 503);
    const verifiedTgId = await verifyTelegramInitData(body.initData, botToken);
    if (verifiedTgId === null || verifiedTgId !== body.tgId) return response({ error: 'IDENTITY_UNVERIFIED' }, 401);

    const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { data, error } = await supabase.rpc('request_withdrawal', {
      p_profile_id: body.profileId,
      p_amount: body.amount,
      p_wallet: body.wallet.trim(),
      p_tg_id: body.tgId,
    });
    if (error) {
      console.error('withdrawal database request failed:', error.message);
      return response({ error: 'SERVICE_UNAVAILABLE' }, 503);
    }
    if (data && data.error) {
      const code = typeof data.error === 'string' ? RPC_ERROR_CODES[data.error] : undefined;
      if (code) return response({ error: code, withdrawable: data.withdrawable, min: data.min }, 400);
      return response({ error: 'WITHDRAWAL_FAILED' }, 400);
    }

    const requestId = data?.request_id as string | undefined;
    if (!requestId) return response({ error: 'WITHDRAWAL_UNCONFIRMED' }, 500);

    const amountText = body.amount.toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
    const message = [
      '<b>📥 Withdrawal Request Received</b>',
      '',
      `Your withdrawal request for <b>${escapeHtml(amountText)} TON</b> has been submitted successfully and is awaiting review.`,
      '',
      '⏳ Your withdrawal is expected to be processed within 24 hours.',
      '',
      "📩 We'll notify you once your payment has been sent.",
    ].join('\n');

    try {
      const delivery = await deliverTelegram(supabase, botToken, `withdrawal:${requestId}:received`, body.tgId, message);
      return response({ success: true, telegramSent: delivery.sent && !delivery.duplicate });
    } catch (error) {
      console.error('withdrawal submission Telegram delivery failed:', error);
      return response({ success: true, telegramSent: false, warning: 'TELEGRAM_DELIVERY_FAILED' });
    }
  } catch (error) {
    console.error('request-withdrawal error:', error);
    return response({ error: 'WITHDRAWAL_FAILED' }, 500);
  }
});
