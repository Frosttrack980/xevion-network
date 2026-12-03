import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { getMiniAppButtonUrl } from './config.ts';
import { escapeHtml } from './core.ts';

const TELEGRAM_REQUEST_TIMEOUT_MS = 8000;

export type VerifiedDepositCreditResult = {
  amount?: number | string | null;
  plan?: string | null;
  deposit_event_key?: string;
  deposit_title?: string;
  notification_tg_id?: number;
  referral_event_key?: string;
  referral_message?: string;
  notification_referrer_tg_id?: number;
};

async function sendBotNotification(
  botToken: string,
  chatId: number,
  title: string,
  message: string,
  buttonLabel?: string,
  destination?: 'dashboard' | 'mining' | 'referrals',
): Promise<{ messageId: number } | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TELEGRAM_REQUEST_TIMEOUT_MS);
  try {
    const buttonUrl = buttonLabel ? getMiniAppButtonUrl(`/${destination ?? 'dashboard'}`) : null;
    const resp = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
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
  } finally {
    clearTimeout(timeout);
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
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TELEGRAM_REQUEST_TIMEOUT_MS);
  try {
    const buttonUrl = buttonLabel ? getMiniAppButtonUrl(`/${destination ?? 'dashboard'}`) : null;
    const resp = await fetch(`https://api.telegram.org/bot${botToken}/editMessageText`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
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
  } finally {
    clearTimeout(timeout);
  }
}

export async function dispatchVerifiedDepositTelegramNotifications(
  supabase: SupabaseClient,
  creditResult: VerifiedDepositCreditResult | null | undefined,
  fallbackAmount: number,
): Promise<void> {
  const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN');
  if (!botToken || !creditResult) return;

  const depositEventKey = typeof creditResult.deposit_event_key === 'string' ? creditResult.deposit_event_key : undefined;
  const depositorTgId = typeof creditResult.notification_tg_id === 'number' ? creditResult.notification_tg_id : undefined;
  const depositTitle = typeof creditResult.deposit_title === 'string' ? creditResult.deposit_title : undefined;
  const planName = typeof creditResult.plan === 'string' ? creditResult.plan : null;
  const isPlan = depositTitle === 'Mining Plan Activated';
  const depositMessage = isPlan && planName
    ? `⛏️ Your payment has been verified on the TON blockchain, and your ${planName} mining plan is now active.\n\n🚀 Start mining, earn AVX, and grow your rewards with AUREVIX!`
    : `💎 Your deposit of ${Number(creditResult.amount ?? fallbackAmount).toFixed(4)} TON has been verified on the TON blockchain and successfully credited to your balance.\n\n💰 Your funds are now available in your AUREVIX account.`;
  const telegramTitle = isPlan ? '🎉 Mining Plan Activated!' : '🎉 Deposit Confirmed!';

  if (depositEventKey && depositorTgId && depositTitle) {
    const { data: depNotif } = await supabase
      .from('notifications')
      .select('id, telegram_message_id')
      .eq('event_key', depositEventKey)
      .maybeSingle();

    if (depNotif && !depNotif.telegram_message_id) {
      const tgResp = await sendBotNotification(
        botToken,
        depositorTgId,
        telegramTitle,
        depositMessage,
        isPlan ? 'Mine' : 'AUREVIX',
        isPlan ? 'mining' : 'dashboard',
      );
      if (tgResp?.messageId) {
        await supabase
          .from('notifications')
          .update({ telegram_message_id: tgResp.messageId })
          .eq('id', depNotif.id);
      }
    } else if (depNotif && typeof depNotif.telegram_message_id === 'number' && isPlan) {
      await editBotNotification(
        botToken,
        depositorTgId,
        depNotif.telegram_message_id,
        telegramTitle,
        depositMessage,
        'Mine',
        'mining',
      );
    }
  }

  const referralEventKey = typeof creditResult.referral_event_key === 'string' ? creditResult.referral_event_key : undefined;
  const referrerTgId = typeof creditResult.notification_referrer_tg_id === 'number' ? creditResult.notification_referrer_tg_id : undefined;
  const referralMessage = typeof creditResult.referral_message === 'string' ? creditResult.referral_message : undefined;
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

export async function syncAlreadyConfirmedDepositNotification(
  supabase: SupabaseClient,
  tgId: number,
  txHash: string,
): Promise<void> {
  const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN');
  if (!botToken) return;

  const { data: existingNotification } = await supabase
    .from('notifications')
    .select('title, message, telegram_message_id')
    .eq('event_key', `deposit:${txHash}:confirmed`)
    .maybeSingle();

  if (!existingNotification || typeof existingNotification.telegram_message_id !== 'number') {
    return;
  }

  const planName = existingNotification.message.match(/the ["']([^"']+)["'] mining plan is now active/i)?.[1]
    ?? existingNotification.message.match(/Your ["']([^"']+)["'] mining plan is active/i)?.[1]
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
    botToken,
    tgId,
    existingNotification.telegram_message_id,
    telegramTitle,
    telegramMessage,
    isPlan ? 'Mine' : 'AUREVIX',
    isPlan ? 'mining' : 'dashboard',
  );
}
