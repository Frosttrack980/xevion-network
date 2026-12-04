import { type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import {
  corsPreflightResponse,
  createJsonResponder,
  escapeHtml,
  fetchWithTimeout,
  getAppUrl,
  getServiceSupabaseClient,
  isUuid,
  verifyTelegramInitDataHmac,
} from '../_shared/config.ts';
import {
  countEligibleTaskProgress,
  evaluateWithdrawalPlanUpgradeRequirement,
  evaluateWithdrawalTaskCompletionRequirement,
  evaluateWithdrawalTaskUpgradeRequirement,
  type EligibleTaskForWithdrawal,
  type TaskCompletionForWithdrawal,
  type WithdrawalPlanTier,
} from '../_shared/core.ts';

const RPC_ERROR_CODES: Record<string, string> = {
  'Amount must be positive': 'AMOUNT_INVALID',
  MINIMUM_WITHDRAWAL: 'MINIMUM_WITHDRAWAL',
  'Wallet address required': 'WALLET_REQUIRED',
  'Wallet address must match your connected wallet': 'WALLET_MISMATCH',
  'You can only make one withdrawal request per day': 'DAILY_LIMIT',
  'Amount exceeds withdrawable balance': 'EXCEEDS_WITHDRAWABLE',
  FREE_MEMBER_BLOCKED: 'FREE_MEMBER_BLOCKED',
  NEXT_PLAN_UPGRADE_REQUIRED: 'NEXT_PLAN_UPGRADE_REQUIRED',
  TASK_COMPLETION_REQUIRED: 'TASK_COMPLETION_REQUIRED',
  TASK_UPGRADE_REQUIRED: 'TASK_UPGRADE_REQUIRED',
};

type RequestBody = {
  profileId?: unknown;
  amount?: unknown;
  wallet?: unknown;
  tgId?: unknown;
  initData?: unknown;
};

async function sendTelegramMessage(botToken: string, chatId: number, text: string): Promise<number> {
  const appUrl = getAppUrl();
  const telegramResponse = await fetchWithTimeout(`https://api.telegram.org/bot${botToken}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      ...(appUrl ? { reply_markup: { inline_keyboard: [[{ text: 'Open AUREVIX', web_app: { url: appUrl } }]] } } : {}),
    }),
  }, 8000);
  const data = await telegramResponse.json().catch(() => null) as { ok?: boolean; result?: { message_id?: number }; description?: string } | null;
  if (!telegramResponse.ok || !data?.ok || typeof data.result?.message_id !== 'number') {
    throw new Error(data?.description || 'Telegram message could not be sent');
  }
  return data.result.message_id;
}

async function deliverTelegram(supabase: SupabaseClient, botToken: string, eventKey: string, chatId: number, text: string) {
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
  if (req.method === 'OPTIONS') return corsPreflightResponse(req, 'POST, OPTIONS');
  const response = createJsonResponder(req, 'POST, OPTIONS');

  try {
    if (req.method !== 'POST') return response({ error: 'WITHDRAWAL_FAILED' }, 405);
    const body = await req.json().catch(() => null) as RequestBody | null;
    if (
      !body ||
      !isUuid(body.profileId) ||
      typeof body.wallet !== 'string' ||
      !body.wallet.trim() ||
      typeof body.initData !== 'string' ||
      !Number.isSafeInteger(body.tgId) ||
      typeof body.amount !== 'number' ||
      !Number.isFinite(body.amount) ||
      body.amount <= 0
    ) {
      return response({ error: 'WITHDRAWAL_FAILED' }, 400);
    }

    const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN');
    if (!botToken) return response({ error: 'SERVICE_UNAVAILABLE' }, 503);
    const verifiedUser = await verifyTelegramInitDataHmac(body.initData, botToken);
    if (!verifiedUser || verifiedUser.id !== body.tgId) return response({ error: 'IDENTITY_UNVERIFIED' }, 401);

    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!supabaseUrl || !serviceKey) return response({ error: 'SERVICE_UNAVAILABLE' }, 503);
    const supabase = getServiceSupabaseClient(supabaseUrl, serviceKey);

    // Defense-in-depth Edge Function enforcement before invoking the atomic SQL RPC.
    let settingsRow: {
      free_withdrawal_enabled?: boolean | null;
      minimum_withdrawal_ton?: number | string | null;
      show_next_plan_upgrade_requirement?: boolean | null;
      task_completion_requirement_enabled?: boolean | null;
      minimum_completed_tasks?: number | string | null;
      task_upgrade_requirement_enabled?: boolean | null;
    } | null = null;
    let settingsError: { code?: string; message?: string } | null = null;

    const fullSettingsRes = await supabase
      .from('withdrawal_settings')
      .select('free_withdrawal_enabled, minimum_withdrawal_ton, show_next_plan_upgrade_requirement, task_completion_requirement_enabled, minimum_completed_tasks, task_upgrade_requirement_enabled')
      .eq('id', 1)
      .maybeSingle();

    settingsRow = fullSettingsRes.data;
    settingsError = fullSettingsRes.error;

    if (settingsError?.code === '42703') {
      const prevFullSettingsRes = await supabase
        .from('withdrawal_settings')
        .select('free_withdrawal_enabled, minimum_withdrawal_ton, show_next_plan_upgrade_requirement, task_completion_requirement_enabled, minimum_completed_tasks')
        .eq('id', 1)
        .maybeSingle();
      settingsRow = prevFullSettingsRes.data
        ? { ...prevFullSettingsRes.data, task_upgrade_requirement_enabled: false }
        : null;
      settingsError = prevFullSettingsRes.error;

      if (settingsError?.code === '42703') {
        const midSettingsRes = await supabase
          .from('withdrawal_settings')
          .select('free_withdrawal_enabled, minimum_withdrawal_ton, show_next_plan_upgrade_requirement')
          .eq('id', 1)
          .maybeSingle();
        settingsRow = midSettingsRes.data
          ? {
              ...midSettingsRes.data,
              task_completion_requirement_enabled: false,
              minimum_completed_tasks: 1,
              task_upgrade_requirement_enabled: false,
            }
          : null;
        settingsError = midSettingsRes.error;
      }
    }

    if (settingsError && settingsError.code !== '42703') {
      console.error('withdrawal settings lookup failed:', settingsError.message);
      return response({ error: 'SERVICE_UNAVAILABLE' }, 503);
    }

    const requireNextPlanUpgrade = Boolean(
      !settingsError && settingsRow?.show_next_plan_upgrade_requirement === true,
    );
    const requireTaskCompletion = Boolean(
      !settingsError && settingsRow?.task_completion_requirement_enabled === true,
    );
    const minCompletedTasks = Math.max(1, Math.floor(Number(settingsRow?.minimum_completed_tasks ?? 1) || 1));
    const requireTaskUpgrade = Boolean(
      !settingsError && settingsRow?.task_upgrade_requirement_enabled === true,
    );

    if (requireNextPlanUpgrade || requireTaskCompletion || requireTaskUpgrade) {
      const minWithdrawalTon = Number(settingsRow?.minimum_withdrawal_ton);
      if (Number.isFinite(minWithdrawalTon) && minWithdrawalTon > 0 && body.amount < minWithdrawalTon) {
        return response({
          error: 'MINIMUM_WITHDRAWAL',
          min: minWithdrawalTon,
        }, 400);
      }

      const [
        { data: profileRow, error: profileError },
        plansRes,
        taskCompletionsRes,
        activeTasksRes,
        paidWithdrawalsRes,
      ] = await Promise.all([
        supabase
          .from('profiles')
          .select('id, tg_id, plan_id, verified_deposit, total_deposited, free_withdrawal_override, is_banned')
          .eq('id', body.profileId)
          .eq('tg_id', body.tgId)
          .maybeSingle(),
        requireNextPlanUpgrade
          ? supabase
              .from('investment_plans')
              .select('id, name, price, sort_order, mining_rate, is_active')
          : Promise.resolve({ data: [], error: null }),
        requireTaskCompletion || requireTaskUpgrade
          ? supabase
              .from('task_completions')
              .select('task_id, channel_id')
              .eq('profile_id', body.profileId)
          : Promise.resolve({ data: [], error: null }),
        requireTaskUpgrade
          ? supabase
              .from('tasks')
              .select('id, is_active, verification_type, verification_channel_id')
              .eq('is_active', true)
          : Promise.resolve({ data: [], error: null }),
        requireTaskUpgrade
          ? supabase
              .from('withdrawal_requests')
              .select('id')
              .eq('profile_id', body.profileId)
              .eq('status', 'paid')
              .limit(1)
          : Promise.resolve({ data: [], error: null }),
      ]);

      if (
        profileError
        || plansRes.error
        || taskCompletionsRes.error
        || activeTasksRes.error
        || paidWithdrawalsRes.error
      ) {
        console.error(
          'withdrawal requirement check failed:',
          profileError?.message
            ?? plansRes.error?.message
            ?? taskCompletionsRes.error?.message
            ?? activeTasksRes.error?.message
            ?? paidWithdrawalsRes.error?.message,
        );
        return response({ error: 'SERVICE_UNAVAILABLE' }, 503);
      }

      if (!profileRow || profileRow.is_banned) {
        return response({ error: 'WITHDRAWAL_FAILED' }, 400);
      }

      const upgradeEval = requireNextPlanUpgrade
        ? evaluateWithdrawalPlanUpgradeRequirement(
            true,
            (plansRes.data ?? []) as WithdrawalPlanTier[],
            profileRow.plan_id as string | null | undefined,
          )
        : { allowed: true, currentPlan: null, nextPlan: null };

      const completionRows = (taskCompletionsRes.data ?? []) as TaskCompletionForWithdrawal[];
      const completedTasksCount = requireTaskCompletion
        ? new Set(
            completionRows
              .map((row) => row.task_id)
              .filter(Boolean),
          ).size
        : 0;
      const taskEval = evaluateWithdrawalTaskCompletionRequirement(
        requireTaskCompletion,
        minCompletedTasks,
        completedTasksCount,
      );

      const eligibleProgress = requireTaskUpgrade
        ? countEligibleTaskProgress({
            tasks: (activeTasksRes.data ?? []) as EligibleTaskForWithdrawal[],
            completions: completionRows,
            hasPaidWithdrawal: (paidWithdrawalsRes.data ?? []).length > 0,
          })
        : { totalEligibleTasks: 0, completedEligibleTasks: 0 };

      const taskUpgradeEval = evaluateWithdrawalTaskUpgradeRequirement({
        enabled: requireTaskUpgrade,
        completedEligibleTasks: eligibleProgress.completedEligibleTasks,
        totalEligibleTasks: eligibleProgress.totalEligibleTasks,
      });

      const effectiveFreeWithdrawal =
        profileRow.free_withdrawal_override ?? Boolean(settingsRow?.free_withdrawal_enabled);
      if (!effectiveFreeWithdrawal && (!profileRow.verified_deposit || Number(profileRow.total_deposited ?? 0) <= 0)) {
        return response({
          error: 'FREE_MEMBER_BLOCKED',
          depositRequired: true,
          nextPlanUpgradeRequired: Boolean(!upgradeEval.allowed && upgradeEval.nextPlan),
          currentPlanName: upgradeEval.currentPlan?.name ?? null,
          nextPlanName: upgradeEval.nextPlan?.name ?? null,
          nextPlanPrice: upgradeEval.nextPlan ? Number(upgradeEval.nextPlan.price) : null,
          taskCompletionRequired: !taskEval.allowed,
          taskUpgradeRequired: !taskUpgradeEval.allowed,
          completedTasks: !taskEval.allowed ? taskEval.completedTasks : taskUpgradeEval.completedTasks,
          requiredTasks: !taskEval.allowed ? taskEval.requiredTasks : taskUpgradeEval.requiredTasks,
          totalEligibleTasks: taskUpgradeEval.totalEligibleTasks,
        }, 400);
      }

      if (requireNextPlanUpgrade && !upgradeEval.allowed && upgradeEval.nextPlan) {
        return response({
          error: 'NEXT_PLAN_UPGRADE_REQUIRED',
          currentPlanName: upgradeEval.currentPlan?.name ?? null,
          nextPlanName: upgradeEval.nextPlan.name,
          nextPlanPrice: Number(upgradeEval.nextPlan.price),
          taskCompletionRequired: !taskEval.allowed,
          taskUpgradeRequired: !taskUpgradeEval.allowed,
          completedTasks: !taskEval.allowed ? taskEval.completedTasks : taskUpgradeEval.completedTasks,
          requiredTasks: !taskEval.allowed ? taskEval.requiredTasks : taskUpgradeEval.requiredTasks,
          totalEligibleTasks: taskUpgradeEval.totalEligibleTasks,
        }, 400);
      }

      if (requireTaskCompletion && !taskEval.allowed) {
        return response({
          error: 'TASK_COMPLETION_REQUIRED',
          completedTasks: taskEval.completedTasks,
          requiredTasks: taskEval.requiredTasks,
          taskUpgradeRequired: !taskUpgradeEval.allowed,
        }, 400);
      }

      if (requireTaskUpgrade && !taskUpgradeEval.allowed) {
        return response({
          error: 'TASK_UPGRADE_REQUIRED',
          completedTasks: taskUpgradeEval.completedTasks,
          requiredTasks: taskUpgradeEval.requiredTasks,
          totalEligibleTasks: taskUpgradeEval.totalEligibleTasks,
        }, 400);
      }
    }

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
      if (code) {
        return response({
          error: code,
          withdrawable: data.withdrawable,
          min: data.min,
          currentPlanName: data.current_plan_name,
          nextPlanName: data.next_plan_name,
          nextPlanPrice: data.next_plan_price,
          completedTasks: data.completed_tasks,
          requiredTasks: data.required_tasks,
          totalEligibleTasks: data.total_eligible_tasks,
        }, 400);
      }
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
