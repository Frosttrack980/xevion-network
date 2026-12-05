import { type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import {
  buildBonusSpinTelegramPayload,
  corsPreflightResponse,
  createJsonResponder,
  getMiniAppButtonUrl,
  getServiceSupabaseClient,
  isAdminAuthorized,
  isAlreadyProcessingDepositError,
  isUuid,
  recordBonusSpinTelegramDelivery,
  resolveEffectiveBonusSpinTimeZone,
  sendBonusSpinTelegramMessageWithRetry,
} from '../_shared/config.ts';
import { dispatchVerifiedDepositTelegramNotifications } from '../_shared/depositNotifications.ts';

const GRANT_BATCH_SIZE = 250;
const TELEGRAM_PACE_SIZE = 25;
const TELEGRAM_PACE_MS = 1000;

function sanitizeConfirmDepositError(rawMessage: string): string {
  if (rawMessage.includes('ALREADY_CREDITED')) return 'Deposit is already credited.';
  if (isAlreadyProcessingDepositError(rawMessage)) return 'This transaction is already being processed.';
  if (rawMessage.includes('DEPOSIT_BELOW_MINIMUM')) return 'Deposit amount is below the required minimum.';
  if (rawMessage.includes('PLAN_AMOUNT_TOO_LOW')) return 'Deposit amount does not cover the selected mining plan.';
  if (rawMessage.includes('PLAN_DOWNGRADE_BLOCKED')) return 'You can only upgrade to a higher mining plan.';
  return 'Could not confirm deposit';
}

type GrantRow = { id: string; profile_id: string; amount: number; claim_deadline: string | null };
type GrantRecipientProfile = {
  id: string;
  tg_id: number | null;
  notifications_enabled: boolean | null;
  timezone?: string | null;
};

async function sendBonusGrantTelegrams(
  supabase: SupabaseClient,
  grants: GrantRow[],
) {
  const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN');
  if (!botToken) return;

  const grantProfileIds = [...new Set(grants.map((grant) => grant.profile_id))];
  const profilesData: GrantRecipientProfile[] = [];
  const PROFILE_LOOKUP_CHUNK_SIZE = 50;
  for (let i = 0; i < grantProfileIds.length; i += PROFILE_LOOKUP_CHUNK_SIZE) {
    const chunkIds = grantProfileIds.slice(i, i + PROFILE_LOOKUP_CHUNK_SIZE);
    const profilesWithTz = await supabase
      .from('profiles')
      .select('id, tg_id, notifications_enabled, timezone')
      .in('id', chunkIds);
    if (profilesWithTz.error?.code === '42703') {
      const fallbackProfiles = await supabase
        .from('profiles')
        .select('id, tg_id, notifications_enabled')
        .in('id', chunkIds);
      if (Array.isArray(fallbackProfiles.data)) {
        profilesData.push(...(fallbackProfiles.data as GrantRecipientProfile[]));
      }
    } else if (Array.isArray(profilesWithTz.data)) {
      profilesData.push(...(profilesWithTz.data as GrantRecipientProfile[]));
    }
  }

  const profileById = new Map(profilesData.map((profile) => [profile.id, profile]));
  const grantIds = grants.map((grant) => grant.id);
  const alreadyDeliveredGrantIds = new Set<string>();
  for (let i = 0; i < grantIds.length; i += PROFILE_LOOKUP_CHUNK_SIZE) {
    const chunkGrantIds = grantIds.slice(i, i + PROFILE_LOOKUP_CHUNK_SIZE);
    const { data: existingDeliveries, error: deliveryLookupError } = await supabase
      .from('bonus_spin_telegram_deliveries')
      .select('grant_id')
      .in('grant_id', chunkGrantIds);
    if (!deliveryLookupError && Array.isArray(existingDeliveries)) {
      for (const row of existingDeliveries) {
        if (typeof row?.grant_id === 'string') {
          alreadyDeliveredGrantIds.add(row.grant_id);
        }
      }
    }
  }

  const recipients = grants.filter((grant) => {
    if (alreadyDeliveredGrantIds.has(grant.id)) return false;
    const profile = profileById.get(grant.profile_id);
    return Boolean(profile?.tg_id) && profile?.notifications_enabled !== false;
  });

  const sendOne = async (grant: GrantRow) => {
    const profile = profileById.get(grant.profile_id);
    const tgId = profile?.tg_id;
    if (!tgId) return;
    const claimUrl = getMiniAppButtonUrl(`#bonus-grant=${grant.id}`);
    const effectiveTimeZone = resolveEffectiveBonusSpinTimeZone(profile?.timezone ?? null);
    const payload = buildBonusSpinTelegramPayload({
      amount: grant.amount,
      claimDeadline: grant.claim_deadline,
      recipientTimeZone: effectiveTimeZone,
      claimUrl,
    });
    try {
      const sendResult = await sendBonusSpinTelegramMessageWithRetry({
        botToken,
        chatId: tgId,
        text: payload.text,
        replyMarkup: payload.reply_markup,
      });
      if (sendResult.ok) {
        await recordBonusSpinTelegramDelivery(supabase, {
          grantId: grant.id,
          profileId: grant.profile_id,
          tgId,
          telegramChatId: sendResult.chatId,
          telegramMessageId: sendResult.messageId,
          renderedTimeZone: effectiveTimeZone,
          claimDeadline: grant.claim_deadline,
          replyMarkup: payload.reply_markup,
        });
      }
    } catch (sendError) {
      console.error('bonus spin telegram delivery failed', sendError);
    }
  };

  for (let i = 0; i < recipients.length; i += TELEGRAM_PACE_SIZE) {
    await Promise.all(recipients.slice(i, i + TELEGRAM_PACE_SIZE).map(sendOne));
    if (i + TELEGRAM_PACE_SIZE < recipients.length) {
      await new Promise((resolve) => setTimeout(resolve, TELEGRAM_PACE_MS));
    }
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return corsPreflightResponse(req, 'POST, OPTIONS', 'X-Admin-Secret');
  }
  const response = createJsonResponder(req, 'POST, OPTIONS', 'X-Admin-Secret');

  try {
    if (!isAdminAuthorized(req)) {
      return response({ error: 'Unauthorized' }, 401);
    }

    if (req.method !== 'POST') {
      return response({ error: 'Method not allowed' }, 405);
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!supabaseUrl || !serviceKey) {
      return response({ error: 'Server misconfiguration' }, 500);
    }

    const body = await req.json().catch(() => null) as {
      profileId?: unknown;
      isBanned?: unknown;
      action?: unknown;
      enabled?: unknown;
      eligible5?: unknown;
      eligible10?: unknown;
      eligible25?: unknown;
      eligible50?: unknown;
      amount?: unknown;
      reason?: unknown;
      profileIds?: unknown;
      allMembers?: unknown;
      afterId?: unknown;
      batchKey?: unknown;
      claimDeadlineSeconds?: unknown;
      usageExpirySeconds?: unknown;
      depositId?: unknown;
      deposit_id?: unknown;
      onChainTxHash?: unknown;
    } | null;

    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return response({ error: 'Invalid request body' }, 400);
    }

    const requestedAction = body.action;
    const requestedDepositId = body.depositId ?? body.deposit_id;

    const supabase = getServiceSupabaseClient(supabaseUrl, serviceKey);

    // Special spin access management
    if (body.action === 'set-special-spin-access') {
      if (!isUuid(body.profileId) ||
          typeof body.enabled !== 'boolean' ||
          typeof body.eligible5 !== 'boolean' ||
          typeof body.eligible10 !== 'boolean' ||
          typeof body.eligible25 !== 'boolean' ||
          typeof body.eligible50 !== 'boolean') {
        return response({ error: 'Invalid request' }, 400);
      }
      const { data, error } = await supabase.rpc('admin_set_special_spin_access', {
        p_profile_id: body.profileId,
        p_enabled: body.enabled,
        p_eligible_5: body.eligible5,
        p_eligible_10: body.eligible10,
        p_eligible_25: body.eligible25,
        p_eligible_50: body.eligible50,
        p_admin_label: 'admin',
      });
      if (error || (data && data.error)) {
        console.error('special spin access failed:', error ?? data);
        return response({ error: data?.error ?? 'Could not update special spin access' }, 400);
      }
      const { data: access, error: accessError } = await supabase
        .from('special_spin_access')
        .select('profile_id, enabled, eligible_5, eligible_10, eligible_25, eligible_50, granted_at, updated_at, granted_by')
        .eq('profile_id', body.profileId)
        .maybeSingle();
      if (accessError || !access) return response({ error: 'Could not load updated special spin access' }, 500);
      return response({ success: true, data: { ...access, exists: true } });
    }

    // Manual deposit confirmation: admin credits a pending deposit when on-chain
    // verification failed or was delayed. Reuses credit_verified_deposit so the
    // same eligibility, referral-bonus, and notification logic applies.
    if (requestedAction === 'confirm-deposit') {
      if (!isUuid(requestedDepositId)) {
        return response({ error: 'Valid Deposit ID required' }, 400);
      }
      const { data: deposit, error: depositError } = await supabase
        .from('deposit_verifications')
        .select('id, profile_id, tx_hash, token, amount, receiving_address, sender_address, plan_id, status, credited')
        .eq('id', requestedDepositId)
        .maybeSingle();
      if (depositError || !deposit) {
        return response({ error: 'Deposit not found' }, 404);
      }
      if (deposit.credited) {
        return response({ error: 'Deposit is already credited' }, 400);
      }
      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('tg_id')
        .eq('id', deposit.profile_id)
        .maybeSingle();
      if (profileError || !profile) {
        return response({ error: 'Profile not found' }, 404);
      }
      const onChainHash = typeof body.onChainTxHash === 'string' ? body.onChainTxHash.trim() : '';
      if (!onChainHash) {
        return response({ error: 'On-chain transaction hash is required to confirm a deposit.' }, 400);
      }
      const { data: creditResult, error: creditError } = await supabase.rpc('credit_verified_deposit', {
        p_profile_id: deposit.profile_id,
        p_tx_hash: deposit.tx_hash,
        p_token: deposit.token,
        p_amount: Number(deposit.amount),
        p_receiving_address: deposit.receiving_address,
        p_tg_id: profile.tg_id,
        p_plan_id: deposit.plan_id,
        p_on_chain_tx_hash: onChainHash,
      });
      if (creditError || (creditResult && creditResult.error)) {
        if (creditError) console.error('confirm-deposit rpc error:', creditError);
        const msg = String(creditError?.message || creditResult?.error || 'Credit failed');
        return response({ error: sanitizeConfirmDepositError(msg) }, 400);
      }
      await dispatchVerifiedDepositTelegramNotifications(supabase, creditResult, Number(deposit.amount));
      return response({ success: true, data: creditResult });
    }

    // Mark a pending deposit as failed without crediting the user.
    // Used when no payment was received but the deposit was submitted.
    if (requestedAction === 'fail-deposit') {
      if (!isUuid(requestedDepositId)) {
        return response({ error: 'Valid Deposit ID required' }, 400);
      }
      const { data: deposit, error: depositError } = await supabase
        .from('deposit_verifications')
        .select('id, credited, status')
        .eq('id', requestedDepositId)
        .maybeSingle();
      if (depositError || !deposit) {
        return response({ error: 'Deposit not found' }, 404);
      }
      if (deposit.credited) {
        return response({ error: 'Deposit is already credited and cannot be failed' }, 400);
      }
      if (deposit.status === 'failed') {
        return response({ error: 'Deposit is already marked as failed' }, 400);
      }
      const { error: updateError } = await supabase
        .from('deposit_verifications')
        .update({ status: 'failed', failure_reason: 'Marked failed by admin — no payment received' })
        .eq('id', requestedDepositId);
      if (updateError) {
        console.error('fail deposit update failed:', updateError);
        return response({ error: 'Could not update deposit status' }, 500);
      }
      return response({ success: true });
    }

    // Bonus spin grant, sent in batches of up to GRANT_BATCH_SIZE members. The batch key
    // makes each batch idempotent: repeating a batch never grants the same member twice.
    if (body.action === 'grant-bonus-spins') {
      const amount = Number(body.amount);
      if (!Number.isInteger(amount) || amount <= 0 || amount > 1000) {
        return response({ error: 'Amount must be a whole number between 1 and 1000' }, 400);
      }
      const batchKey = typeof body.batchKey === 'string' ? body.batchKey.trim() : '';
      if (!batchKey || batchKey.length > 200) {
        return response({ error: 'Batch key is required' }, 400);
      }
      const reason = typeof body.reason === 'string' ? body.reason.trim() || null : null;
      const claimDeadline = body.claimDeadlineSeconds == null ? null : Number(body.claimDeadlineSeconds);
      const usageExpiry = body.usageExpirySeconds == null ? null : Number(body.usageExpirySeconds);
      if (claimDeadline !== null && (!Number.isInteger(claimDeadline) || claimDeadline <= 0)) {
        return response({ error: 'Claim deadline must be a positive whole number of seconds' }, 400);
      }
      if (usageExpiry !== null && (!Number.isInteger(usageExpiry) || usageExpiry <= 0)) {
        return response({ error: 'Usage expiry must be a positive whole number of seconds' }, 400);
      }

      let profileIds: string[] = [];
      let nextCursor: string | null = null;
      let hasMore = false;
      if (body.allMembers === true) {
        let query = supabase
          .from('profiles')
          .select('id')
          .order('id', { ascending: true })
          .limit(GRANT_BATCH_SIZE);
        if (body.afterId !== undefined && body.afterId !== null && body.afterId !== '') {
          if (!isUuid(body.afterId)) {
            return response({ error: 'Invalid cursor identifier' }, 400);
          }
          query = query.gt('id', body.afterId);
        }
        const { data: profiles, error: profilesError } = await query;
        if (profilesError) {
          console.error('loading member page for bonus grant failed:', profilesError);
          return response({ error: 'Could not load members for bonus grant' }, 500);
        }
        const rows = profiles ?? [];
        profileIds = rows.map((profile) => profile.id);
        hasMore = rows.length === GRANT_BATCH_SIZE;
        nextCursor = hasMore ? rows[rows.length - 1].id : null;
        if (profileIds.length === 0) {
          return response({
            success: true,
            data: { success: true, granted_count: 0, skipped_count: 0, duplicate_count: 0, grants: [] },
            hasMore: false,
            nextCursor: null,
          });
        }
      } else if (Array.isArray(body.profileIds)) {
        profileIds = [...new Set(body.profileIds.filter((id): id is string => isUuid(id)))];
        if (profileIds.length === 0) {
          return response({ error: 'No members found to grant to' }, 400);
        }
        if (profileIds.length > GRANT_BATCH_SIZE) {
          return response({ error: `A batch can include at most ${GRANT_BATCH_SIZE} members` }, 400);
        }
      } else {
        return response({ error: 'No members found to grant to' }, 400);
      }

      const { data, error } = await supabase.rpc('admin_grant_bonus_spins', {
        p_profile_ids: profileIds,
        p_amount: amount,
        p_claim_deadline_seconds: claimDeadline,
        p_usage_expiry_seconds: usageExpiry,
        p_reason: reason,
        p_actor: 'admin',
        p_batch_key: batchKey,
      });
      if (error || (data && data.error)) {
        console.error('grant bonus spins failed:', error ?? data);
        return response({ error: data?.error ?? 'Could not grant bonus spins' }, 400);
      }

      const grants = Array.isArray(data?.grants) ? data.grants as GrantRow[] : [];
      if (grants.length > 0) {
        await sendBonusGrantTelegrams(supabase, grants);
      }
      return response({ success: true, data, hasMore, nextCursor });
    }

    // Revoke unused bonus spins from a single member
    if (body.action === 'revoke-bonus-spins') {
      if (!isUuid(body.profileId)) {
        return response({ error: 'Invalid request' }, 400);
      }
      const amount = Number(body.amount);
      if (!Number.isInteger(amount) || amount <= 0) {
        return response({ error: 'Amount must be a positive whole number' }, 400);
      }
      const { data, error } = await supabase.rpc('admin_revoke_bonus_spins', {
        p_profile_id: body.profileId,
        p_amount: amount,
        p_actor: 'admin',
      });
      if (error || (data && data.error)) {
        console.error('revoke bonus spins failed:', error ?? data);
        return response({ error: 'Could not revoke bonus spins' }, 400);
      }
      return response({ success: true, data });
    }

    if (body.action === 'set-free-withdrawal-override') {
      if (!isUuid(body.profileId) || (body.enabled !== null && typeof body.enabled !== 'boolean')) return response({ error: 'Invalid free withdrawal override' }, 400);
      const { data: profile, error } = await supabase
        .from('profiles')
        .update({ free_withdrawal_override: body.enabled })
        .eq('id', body.profileId)
        .select('id, free_withdrawal_override')
        .maybeSingle();
      if (error) { console.error('free withdrawal override failed:', error); return response({ error: 'Could not update free withdrawal setting' }, 500); }
      if (!profile) return response({ error: 'User not found' }, 404);
      return response({ success: true, profile });
    }

    // Default: ban/unban
    if (!isUuid(body.profileId) || typeof body.isBanned !== 'boolean') {
      return response({ error: 'Invalid request' }, 400);
    }

    const { data, error } = await supabase.rpc('set_user_ban_status', {
      p_profile_id: body.profileId,
      p_is_banned: body.isBanned,
    });

    if (error || (data && data.error)) {
      console.error('admin user action failed:', error ?? data);
      return response({ error: 'Could not update user status' }, 400);
    }

    return response({ success: true, isBanned: body.isBanned });
  } catch (error) {
    console.error('admin-user-action error:', error);
    return response({ error: 'Could not update user status' }, 500);
  }
});
