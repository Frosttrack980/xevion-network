import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Client-Info, Apikey, X-Admin-Secret',
};
const jsonHeaders = { ...corsHeaders, 'Content-Type': 'application/json' };
const appUrl = 'https://mintrix-preview.pages.dev';
const functionVersion = '2026-10-26-withdrawal-telegram-cleanup-v4';

function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: jsonHeaders });
}

async function callAdminRpc(name: string, payload: Record<string, unknown>): Promise<{ data: Record<string, unknown> | null; error: { message: string } | null }> {
  const url = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceKey) return { data: null, error: { message: 'Database service is unavailable' } };

  const rpcResponse = await fetch(`${url}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  const result = await rpcResponse.json().catch(() => null) as Record<string, unknown> | null;
  if (!rpcResponse.ok) {
    const message = typeof result?.message === 'string' ? result.message : typeof result?.error === 'string' ? result.error : `Database request failed (${rpcResponse.status})`;
    return { data: null, error: { message } };
  }
  return { data: result, error: null };
}

async function readAdminRows(path: string): Promise<Record<string, unknown>[]> {
  const url = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceKey) return [];
  const result = await fetch(`${url}/rest/v1/${path}`, {
    headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
  });
  const body = await result.json().catch(() => null) as unknown;
  return Array.isArray(body) ? body.filter((row): row is Record<string, unknown> => Boolean(row && typeof row === 'object')) : [];
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function hexToBytes(hex: string): Uint8Array {
  const cleanHex = hex.startsWith('0x') ? hex.slice(2) : hex;
  const bytes = new Uint8Array(cleanHex.length / 2);
  for (let index = 0; index < bytes.length; index += 1) bytes[index] = parseInt(cleanHex.slice(index * 2, index * 2 + 2), 16);
  return bytes;
}

function crc16(data: Uint8Array): number {
  let crc = 0;
  for (const byte of data) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc & 0x8000) !== 0 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc & 0xffff;
}

function bytesToBase64Url(data: Uint8Array): string {
  let binary = '';
  for (const byte of data) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function toUserFriendlyAddress(rawAddress: string, bounceable = false): string {
  if (!rawAddress) return rawAddress;

  let workchain: number;
  let keyBytes: Uint8Array;
  if (/^[A-Za-z0-9_-]{48}$/.test(rawAddress)) {
    const normalized = rawAddress.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - rawAddress.length % 4) % 4);
    const binary = atob(normalized);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    if (bytes.length !== 36 || (bytes[0] & 0x3f) !== 0x11 && (bytes[0] & 0x3f) !== 0x51) return rawAddress;
    const payload = bytes.slice(0, 34);
    const expectedCrc = (bytes[34] << 8) | bytes[35];
    if (crc16(payload) !== expectedCrc) return rawAddress;
    workchain = payload[1] === 0xff ? -1 : payload[1];
    keyBytes = payload.slice(2);
  } else {
    const parts = rawAddress.split(':');
    if (parts.length !== 2) return rawAddress;
    workchain = Number(parts[0]);
    keyBytes = hexToBytes(parts[1]);
  }
  if (!Number.isInteger(workchain) || (workchain !== 0 && workchain !== -1) || keyBytes.length !== 32) return rawAddress;

  const payload = new Uint8Array(34);
  payload[0] = bounceable ? 0x11 : 0x51;
  payload[1] = workchain < 0 ? 0xff : workchain & 0xff;
  payload.set(keyBytes, 2);
  const crc = crc16(payload);
  const fullData = new Uint8Array(36);
  fullData.set(payload);
  fullData[34] = (crc >> 8) & 0xff;
  fullData[35] = crc & 0xff;
  return bytesToBase64Url(fullData);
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

async function deleteTelegramMessage(botToken: string, chatId: number, messageId: number): Promise<void> {
  const telegramResponse = await fetch(`https://api.telegram.org/bot${botToken}/deleteMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, message_id: messageId }),
  });
  const data = await telegramResponse.json().catch(() => null) as { ok?: boolean; description?: string } | null;
  const description = data?.description ?? '';
  if (!telegramResponse.ok || !data?.ok) {
    if (/message to delete not found|message not found/i.test(description)) return;
    throw new Error(description || 'Telegram message could not be deleted');
  }
}

async function recordTelegramDelivery(eventKey: string, messageId: number): Promise<void> {
  const url = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceKey) throw new Error('Database service is unavailable');
  const result = await fetch(`${url}/rest/v1/withdrawal_telegram_deliveries`, {
    method: 'POST',
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates,return=minimal',
    },
    body: JSON.stringify({ event_key: eventKey, status: 'sent', sent_at: new Date().toISOString(), telegram_message_id: messageId }),
  });
  if (!result.ok) throw new Error('Telegram delivery record could not be saved');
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

async function readTelegramMessageIds(supabase: ReturnType<typeof createClient>, eventKey: string): Promise<number[]> {
  const [{ data: delivery }, { data: notification }] = await Promise.all([
    supabase.from('withdrawal_telegram_deliveries').select('telegram_message_id').eq('event_key', eventKey).maybeSingle(),
    supabase.from('notifications').select('telegram_message_id').eq('event_key', eventKey).maybeSingle(),
  ]);
  const ids = [delivery?.telegram_message_id, notification?.telegram_message_id].filter((id): id is number => typeof id === 'number');
  return [...new Set(ids)];
}

function numberValue(value: unknown): number | null {
  return typeof value === 'number' ? value : null;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 200, headers: corsHeaders });

  let failureStage = 'request validation';
  try {
    const adminSecret = Deno.env.get('ADMIN_SECRET');
    if (!adminSecret || req.headers.get('x-admin-secret') !== adminSecret) return response({ error: 'Unauthorized' }, 401);

    const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    if (req.method !== 'POST') return response({ error: 'Method not allowed' }, 405);

    const body = await req.json() as { requestId?: unknown; action?: unknown; adminNote?: unknown; txHash?: unknown };
    if (typeof body.requestId !== 'string' || typeof body.action !== 'string') return response({ error: 'requestId and action required' }, 400);
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.requestId)) return response({ error: 'Invalid withdrawal request ID' }, 400);
    if (!['approve', 'reject', 'paid', 'undo_paid', 'correct_hash'].includes(body.action)) return response({ error: 'Invalid withdrawal action' }, 400);
    if (body.action === 'paid' && (typeof body.txHash !== 'string' || !body.txHash.trim())) return response({ error: 'Transaction hash required when marking as paid' }, 400);

    let request: { id: string; amount: number; wallet_address: string; profile_id: string } | null = null;
    let profile: { tg_id: number | null } | null = null;

    failureStage = 'updating the withdrawal record';
    const actionArgs = {
      p_request_id: body.requestId,
      p_admin_note: typeof body.adminNote === 'string' ? body.adminNote : null,
    };
    let data: Record<string, unknown> | null = null;
    let error: { message: string } | null = null;
    const previousEventKeys = body.action === 'approve'
      ? [`withdrawal:${body.requestId}:received`]
      : body.action === 'paid'
        ? [`withdrawal:${body.requestId}:approved`, `withdrawal:${body.requestId}:received`]
        : body.action === 'reject'
          ? [`withdrawal:${body.requestId}:received`]
          : body.action === 'undo_paid'
          ? [`withdrawal:${body.requestId}:paid`]
          : [];
    const previousTelegramMessageIds = [...new Set((await Promise.all(
      previousEventKeys.map((eventKey) => readTelegramMessageIds(supabase, eventKey)),
    )).flat())];
    if (body.action === 'undo_paid') {
      const result = await callAdminRpc('undo_paid_withdrawal', actionArgs);
      data = result.data as Record<string, unknown> | null;
      error = result.error;
    } else if (body.action === 'paid') {
      const result = await callAdminRpc('process_withdrawal_paid_admin', {
        p_request_id: body.requestId,
        p_admin_note: typeof body.adminNote === 'string' ? body.adminNote : null,
        p_tx_hash: typeof body.txHash === 'string' ? body.txHash.trim() : null,
      });
      data = result.data as Record<string, unknown> | null;
      error = result.error;
    } else {
      const result = await callAdminRpc('process_withdrawal_admin', {
        p_request_id: body.requestId,
        p_action: body.action,
        p_admin_note: typeof body.adminNote === 'string' ? body.adminNote : null,
        p_tx_hash: typeof body.txHash === 'string' ? body.txHash.trim() : null,
      });
      data = result.data as Record<string, unknown> | null;
      error = result.error;
    }
    if (error) {
      console.error('withdrawal database action failed:', error.message);
      return response({ error: 'Withdrawal could not be processed' }, 400);
    }
    if (data && typeof data.error === 'string') return response({ error: data.error }, 400);

    if (body.action === 'approve' || body.action === 'reject' || body.action === 'paid') {
      let telegramWarning: string | null = null;
      let telegramSent = false;
      if (body.action === 'reject' || body.action === 'paid') {
        const { error: notificationCleanupError } = await supabase
          .from('notifications')
          .delete()
          .in('event_key', [
            `withdrawal:${body.requestId}:received`,
            `withdrawal:${body.requestId}:approved`,
          ]);
        if (notificationCleanupError) {
          console.error('previous withdrawal in-app notification cleanup failed:', notificationCleanupError);
          telegramWarning = 'Withdrawal declined, but the previous in-app notification could not be removed.';
        }
      }
      try {
        const requestRows = await readAdminRows(`withdrawal_requests?select=id,amount,wallet_address,profile_id&id=eq.${encodeURIComponent(body.requestId)}`);
        const requestRow = requestRows[0];
        const profileId = typeof requestRow?.profile_id === 'string' ? requestRow.profile_id : null;
        const profileRows = profileId ? await readAdminRows(`profiles?select=tg_id&id=eq.${encodeURIComponent(profileId)}`) : [];
        const chatId = profileRows[0]?.tg_id;
        const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN');
        if (botToken && typeof chatId === 'number' && requestRow) {
          const previousMessageIds = [...new Set([
            ...previousTelegramMessageIds,
            numberValue(data?.telegram_message_id),
            numberValue(data?.approved_telegram_message_id),
          ].filter((id): id is number => id !== null))];
          for (const previousMessageId of previousMessageIds) {
            try {
              await deleteTelegramMessage(botToken, chatId, previousMessageId);
            } catch (deleteError) {
              console.error('previous withdrawal bot notification cleanup failed:', deleteError);
              telegramWarning = 'Withdrawal saved in-app; the previous bot notification could not be deleted.';
            }
          }
          const amount = Number(requestRow.amount).toFixed(6);
          const wallet = typeof requestRow.wallet_address === 'string' ? toUserFriendlyAddress(requestRow.wallet_address, false) : '';
          const message = body.action === 'approve'
            ? `<b>✅ Withdrawal Request Approved</b>\n\nYour withdrawal request for <b>${escapeHtml(amount)} TON</b> has been approved and is being prepared for payment.\n\n💰 Wallet: <code>${escapeHtml(wallet)}</code>\n\n📩 We will notify you once the payment has been sent.`
            : body.action === 'reject'
              ? `<b>⚠️ Withdrawal Request Declined</b>\n\nYour withdrawal request for <b>${escapeHtml(amount)} TON</b> was declined after review.\n\n💬 Please contact Mintrix Support if you have questions.`
              : `<b>💸 Withdrawal Payment Successful</b>\n\n🎉 Your withdrawal of <b>${escapeHtml(amount)} TON</b> has been processed successfully.\n\n💰 Wallet: <code>${escapeHtml(wallet)}</code>\n\n🔗 Transaction Hash: <code>${escapeHtml(typeof body.txHash === 'string' ? body.txHash.trim() : '')}</code>`;
          const sentMessageId = await sendTelegramMessage(botToken, chatId, message);
          try {
            const eventKey = `withdrawal:${body.requestId}:${body.action === 'approve' ? 'approved' : body.action}`;
            await recordTelegramDelivery(eventKey, sentMessageId);
            telegramSent = true;
          } catch (recordError) {
            console.error('withdrawal bot notification tracking failed:', recordError);
            telegramWarning = 'Withdrawal saved and bot message sent, but its cleanup record could not be saved.';
          }
        } else {
          telegramWarning = !botToken ? 'Withdrawal saved in-app; Telegram is not configured.' : 'Withdrawal saved in-app; the Telegram user link is unavailable.';
        }
      } catch (notificationError) {
        console.error('withdrawal bot notification failed:', notificationError);
        telegramWarning = 'Withdrawal saved in-app; the bot notification could not be sent.';
      }
      const result: Record<string, unknown> = { success: true, result: data, telegramSent };
      if (telegramWarning) result.warning = telegramWarning;
      return response(result);
    }

    const { data: requestData, error: requestError } = await supabase
      .from('withdrawal_requests')
      .select('id, amount, wallet_address, profile_id')
      .eq('id', body.requestId)
      .limit(1)
      .maybeSingle();
    if (requestError || !requestData) {
      console.error('withdrawal post-action lookup failed:', requestError?.message ?? 'request not found');
      return response({ success: true, result: data, telegramSent: false, warning: 'Withdrawal processed successfully, but notification details could not be loaded.' });
    }
    request = requestData;

    const { data: profileData, error: profileError } = await supabase
      .from('profiles')
      .select('tg_id')
      .eq('id', request.profile_id)
      .limit(1)
      .maybeSingle();
    if (profileError) console.error('withdrawal post-action profile lookup failed:', profileError.message);
    profile = profileData;
    const displayWalletAddress = toUserFriendlyAddress(request.wallet_address);

    let telegramSent = false;
    let telegramWarning: string | null = null;

    // Database operation succeeded — any error below is post-processing (Telegram delivery),
    // not a withdrawal failure. Wrap everything so we never return a 500 after the DB write.
    try {
      const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN');
      const chatId = profile?.tg_id;

      if (body.action === 'undo_paid') {
        const { error: notificationError } = await supabase
          .from('notifications')
          .delete()
          .eq('event_key', `withdrawal:${request.id}:paid`);
        if (notificationError) {
          console.error('paid withdrawal in-app notification cleanup failed:', notificationError);
          telegramWarning = 'Withdrawal reverted, but the successful payment notification could not be removed from the app.';
        }
      }

      if (body.action === 'correct_hash' && botToken && typeof chatId === 'number') {
      let tgMessageId: number | null = null;
      const { data: delivery } = await supabase
        .from('withdrawal_telegram_deliveries')
        .select('telegram_message_id')
        .eq('event_key', `withdrawal:${request.id}:paid`)
        .maybeSingle();
      if (typeof delivery?.telegram_message_id === 'number') tgMessageId = delivery.telegram_message_id;

      if (tgMessageId === null) {
        const { data: notif } = await supabase
          .from('notifications')
          .select('telegram_message_id')
          .eq('event_key', `withdrawal:${request.id}:paid`)
          .maybeSingle();
        if (typeof notif?.telegram_message_id === 'number') tgMessageId = notif.telegram_message_id;
      }

      if (tgMessageId === null) {
        const { data: legacyDelivery } = await supabase
          .from('withdrawal_telegram_deliveries')
          .select('telegram_message_id')
          .eq('event_key', `withdrawal:${request.id}:reject`)
          .maybeSingle();
        if (typeof legacyDelivery?.telegram_message_id === 'number') tgMessageId = legacyDelivery.telegram_message_id;
      }
      if (typeof tgMessageId === 'number') {
        const message = [
          '<b>💸 Withdrawal Payment Successful</b>',
          '',
          `🎉 Your withdrawal of <b>${escapeHtml(Number(request.amount).toFixed(6))} TON</b> has been processed successfully.`,
          '',
          `💰 Wallet: <code>${escapeHtml(displayWalletAddress)}</code>`,
          '',
          `🔗 Transaction Hash: <code>${escapeHtml(typeof body.txHash === 'string' ? body.txHash.trim() : '')}</code>`,
          '',
          '🙏 Thank you for being part of Mintrix.',
          '',
        ].join('\n');
        try {
          const telegramResponse = await fetch(`https://api.telegram.org/bot${botToken}/editMessageText`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ chat_id: chatId, message_id: tgMessageId, text: message, parse_mode: 'HTML', reply_markup: { inline_keyboard: [[{ text: 'Open Mintrix', web_app: { url: appUrl } }]] } }),
          });
          const telegramData = await telegramResponse.json().catch(() => null) as { ok?: boolean; description?: string } | null;
          if (!telegramResponse.ok || !telegramData?.ok) {
            telegramWarning = 'Transaction hash corrected in-app; the Telegram message could not be updated.';
          }
        } catch (telegramError) {
          console.error('correct_hash Telegram edit failed:', telegramError);
          telegramWarning = 'Transaction hash corrected in-app; the Telegram message could not be updated.';
        }
      }
    } else if (body.action === 'undo_paid' && botToken && typeof chatId === 'number') {
      const previousMessageIds = [...new Set([
        ...previousTelegramMessageIds,
        numberValue(data?.telegram_message_id),
      ].filter((id): id is number => id !== null))];
      for (const previousMessageId of previousMessageIds) {
        try {
          await deleteTelegramMessage(botToken, chatId, previousMessageId);
        } catch (telegramError) {
          console.error('paid withdrawal Telegram deletion failed:', telegramError);
          telegramWarning = 'Withdrawal reverted and removed in-app; the previous Telegram message could not be deleted.';
        }
      }

      const approvalMessage = [
        '<b>✅ Withdrawal Request Approved</b>',
        '',
        `Your withdrawal request for <b>${escapeHtml(Number(request.amount).toFixed(6))} TON</b> has been approved and is being prepared for payment.`,
        '',
        `💰 Wallet: <code>${escapeHtml(displayWalletAddress)}</code>`,
        '',
        '📩 We will notify you once the payment has been sent.',
      ].join('\n');
      try {
        const delivery = await deliverTelegram(supabase, botToken, `withdrawal:${request.id}:approved`, chatId, approvalMessage);
        telegramSent = delivery.sent && !delivery.duplicate;
      } catch (telegramError) {
        console.error('undo-paid approval Telegram delivery failed:', telegramError);
        telegramWarning = 'Withdrawal returned to approved; the approved Telegram message could not be sent.';
      }
    } else if (body.action === 'approve' && botToken && typeof chatId === 'number') {
      let tgMsgId: number | undefined = typeof data?.telegram_message_id === 'number' ? data.telegram_message_id : undefined;
      if (tgMsgId === undefined) {
        const { data: notif } = await supabase
          .from('notifications')
          .select('telegram_message_id')
          .eq('event_key', `withdrawal:${request.id}:rejected`)
          .maybeSingle();
        if (notif && typeof notif.telegram_message_id === 'number') tgMsgId = notif.telegram_message_id;
      }
      if (tgMsgId !== undefined) {
        try {
          const telegramResponse = await fetch(`https://api.telegram.org/bot${botToken}/deleteMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ chat_id: chatId, message_id: tgMsgId }),
          });
          const telegramData = await telegramResponse.json().catch(() => null) as { ok?: boolean; description?: string } | null;
          if (!telegramResponse.ok || !telegramData?.ok) {
            telegramWarning = 'The withdrawal was approved, but the Telegram rejection message could not be deleted.';
          }
        } catch (telegramError) {
          console.error('rejection Telegram deletion failed:', telegramError);
          telegramWarning = 'The withdrawal was approved, but the Telegram rejection message could not be deleted.';
        }
      }

      const approvalMessage = [
        '<b>✅ Withdrawal Request Approved</b>',
        '',
        `Your withdrawal request for <b>${escapeHtml(Number(request.amount).toFixed(6))} TON</b> has been approved and is being prepared for payment.`,
        '',
        `💰 Wallet: <code>${escapeHtml(displayWalletAddress)}</code>`,
        '',
        '📩 We will notify you once the payment has been sent.',
      ].join('\n');
      try {
        const delivery = await deliverTelegram(supabase, botToken, `withdrawal:${request.id}:approved`, chatId, approvalMessage);
        telegramSent = delivery.sent && !delivery.duplicate;
      } catch (telegramError) {
        console.error('withdrawal approval Telegram delivery failed:', telegramError);
        telegramWarning = 'Withdrawal approved and saved in-app; the approval message could not be sent to Telegram.';
      }
    } else if (body.action === 'approve' && data?.telegram_message_id) {
      telegramWarning = !botToken ? 'Withdrawal approved and rejection removed in-app; Telegram is not configured.' : 'Withdrawal approved and rejection removed in-app; the Telegram user link is unavailable.';
    } else if (body.action === 'approve') {
      telegramWarning = !botToken ? 'Withdrawal approved and saved in-app; Telegram is not configured.' : 'Withdrawal approved and saved in-app; the Telegram user link is unavailable.';
    } else if ((body.action === 'reject' || body.action === 'paid') && botToken && typeof chatId === 'number') {
      if (body.action === 'reject' && typeof data?.approved_telegram_message_id === 'number') {
        try {
          const telegramResponse = await fetch(`https://api.telegram.org/bot${botToken}/deleteMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ chat_id: chatId, message_id: data.approved_telegram_message_id }),
          });
          const telegramData = await telegramResponse.json().catch(() => null) as { ok?: boolean; description?: string } | null;
          if (!telegramResponse.ok || !telegramData?.ok) {
            telegramWarning = 'Withdrawal declined, but the previous Telegram approval message could not be deleted.';
          }
        } catch (telegramError) {
          console.error('approval Telegram deletion failed:', telegramError);
          telegramWarning = 'Withdrawal declined, but the previous Telegram approval message could not be deleted.';
        }
      }

      const eventKey = `withdrawal:${request.id}:${body.action}`;
      const message = body.action === 'reject'
        ? [
            '<b>⚠️ Withdrawal Request Declined</b>',
            '',
            `Your withdrawal request for <b>${escapeHtml(Number(request.amount).toFixed(6))} TON</b> was declined after review.`,
            '',
            typeof body.adminNote === 'string' && body.adminNote.trim() ? `💬 Note: ${escapeHtml(body.adminNote.trim())}` : '💬 Please contact Mintrix Support if you have questions.',
          ].join('\n')
        : [
            '<b>💸 Withdrawal Payment Successful</b>',
            '',
            `🎉 Your withdrawal of <b>${escapeHtml(Number(request.amount).toFixed(6))} TON</b> has been processed successfully.`,
            '',
            `💰 Wallet: <code>${escapeHtml(displayWalletAddress)}</code>`,
            `🔗 Transaction Hash: <code>${escapeHtml(typeof body.txHash === 'string' ? body.txHash.trim() : '')}</code>`,
            '',
            '🙏 Thank you for being part of Mintrix.',
            '',
          ].join('\n');

      try {
        const delivery = await deliverTelegram(supabase, botToken, eventKey, chatId, message);
        telegramSent = delivery.sent && !delivery.duplicate;
      } catch (telegramError) {
        console.error('withdrawal Telegram delivery failed:', telegramError);
        telegramWarning = 'Withdrawal processed and saved in-app; Telegram delivery failed.';
      }
    } else if (body.action === 'undo_paid' && data?.telegram_message_id) {
      telegramWarning = !botToken ? 'Withdrawal reverted and removed in-app; Telegram is not configured.' : 'Withdrawal reverted and removed in-app; the Telegram user link is unavailable.';
    } else if (body.action === 'reject' || body.action === 'paid') {
      telegramWarning = !botToken ? 'Withdrawal processed and saved in-app; Telegram is not configured.' : 'Withdrawal processed and saved in-app; Telegram user link is unavailable.';
    }
    } catch (postProcessError) {
      console.error('withdrawal post-processing (Telegram) failed:', postProcessError);
      telegramWarning = 'Withdrawal was processed successfully in-app; a notification delivery step failed and will be retried.';
    }

    const responseBody: Record<string, unknown> = { success: true, result: data, telegramSent };
    if (telegramWarning) responseBody.warning = telegramWarning;
    return response(responseBody);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown server error';
    console.error(`process-withdrawal error during ${failureStage}:`, message);
    return response({ error: `Withdrawal processing failed while ${failureStage}: ${message}`, version: functionVersion }, 500);
  }
});
