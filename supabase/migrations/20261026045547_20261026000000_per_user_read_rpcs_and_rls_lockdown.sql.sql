/*
# Per-user read RPCs and RLS lockdown for all private tables

Coordinated app-wide follow-up to the transactions proof of concept
(migration 20261025230000). Closes the cross-user read hole on every per-user
table by replacing direct anon SELECT with SECURITY DEFINER functions that
verify the caller owns the profile, then revoking direct anon/authenticated
SELECT.

## What this migration does NOT do
- Does NOT drop/delete/rename/alter any table or column.
- Does NOT modify any record, balance, transaction, or business rule.
- Does NOT change write paths (edge functions / service role unchanged).
- Does NOT touch public catalogs (investment_plans, tasks, spin_prizes,
  spin_plan_prizes, swap_settings) or already-locked tables.

## Pre-change state (for rollback)
Tables losing anon SELECT policy (USING (true) dropped):
  deposit_referral_bonuses, deposit_verifications, referrals, support_messages,
  swap_transactions (also loses insert_swap_via_function INSERT), task_completions,
  user_plans, wallet_connections, withdrawal_requests.
profiles: loses anon_select_profiles SELECT; KEEPS anon_insert_profiles INSERT.
support_messages: KEEPS anon_insert_support_messages INSERT.

## New SECURITY DEFINER functions (all verify profile ownership via tg_id)
  get_my_profile, get_my_deposit_verifications, get_my_deposit_referral_bonuses,
  get_my_referrals, get_my_support_messages, get_my_swap_transactions,
  get_my_task_completions, get_my_user_plans, get_my_wallet_connection,
  get_my_withdrawal_requests, submit_support_message

## Rollback
Per table: GRANT SELECT TO anon, authenticated; re-create the USING (true)
SELECT policy; for swap_transactions re-create insert policy; optionally drop
functions. No data restoration needed.
*/

-- ===========================================================================
-- 1. Read functions (OUT params prefixed out_ to avoid name clashes)
-- ===========================================================================

CREATE OR REPLACE FUNCTION public.get_my_profile(p_profile_id uuid, p_tg_id bigint)
RETURNS TABLE (
  out_id uuid, out_tg_id bigint, out_username text, out_first_name text,
  out_last_name text, out_photo_url text, out_balance numeric,
  out_mining_power numeric, out_energy integer, out_max_energy integer,
  out_last_mine_at timestamptz, out_total_mined numeric, out_referral_code text,
  out_referred_by uuid, out_daily_streak integer, out_last_daily_claim date,
  out_last_spin_at date, out_spin_count integer, out_created_at timestamptz,
  out_plan_id uuid, out_total_deposited numeric, out_withdrawable_balance numeric,
  out_wallet_address text, out_withdrawal_verified boolean, out_verified_deposit boolean,
  out_bonus_spins integer, out_notifications_enabled boolean, out_is_banned boolean,
  out_ton_balance numeric, out_eligible_mnx numeric, out_eligible_ton numeric
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  RETURN QUERY SELECT
    p.id, p.tg_id, p.username, p.first_name, p.last_name, p.photo_url,
    p.balance, p.mining_power, p.energy, p.max_energy, p.last_mine_at,
    p.total_mined, p.referral_code, p.referred_by, p.daily_streak,
    p.last_daily_claim, p.last_spin_at, p.spin_count, p.created_at, p.plan_id,
    p.total_deposited, p.withdrawable_balance, p.wallet_address,
    p.withdrawal_verified, p.verified_deposit, p.bonus_spins,
    p.notifications_enabled, p.is_banned, p.ton_balance, p.eligible_mnx,
    p.eligible_ton
  FROM public.profiles p
  WHERE p.id = p_profile_id AND p.tg_id = p_tg_id;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.get_my_profile(uuid, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_profile(uuid, bigint) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_my_deposit_verifications(p_profile_id uuid, p_tg_id bigint)
RETURNS TABLE (
  out_id uuid, out_profile_id uuid, out_tx_hash text, out_token text,
  out_amount numeric, out_status text, out_receiving_address text,
  out_verified_at timestamptz, out_credited boolean, out_created_at timestamptz,
  out_plan_id uuid, out_on_chain_tx_hash text, out_sender_address text,
  out_failure_reason text
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.profiles pp WHERE pp.id = p_profile_id AND pp.tg_id = p_tg_id) THEN RETURN; END IF;
  RETURN QUERY SELECT
    d.id, d.profile_id, d.tx_hash, d.token, d.amount, d.status,
    d.receiving_address, d.verified_at, d.credited, d.created_at,
    d.plan_id, d.on_chain_tx_hash, d.sender_address, d.failure_reason
  FROM public.deposit_verifications d
  WHERE d.profile_id = p_profile_id ORDER BY d.created_at DESC;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.get_my_deposit_verifications(uuid, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_deposit_verifications(uuid, bigint) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_my_deposit_referral_bonuses(p_profile_id uuid, p_tg_id bigint)
RETURNS TABLE (
  out_id uuid, out_deposit_tx_hash text, out_referrer_id uuid, out_referred_id uuid,
  out_deposit_amount numeric, out_bonus_amount numeric, out_created_at timestamptz
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.profiles pp WHERE pp.id = p_profile_id AND pp.tg_id = p_tg_id) THEN RETURN; END IF;
  RETURN QUERY SELECT
    b.id, b.deposit_tx_hash, b.referrer_id, b.referred_id, b.deposit_amount,
    b.bonus_amount, b.created_at
  FROM public.deposit_referral_bonuses b
  WHERE b.referrer_id = p_profile_id ORDER BY b.created_at DESC;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.get_my_deposit_referral_bonuses(uuid, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_deposit_referral_bonuses(uuid, bigint) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_my_referrals(p_profile_id uuid, p_tg_id bigint)
RETURNS TABLE (
  out_id uuid, out_referrer_id uuid, out_referred_id uuid, out_bonus_paid boolean,
  out_created_at timestamptz, out_referred_username text, out_referred_first_name text,
  out_referred_last_name text, out_referred_verified_deposit boolean
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.profiles pp WHERE pp.id = p_profile_id AND pp.tg_id = p_tg_id) THEN RETURN; END IF;
  RETURN QUERY
    SELECT r.id, r.referrer_id, r.referred_id, r.bonus_paid, r.created_at,
           rp.username, rp.first_name, rp.last_name, rp.verified_deposit
    FROM public.referrals r
    LEFT JOIN public.profiles rp ON rp.id = r.referred_id
    WHERE r.referrer_id = p_profile_id
    ORDER BY r.created_at DESC;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.get_my_referrals(uuid, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_referrals(uuid, bigint) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_my_support_messages(p_profile_id uuid, p_tg_id bigint)
RETURNS TABLE (
  out_id uuid, out_subject text, out_message text, out_status text,
  out_admin_reply text, out_replied_at timestamptz, out_created_at timestamptz
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.profiles pp WHERE pp.id = p_profile_id AND pp.tg_id = p_tg_id) THEN RETURN; END IF;
  RETURN QUERY
    SELECT s.id, s.subject, s.message, s.status, s.admin_reply, s.replied_at, s.created_at
    FROM public.support_messages s
    WHERE s.profile_id = p_profile_id AND s.status <> 'deleted'
    ORDER BY s.created_at DESC LIMIT 50;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.get_my_support_messages(uuid, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_support_messages(uuid, bigint) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.submit_support_message(
  p_profile_id uuid, p_tg_id bigint, p_subject text, p_message text
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE v_id uuid;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.profiles pp WHERE pp.id = p_profile_id AND pp.tg_id = p_tg_id) THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;
  IF btrim(COALESCE(p_message, '')) = '' THEN
    RETURN jsonb_build_object('error', 'Message is required');
  END IF;
  INSERT INTO public.support_messages (profile_id, tg_id, subject, message, status)
  VALUES (p_profile_id, p_tg_id, COALESCE(NULLIF(btrim(p_subject), ''), 'Support Request'), btrim(p_message), 'open')
  RETURNING id INTO v_id;
  RETURN jsonb_build_object('id', v_id);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.submit_support_message(uuid, bigint, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_support_message(uuid, bigint, text, text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_my_swap_transactions(p_profile_id uuid, p_tg_id bigint)
RETURNS TABLE (
  out_id uuid, out_profile_id uuid, out_direction text, out_amount_in numeric,
  out_amount_out numeric, out_fee numeric, out_rate numeric, out_status text,
  out_created_at timestamptz
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.profiles pp WHERE pp.id = p_profile_id AND pp.tg_id = p_tg_id) THEN RETURN; END IF;
  RETURN QUERY SELECT
    s.id, s.profile_id, s.direction, s.amount_in, s.amount_out, s.fee, s.rate,
    s.status, s.created_at
  FROM public.swap_transactions s
  WHERE s.profile_id = p_profile_id ORDER BY s.created_at DESC LIMIT 50;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.get_my_swap_transactions(uuid, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_swap_transactions(uuid, bigint) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_my_task_completions(p_profile_id uuid, p_tg_id bigint)
RETURNS TABLE (out_id uuid, out_profile_id uuid, out_task_id uuid, out_completed_at timestamptz, out_verified_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.profiles pp WHERE pp.id = p_profile_id AND pp.tg_id = p_tg_id) THEN RETURN; END IF;
  RETURN QUERY SELECT t.id, t.profile_id, t.task_id, t.completed_at, t.verified_at
  FROM public.task_completions t WHERE t.profile_id = p_profile_id;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.get_my_task_completions(uuid, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_task_completions(uuid, bigint) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_my_user_plans(p_profile_id uuid, p_tg_id bigint)
RETURNS TABLE (
  out_id uuid, out_profile_id uuid, out_plan_id uuid, out_amount_paid numeric,
  out_mining_rate numeric, out_started_at timestamptz, out_expires_at timestamptz,
  out_is_active boolean, out_created_at timestamptz
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.profiles pp WHERE pp.id = p_profile_id AND pp.tg_id = p_tg_id) THEN RETURN; END IF;
  RETURN QUERY SELECT
    u.id, u.profile_id, u.plan_id, u.amount_paid, u.mining_rate, u.started_at,
    u.expires_at, u.is_active, u.created_at
  FROM public.user_plans u
  WHERE u.profile_id = p_profile_id AND u.is_active = true
  ORDER BY u.created_at DESC;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.get_my_user_plans(uuid, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_user_plans(uuid, bigint) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_my_wallet_connection(p_profile_id uuid, p_tg_id bigint)
RETURNS TABLE (out_id uuid, out_profile_id uuid, out_wallet_address text, out_wallet_type text, out_connected_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.profiles pp WHERE pp.id = p_profile_id AND pp.tg_id = p_tg_id) THEN RETURN; END IF;
  RETURN QUERY SELECT w.id, w.profile_id, w.wallet_address, w.wallet_type, w.connected_at
  FROM public.wallet_connections w
  WHERE w.profile_id = p_profile_id ORDER BY w.connected_at DESC;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.get_my_wallet_connection(uuid, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_wallet_connection(uuid, bigint) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_my_withdrawal_requests(p_profile_id uuid, p_tg_id bigint)
RETURNS TABLE (
  out_id uuid, out_profile_id uuid, out_amount numeric, out_wallet_address text,
  out_token text, out_status text, out_admin_note text, out_processed_at timestamptz,
  out_tx_hash text, out_created_at timestamptz
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.profiles pp WHERE pp.id = p_profile_id AND pp.tg_id = p_tg_id) THEN RETURN; END IF;
  RETURN QUERY SELECT
    w.id, w.profile_id, w.amount, w.wallet_address, w.token, w.status,
    w.admin_note, w.processed_at, w.tx_hash, w.created_at
  FROM public.withdrawal_requests w
  WHERE w.profile_id = p_profile_id ORDER BY w.created_at DESC;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.get_my_withdrawal_requests(uuid, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_withdrawal_requests(uuid, bigint) TO anon, authenticated;

-- ===========================================================================
-- 2. Lock down direct SELECT on private tables
-- ===========================================================================

DROP POLICY IF EXISTS "anon_select_profiles" ON public.profiles;
REVOKE SELECT ON public.profiles FROM anon;
REVOKE SELECT ON public.profiles FROM authenticated;
GRANT SELECT ON public.profiles TO service_role;

DROP POLICY IF EXISTS "anon_select_deposit_verifications" ON public.deposit_verifications;
REVOKE SELECT ON public.deposit_verifications FROM anon;
REVOKE SELECT ON public.deposit_verifications FROM authenticated;
GRANT SELECT ON public.deposit_verifications TO service_role;

DROP POLICY IF EXISTS "anon_select_deposit_referral_bonuses" ON public.deposit_referral_bonuses;
REVOKE SELECT ON public.deposit_referral_bonuses FROM anon;
REVOKE SELECT ON public.deposit_referral_bonuses FROM authenticated;
GRANT SELECT ON public.deposit_referral_bonuses TO service_role;

DROP POLICY IF EXISTS "anon_select_referrals" ON public.referrals;
REVOKE SELECT ON public.referrals FROM anon;
REVOKE SELECT ON public.referrals FROM authenticated;
GRANT SELECT ON public.referrals TO service_role;

DROP POLICY IF EXISTS "anon_select_support_messages" ON public.support_messages;
REVOKE SELECT ON public.support_messages FROM anon;
REVOKE SELECT ON public.support_messages FROM authenticated;
GRANT SELECT ON public.support_messages TO service_role;

DROP POLICY IF EXISTS "select_own_swaps" ON public.swap_transactions;
DROP POLICY IF EXISTS "insert_swap_via_function" ON public.swap_transactions;
REVOKE SELECT ON public.swap_transactions FROM anon;
REVOKE SELECT ON public.swap_transactions FROM authenticated;
REVOKE INSERT ON public.swap_transactions FROM anon;
REVOKE INSERT ON public.swap_transactions FROM authenticated;
GRANT SELECT ON public.swap_transactions TO service_role;

DROP POLICY IF EXISTS "anon_select_task_completions" ON public.task_completions;
REVOKE SELECT ON public.task_completions FROM anon;
REVOKE SELECT ON public.task_completions FROM authenticated;
GRANT SELECT ON public.task_completions TO service_role;

DROP POLICY IF EXISTS "anon_select_user_plans" ON public.user_plans;
REVOKE SELECT ON public.user_plans FROM anon;
REVOKE SELECT ON public.user_plans FROM authenticated;
GRANT SELECT ON public.user_plans TO service_role;

DROP POLICY IF EXISTS "anon_select_wallet_connections" ON public.wallet_connections;
REVOKE SELECT ON public.wallet_connections FROM anon;
REVOKE SELECT ON public.wallet_connections FROM authenticated;
GRANT SELECT ON public.wallet_connections TO service_role;

DROP POLICY IF EXISTS "anon_select_withdrawal_requests" ON public.withdrawal_requests;
REVOKE SELECT ON public.withdrawal_requests FROM anon;
REVOKE SELECT ON public.withdrawal_requests FROM authenticated;
GRANT SELECT ON public.withdrawal_requests TO service_role;
