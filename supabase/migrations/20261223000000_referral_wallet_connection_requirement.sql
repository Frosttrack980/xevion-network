/*
# Add Referral Wallet Connection Requirement Admin Setting

1. Purpose
- Introduces an admin-configurable `Referral Wallet Connection Requirement` setting
  (default OFF) stored in `public.referral_settings`.
- OFF (`false`): Preserves existing referral behavior — referrals count immediately
  when a user joins through a referral link.
- ON (`true`): A referral counts only after the referred user successfully connects
  a wallet for the first time. Only then does the referral appear in Referral History
  and count toward referral stats, referral-related tasks (`referral_count`,
  `referral_deposit_count`), referral rewards (`credit_verified_deposit`), and
  Admin referral counts.

2. First-Time Wallet Connection Tracking
- Adds `first_wallet_connected_at timestamptz` to `public.profiles`.
- Backfills existing profiles that already have a wallet connected or recorded
  wallet/deposit/withdrawal wallet activity.
- Sets `first_wallet_connected_at` once when a wallet connects for the first time
  (via trigger `enforce_wallet_mining_anchor()` and `connect_wallet(...)`), and
  preserves it permanently even if the user later disconnects their wallet.

3. Modified Functions
- `public.enforce_wallet_mining_anchor()`
- `public.connect_wallet(uuid, text, bigint)`
- `public.get_my_referrals(uuid, bigint)`
- `public.get_referral_stats(uuid, bigint)`
- `public.complete_task(uuid, uuid, bigint, uuid)`
- `public.credit_verified_deposit(uuid, text, text, numeric, text, bigint, uuid, text)`
- `public.admin_list_users(text, text, text, integer, integer)`

4. Security
- `public.referral_settings` has RLS enabled and all privileges revoked from
  `PUBLIC, anon, authenticated` (service_role only).
- All RPCs preserve `SECURITY DEFINER`, `SET search_path TO 'public'`, and
  `service_role`-only execution grants.
*/

-- ============================================================
-- 1. Referral Settings Table (singleton id = 1, default OFF)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.referral_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  wallet_connection_required boolean NOT NULL DEFAULT false,
  updated_at timestamptz DEFAULT now(),
  updated_by text
);

INSERT INTO public.referral_settings (id, wallet_connection_required, updated_by)
VALUES (1, false, 'system')
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.referral_settings ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE public.referral_settings FROM PUBLIC, anon, authenticated;
GRANT ALL PRIVILEGES ON TABLE public.referral_settings TO service_role;

-- ============================================================
-- 2. Track first-time wallet connection permanently on profiles
-- ============================================================
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS first_wallet_connected_at timestamptz DEFAULT NULL;

UPDATE public.profiles p
SET first_wallet_connected_at = COALESCE(p.last_mine_at, p.created_at, now())
WHERE p.first_wallet_connected_at IS NULL
  AND (
    (p.wallet_address IS NOT NULL AND btrim(p.wallet_address) <> '')
    OR EXISTS (
      SELECT 1
      FROM public.wallet_connections wc
      WHERE wc.profile_id = p.id
    )
    OR EXISTS (
      SELECT 1
      FROM public.deposit_verifications d
      WHERE d.profile_id = p.id
        AND d.sender_address IS NOT NULL
        AND btrim(d.sender_address) <> ''
    )
    OR EXISTS (
      SELECT 1
      FROM public.withdrawal_requests wr
      WHERE wr.profile_id = p.id
    )
  );

-- Update mining/wallet trigger to also anchor first_wallet_connected_at on first wallet connection
-- and preserve it forever even after disconnect.
CREATE OR REPLACE FUNCTION public.enforce_wallet_mining_anchor()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.wallet_address IS NULL OR btrim(NEW.wallet_address) = '' THEN
    NEW.wallet_address := NULL;
    NEW.last_mine_at := NULL;
    IF TG_OP = 'UPDATE' AND OLD.first_wallet_connected_at IS NOT NULL THEN
      NEW.first_wallet_connected_at := COALESCE(NEW.first_wallet_connected_at, OLD.first_wallet_connected_at);
    END IF;
  ELSE
    IF TG_OP = 'INSERT' THEN
      NEW.last_mine_at := now();
      NEW.first_wallet_connected_at := COALESCE(NEW.first_wallet_connected_at, now());
    ELSE
      IF OLD.wallet_address IS NULL OR btrim(OLD.wallet_address) = '' THEN
        NEW.last_mine_at := now();
      END IF;
      NEW.first_wallet_connected_at := COALESCE(OLD.first_wallet_connected_at, NEW.first_wallet_connected_at, now());
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.enforce_wallet_mining_anchor() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_enforce_wallet_mining_anchor ON public.profiles;
CREATE TRIGGER trg_enforce_wallet_mining_anchor
  BEFORE INSERT OR UPDATE OF wallet_address, last_mine_at, first_wallet_connected_at
  ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_wallet_mining_anchor();

-- ============================================================
-- 3. Update connect_wallet to record first_wallet_connected_at
-- ============================================================
CREATE OR REPLACE FUNCTION public.connect_wallet(p_profile_id uuid, p_wallet_address text, p_tg_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_wallet_address text := lower(btrim(p_wallet_address));
  v_profile RECORD;
  v_existing_profile_id uuid;
  v_free_plan_id uuid;
  v_now timestamptz := now();
BEGIN
  IF p_wallet_address IS NULL OR btrim(p_wallet_address) = '' THEN
    RETURN jsonb_build_object('error', 'INVALID_WALLET', 'message', 'Wallet address is required');
  END IF;

  SELECT * INTO v_profile
  FROM public.profiles
  WHERE id = p_profile_id AND tg_id = p_tg_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'PROFILE_NOT_FOUND');
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(v_wallet_address, 0));

  SELECT id INTO v_existing_profile_id
  FROM public.profiles
  WHERE lower(btrim(wallet_address)) = v_wallet_address
    AND id <> p_profile_id
  LIMIT 1;

  IF v_existing_profile_id IS NOT NULL THEN
    RETURN jsonb_build_object(
      'error', 'WALLET_ALREADY_CONNECTED',
      'message', 'This wallet is already connected to another account'
    );
  END IF;

  -- Only accrue if switching directly between two active connected wallets;
  -- never retroactively credit any disconnected gap.
  IF v_profile.wallet_address IS NOT NULL
     AND btrim(v_profile.wallet_address) <> ''
     AND lower(btrim(v_profile.wallet_address)) <> v_wallet_address THEN
    PERFORM public.accrue_mining_earnings(p_profile_id);
    SELECT * INTO v_profile FROM public.profiles WHERE id = p_profile_id;
  END IF;

  IF v_profile.plan_id IS NULL THEN
    SELECT id INTO v_free_plan_id
    FROM public.investment_plans
    WHERE sort_order = 0 AND is_active = true
    LIMIT 1;
  END IF;

  UPDATE public.profiles
  SET wallet_address = v_wallet_address,
      first_wallet_connected_at = COALESCE(v_profile.first_wallet_connected_at, v_now),
      last_mine_at = CASE
        WHEN v_profile.wallet_address IS NOT NULL
         AND lower(btrim(v_profile.wallet_address)) = v_wallet_address
         AND v_profile.last_mine_at IS NOT NULL
        THEN v_profile.last_mine_at
        ELSE v_now
      END,
      plan_id = COALESCE(v_profile.plan_id, v_free_plan_id)
  WHERE id = p_profile_id
  RETURNING * INTO v_profile;

  INSERT INTO public.wallet_connections (profile_id, wallet_address, wallet_type)
  VALUES (p_profile_id, v_wallet_address, 'ton')
  ON CONFLICT (profile_id)
  DO UPDATE SET wallet_address = EXCLUDED.wallet_address,
                wallet_type = EXCLUDED.wallet_type,
                connected_at = now();

  RETURN jsonb_build_object(
    'success', true,
    'wallet_address', v_profile.wallet_address,
    'first_wallet_connected_at', v_profile.first_wallet_connected_at,
    'last_mine_at', v_profile.last_mine_at,
    'balance', v_profile.balance,
    'total_mined', v_profile.total_mined,
    'withdrawable_balance', v_profile.withdrawable_balance,
    'eligible_mnx', v_profile.eligible_mnx
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.connect_wallet(uuid, text, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.connect_wallet(uuid, text, bigint) TO service_role;

-- ============================================================
-- 4. Update get_my_referrals to respect wallet_connection_required
-- ============================================================
DROP FUNCTION IF EXISTS public.get_my_referrals(uuid, bigint);

CREATE FUNCTION public.get_my_referrals(p_profile_id uuid, p_tg_id bigint)
RETURNS TABLE(
  out_id uuid,
  out_referrer_id uuid,
  out_referred_id uuid,
  out_bonus_paid boolean,
  out_created_at timestamp with time zone,
  out_referred_username text,
  out_referred_first_name text,
  out_referred_last_name text,
  out_referred_verified_deposit boolean,
  out_referred_wallet_address text,
  out_referred_total_deposited numeric,
  out_referred_has_confirmed_deposit boolean,
  out_referred_first_wallet_connected_at timestamp with time zone
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_wallet_required boolean := false;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.profiles pp WHERE pp.id = p_profile_id AND pp.tg_id = p_tg_id) THEN
    RETURN;
  END IF;

  SELECT COALESCE((SELECT rs.wallet_connection_required FROM public.referral_settings rs WHERE rs.id = 1), false)
  INTO v_wallet_required;

  RETURN QUERY
  SELECT
    r.id,
    r.referrer_id,
    r.referred_id,
    r.bonus_paid,
    r.created_at,
    rp.username,
    rp.first_name,
    rp.last_name,
    rp.verified_deposit,
    rp.wallet_address,
    rp.total_deposited,
    EXISTS (
      SELECT 1
      FROM public.deposit_verifications d
      WHERE d.profile_id = r.referred_id
        AND d.status = 'confirmed'
        AND d.credited = true
        AND d.amount > 0
    ) AS has_confirmed_deposit,
    rp.first_wallet_connected_at
  FROM public.referrals r
  LEFT JOIN public.profiles rp ON rp.id = r.referred_id
  WHERE r.referrer_id = p_profile_id
    AND (
      NOT v_wallet_required
      OR rp.first_wallet_connected_at IS NOT NULL
      OR (rp.wallet_address IS NOT NULL AND btrim(rp.wallet_address) <> '')
    )
  ORDER BY r.created_at DESC;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_my_referrals(uuid, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_referrals(uuid, bigint) TO service_role;

-- ============================================================
-- 5. Update get_referral_stats to respect wallet_connection_required
-- ============================================================
DROP FUNCTION IF EXISTS public.get_referral_stats(uuid, bigint);

CREATE FUNCTION public.get_referral_stats(p_profile_id uuid, p_tg_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_wallet_required boolean := false;
  v_total_referrals integer;
  v_active_referrals integer;
  v_total_earnings numeric;
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = p_profile_id AND tg_id = p_tg_id
  ) THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  SELECT COALESCE((SELECT rs.wallet_connection_required FROM public.referral_settings rs WHERE rs.id = 1), false)
  INTO v_wallet_required;

  IF v_wallet_required THEN
    -- ON: Only count referrals after the referred user connected a wallet for the first time
    SELECT count(*) INTO v_total_referrals
    FROM public.referrals r
    JOIN public.profiles referred_profile ON referred_profile.id = r.referred_id
    WHERE r.referrer_id = p_profile_id
      AND (
        referred_profile.first_wallet_connected_at IS NOT NULL
        OR (referred_profile.wallet_address IS NOT NULL AND btrim(referred_profile.wallet_address) <> '')
      );

    SELECT count(DISTINCT r.referred_id) INTO v_active_referrals
    FROM public.referrals r
    JOIN public.profiles referred_profile ON referred_profile.id = r.referred_id
    WHERE r.referrer_id = p_profile_id
      AND (
        referred_profile.first_wallet_connected_at IS NOT NULL
        OR (referred_profile.wallet_address IS NOT NULL AND btrim(referred_profile.wallet_address) <> '')
      )
      AND EXISTS (
        SELECT 1
        FROM public.deposit_verifications d
        WHERE d.profile_id = r.referred_id
          AND d.status = 'confirmed'
          AND d.credited = true
          AND d.amount > 0
      );
  ELSE
    -- OFF: Preserve existing referral logic (count all referrals immediately on join)
    SELECT count(*) INTO v_total_referrals
    FROM public.referrals r
    WHERE r.referrer_id = p_profile_id;

    SELECT count(DISTINCT r.referred_id) INTO v_active_referrals
    FROM public.referrals r
    JOIN public.profiles referred_profile ON referred_profile.id = r.referred_id
    WHERE r.referrer_id = p_profile_id
      AND referred_profile.wallet_address IS NOT NULL
      AND btrim(referred_profile.wallet_address) <> ''
      AND EXISTS (
        SELECT 1
        FROM public.deposit_verifications d
        WHERE d.profile_id = r.referred_id
          AND d.status = 'confirmed'
          AND d.credited = true
          AND d.amount > 0
      );
  END IF;

  SELECT COALESCE(sum(amount), 0) INTO v_total_earnings
  FROM public.transactions
  WHERE profile_id = p_profile_id AND type = 'referral';

  RETURN jsonb_build_object(
    'total_referrals', v_total_referrals,
    'active_referrals', v_active_referrals,
    'total_earnings', v_total_earnings
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_referral_stats(uuid, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_referral_stats(uuid, bigint) TO service_role;

-- ============================================================
-- 6. Update complete_task to enforce wallet_connection_required on referral tasks
-- ============================================================
CREATE OR REPLACE FUNCTION public.complete_task(
  p_profile_id uuid,
  p_task_id uuid,
  p_tg_id bigint,
  p_verification_token uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_task public.tasks%ROWTYPE;
  v_token public.task_verification_tokens%ROWTYPE;
  v_required_count integer;
  v_total_referrals integer;
  v_qualified_referrals integer;
  v_completed_swaps integer;
  v_reward_currency text;
  v_wallet_required boolean := false;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = p_profile_id AND tg_id = p_tg_id
  ) THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  SELECT * INTO v_task
  FROM public.tasks
  WHERE id = p_task_id AND is_active = true
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Task not found');
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.task_completions
    WHERE profile_id = p_profile_id
      AND task_id = p_task_id
      AND (v_task.verification_type IS DISTINCT FROM 'channel_join_request' OR channel_id = v_task.verification_channel_id)
  ) THEN
    RETURN jsonb_build_object('error', 'Already completed');
  END IF;

  IF v_task.verification_type IN ('channel_join', 'channel_join_request') THEN
    IF p_verification_token IS NULL THEN
      RETURN jsonb_build_object('error', 'Channel verification required');
    END IF;

    SELECT * INTO v_token
    FROM public.task_verification_tokens
    WHERE id = p_verification_token
      AND profile_id = p_profile_id
      AND task_id = p_task_id
      AND tg_id = p_tg_id
      AND used = false
      AND created_at > now() - interval '5 minutes'
    FOR UPDATE;

    IF NOT FOUND THEN
      RETURN jsonb_build_object('error', 'Invalid or expired verification token');
    END IF;

    UPDATE public.task_verification_tokens
    SET used = true
    WHERE id = p_verification_token;

  ELSIF v_task.verification_type = 'first_deposit' THEN
    IF NOT EXISTS (
      SELECT 1
      FROM public.deposit_verifications
      WHERE profile_id = p_profile_id
        AND status = 'confirmed'
        AND credited = true
        AND amount > 0
    ) THEN
      RETURN jsonb_build_object('error', 'Complete and verify a deposit first');
    END IF;

  ELSIF v_task.verification_type = 'first_withdrawal' THEN
    IF NOT EXISTS (
      SELECT 1
      FROM public.withdrawal_requests
      WHERE profile_id = p_profile_id
        AND status = 'paid'
    ) THEN
      RETURN jsonb_build_object('error', 'Complete a successful withdrawal first');
    END IF;

  ELSIF v_task.verification_type = 'referral_count' THEN
    v_required_count := GREATEST(COALESCE(v_task.verification_requirement, 1), 1);

    SELECT COALESCE((SELECT rs.wallet_connection_required FROM public.referral_settings rs WHERE rs.id = 1), false)
    INTO v_wallet_required;

    SELECT count(DISTINCT r.referred_id)::integer
    INTO v_total_referrals
    FROM public.referrals r
    INNER JOIN public.profiles referred_profile
      ON referred_profile.id = r.referred_id
    WHERE r.referrer_id = p_profile_id
      AND r.referred_id <> p_profile_id
      AND (
        NOT v_wallet_required
        OR referred_profile.first_wallet_connected_at IS NOT NULL
        OR (referred_profile.wallet_address IS NOT NULL AND btrim(referred_profile.wallet_address) <> '')
      );

    IF v_total_referrals < v_required_count THEN
      RETURN jsonb_build_object(
        'error', format(
          'You need %s referrals to unlock this reward (%s/%s completed)',
          v_required_count,
          v_total_referrals,
          v_required_count
        ),
        'referrals_count', v_total_referrals,
        'required_referrals', v_required_count
      );
    END IF;

  ELSIF v_task.verification_type = 'referral_deposit_count' THEN
    v_required_count := GREATEST(COALESCE(v_task.verification_requirement, 1), 1);

    SELECT COALESCE((SELECT rs.wallet_connection_required FROM public.referral_settings rs WHERE rs.id = 1), false)
    INTO v_wallet_required;

    SELECT count(DISTINCT r.referred_id)::integer
    INTO v_qualified_referrals
    FROM public.referrals r
    INNER JOIN public.profiles referred_profile
      ON referred_profile.id = r.referred_id
    WHERE r.referrer_id = p_profile_id
      AND r.referred_id <> p_profile_id
      AND (
        NOT v_wallet_required
        OR referred_profile.first_wallet_connected_at IS NOT NULL
        OR (referred_profile.wallet_address IS NOT NULL AND btrim(referred_profile.wallet_address) <> '')
      )
      AND EXISTS (
        SELECT 1
        FROM public.deposit_verifications d
        WHERE d.profile_id = referred_profile.id
          AND d.status = 'confirmed'
          AND d.credited = true
          AND d.amount > 0
      );

    IF v_qualified_referrals < v_required_count THEN
      RETURN jsonb_build_object(
        'error', format(
          'You need %s qualified referrals who complete a verified deposit (%s/%s completed)',
          v_required_count,
          v_qualified_referrals,
          v_required_count
        ),
        'qualified_referrals', v_qualified_referrals,
        'required_referrals', v_required_count
      );
    END IF;

  ELSIF v_task.verification_type = 'swap_count' THEN
    v_required_count := GREATEST(COALESCE(v_task.verification_requirement, 1), 1);

    SELECT count(*)::integer
    INTO v_completed_swaps
    FROM public.swap_transactions
    WHERE profile_id = p_profile_id
      AND status = 'completed';

    IF v_completed_swaps < v_required_count THEN
      RETURN jsonb_build_object(
        'error', format(
          'Complete %s swaps to unlock this reward (%s/%s completed)',
          v_required_count,
          v_completed_swaps,
          v_required_count
        ),
        'completed_swaps', v_completed_swaps,
        'required_swaps', v_required_count
      );
    END IF;

  ELSIF v_task.verification_type IS NOT NULL THEN
    RETURN jsonb_build_object('error', 'Unsupported task verification type');
  END IF;

  v_reward_currency := CASE
    WHEN upper(COALESCE(v_task.reward_currency, 'AVX')) = 'TON' THEN 'TON'
    ELSE 'AVX'
  END;

  INSERT INTO public.task_completions (profile_id, task_id, verified_at, channel_id, reward, reward_currency)
  VALUES (
    p_profile_id,
    p_task_id,
    CASE WHEN v_task.verification_type IS NOT NULL THEN now() ELSE NULL END,
    CASE WHEN v_task.verification_type = 'channel_join_request' THEN v_task.verification_channel_id ELSE NULL END,
    v_task.reward,
    v_reward_currency
  );

  IF v_reward_currency = 'TON' THEN
    UPDATE public.profiles
    SET ton_balance = ton_balance + v_task.reward,
        eligible_ton = eligible_ton + v_task.reward
    WHERE id = p_profile_id;

    INSERT INTO public.transactions (profile_id, type, amount, status, description, token)
    VALUES (p_profile_id, 'task', v_task.reward, 'completed', 'Task: ' || v_task.title, 'TON');
  ELSE
    UPDATE public.profiles
    SET balance = balance + v_task.reward,
        withdrawable_balance = withdrawable_balance + v_task.reward,
        eligible_mnx = eligible_mnx + v_task.reward
    WHERE id = p_profile_id;

    INSERT INTO public.transactions (profile_id, type, amount, status, description, token)
    VALUES (p_profile_id, 'task', v_task.reward, 'completed', 'Task: ' || v_task.title, 'AVX');
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'reward', v_task.reward,
    'reward_currency', v_reward_currency
  );
EXCEPTION
  WHEN unique_violation THEN
    RETURN jsonb_build_object('error', 'Already completed');
END;
$function$;

REVOKE ALL ON FUNCTION public.complete_task(uuid, uuid, bigint, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_task(uuid, uuid, bigint, uuid) TO service_role;

-- ============================================================
-- 7. Update credit_verified_deposit to gate 15% referral reward when enabled
-- ============================================================
CREATE OR REPLACE FUNCTION public.credit_verified_deposit(
  p_profile_id uuid,
  p_tx_hash text,
  p_token text,
  p_amount numeric,
  p_receiving_address text,
  p_tg_id bigint DEFAULT NULL::bigint,
  p_plan_id uuid DEFAULT NULL::uuid,
  p_on_chain_tx_hash text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_profile RECORD;
  v_plan RECORD;
  v_current_plan RECORD;
  v_existing RECORD;
  v_referrer RECORD;
  v_referrer_id uuid;
  v_referral RECORD;
  v_referred_profile RECORD;
  v_referral_bonus numeric;
  v_bonus_exists RECORD;
  v_expires_at timestamptz;
  v_deposit_event_key text;
  v_referral_event_key text;
  v_deposit_title text;
  v_deposit_message text;
  v_referral_title text;
  v_referral_message text;
  v_referred_display text;
  v_referrer_tg_id bigint;
  v_plan_name text;
  v_wallet_required boolean := false;
BEGIN
  SELECT * INTO v_profile
  FROM public.profiles
  WHERE id = p_profile_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  IF p_tg_id IS NOT NULL AND v_profile.tg_id != p_tg_id THEN
    RETURN jsonb_build_object('error', 'Access denied');
  END IF;

  IF p_token <> 'TON' OR p_amount IS NULL OR p_amount <= 0 THEN
    RETURN jsonb_build_object('error', 'Invalid deposit');
  END IF;

  SELECT * INTO v_existing
  FROM public.deposit_verifications
  WHERE profile_id = p_profile_id AND tx_hash = p_tx_hash
  FOR UPDATE;

  IF NOT FOUND AND p_on_chain_tx_hash IS NOT NULL THEN
    SELECT * INTO v_existing
    FROM public.deposit_verifications
    WHERE on_chain_tx_hash = p_on_chain_tx_hash
    FOR UPDATE;

    IF FOUND THEN
      IF v_existing.credited THEN
        RETURN jsonb_build_object('error', 'ALREADY_CREDITED', 'message', 'This transaction has already been credited');
      END IF;
      RETURN jsonb_build_object('error', 'ALREADY_PROCESSING', 'message', 'This transaction is already being processed');
    END IF;
  END IF;

  IF FOUND AND v_existing.credited THEN
    RETURN jsonb_build_object('error', 'ALREADY_CREDITED', 'message', 'This transaction has already been credited');
  END IF;

  IF p_plan_id IS NOT NULL THEN
    SELECT * INTO v_plan
    FROM public.investment_plans
    WHERE id = p_plan_id AND is_active = true;

    IF NOT FOUND THEN
      RETURN jsonb_build_object('error', 'Plan not found');
    END IF;

    IF v_profile.plan_id IS NOT NULL THEN
      SELECT * INTO v_current_plan
      FROM public.investment_plans
      WHERE id = v_profile.plan_id;

      IF FOUND AND v_plan.price <= v_current_plan.price THEN
        RETURN jsonb_build_object(
          'error', 'PLAN_DOWNGRADE_BLOCKED',
          'message', 'You can only upgrade to a higher mining plan.'
        );
      END IF;
    END IF;

    IF p_amount < v_plan.price THEN
      RETURN jsonb_build_object(
        'error', 'PLAN_AMOUNT_TOO_LOW',
        'message', 'The deposit amount is below the selected plan price.'
      );
    END IF;

    v_plan_name := v_plan.name;
  END IF;

  IF p_amount < 5 THEN
    IF v_existing.id IS NOT NULL THEN
      UPDATE public.deposit_verifications
      SET status = 'failed', verified_at = now(), credited = false, failure_reason = 'Below minimum deposit'
      WHERE id = v_existing.id;
    ELSE
      INSERT INTO public.deposit_verifications (
        profile_id, tx_hash, token, amount, status, receiving_address, verified_at, credited, plan_id
      ) VALUES (
        p_profile_id, p_tx_hash, p_token, p_amount, 'failed', p_receiving_address, now(), false, p_plan_id
      );
    END IF;

    RETURN jsonb_build_object(
      'error', 'DEPOSIT_BELOW_MINIMUM',
      'message', 'Minimum deposit is 5 TON. Deposits below 5 TON are not credited.',
      'minimum', 5
    );
  END IF;

  IF v_existing.id IS NOT NULL THEN
    UPDATE public.deposit_verifications
    SET status = 'confirmed',
        verified_at = now(),
        credited = true,
        plan_id = p_plan_id,
        on_chain_tx_hash = p_on_chain_tx_hash,
        failure_reason = NULL
    WHERE id = v_existing.id;
  ELSE
    INSERT INTO public.deposit_verifications (
      profile_id, tx_hash, token, amount, status, receiving_address, verified_at, credited, plan_id, on_chain_tx_hash
    ) VALUES (
      p_profile_id, p_tx_hash, p_token, p_amount, 'confirmed', p_receiving_address, now(), true, p_plan_id, p_on_chain_tx_hash
    );
  END IF;

  v_deposit_event_key := 'deposit:' || p_tx_hash || ':confirmed';

  IF p_plan_id IS NULL THEN
    UPDATE public.profiles
    SET total_deposited = total_deposited + p_amount,
        verified_deposit = true,
        ton_balance = ton_balance + p_amount
    WHERE id = p_profile_id;

    INSERT INTO public.transactions (profile_id, type, amount, status, description, tx_hash, token)
    VALUES (p_profile_id, 'deposit', p_amount, 'completed', 'Verified TON deposit', p_tx_hash, p_token);

    v_deposit_title := 'Deposit Confirmed';
    v_deposit_message := 'Your deposit of ' || trim(to_char(p_amount, '999999990.0000')) || ' TON has been verified on the TON blockchain and credited to your balance.';
  ELSE
    -- Lock in any accrued mining earnings at the previous plan rate before upgrading plan_id.
    PERFORM public.accrue_mining_earnings(p_profile_id);

    IF COALESCE(v_plan.duration_days, 0) > 0 THEN
      v_expires_at := now() + (v_plan.duration_days || ' days')::interval;
    ELSE
      v_expires_at := NULL;
    END IF;

    UPDATE public.profiles
    SET total_deposited = total_deposited + p_amount,
        verified_deposit = true,
        plan_id = p_plan_id
    WHERE id = p_profile_id;

    UPDATE public.user_plans
    SET is_active = false
    WHERE profile_id = p_profile_id
      AND is_active = true;

    INSERT INTO public.user_plans (profile_id, plan_id, amount_paid, mining_rate, expires_at, is_active)
    VALUES (p_profile_id, p_plan_id, v_plan.price, v_plan.mining_rate, v_expires_at, true);

    INSERT INTO public.transactions (profile_id, type, amount, status, description, tx_hash, token)
    VALUES (p_profile_id, 'plan', p_amount, 'completed', 'Mining plan purchase: ' || v_plan_name, p_tx_hash, p_token);

    v_deposit_title := 'Mining Plan Activated';
    v_deposit_message := 'Your ' || v_plan_name || ' mining plan is active and mining has started.';
  END IF;

  INSERT INTO public.notifications (profile_id, title, message, type, delivery_channel, event_key)
  VALUES (p_profile_id, v_deposit_title, v_deposit_message, 'success', 'both', v_deposit_event_key)
  ON CONFLICT (event_key) WHERE event_key IS NOT NULL DO NOTHING;

  SELECT * INTO v_referral
  FROM public.referrals
  WHERE referred_id = p_profile_id
  LIMIT 1;

  IF FOUND THEN
    SELECT COALESCE((SELECT rs.wallet_connection_required FROM public.referral_settings rs WHERE rs.id = 1), false)
    INTO v_wallet_required;

    SELECT username, first_name, first_wallet_connected_at, wallet_address
    INTO v_referred_profile
    FROM public.profiles
    WHERE id = p_profile_id;

    IF NOT v_wallet_required
       OR v_referred_profile.first_wallet_connected_at IS NOT NULL
       OR (v_referred_profile.wallet_address IS NOT NULL AND btrim(v_referred_profile.wallet_address) <> '') THEN

      SELECT * INTO v_bonus_exists
      FROM public.deposit_referral_bonuses
      WHERE deposit_tx_hash = p_tx_hash;

      IF NOT FOUND THEN
        SELECT * INTO v_referrer
        FROM public.profiles
        WHERE id = v_referral.referrer_id
        FOR UPDATE;

        IF FOUND THEN
          v_referral_bonus := p_amount * 0.15;

          -- Referral bonus is earned income: it is withdrawable by the referrer.
          UPDATE public.profiles
          SET ton_balance = ton_balance + v_referral_bonus,
              eligible_ton = eligible_ton + v_referral_bonus
          WHERE id = v_referrer.id;

          INSERT INTO public.transactions (profile_id, type, amount, status, description, token)
          VALUES (v_referrer.id, 'referral', v_referral_bonus, 'completed', '15% referral bonus from deposit', 'TON');

          INSERT INTO public.deposit_referral_bonuses (deposit_tx_hash, referrer_id, referred_id, deposit_amount, bonus_amount)
          VALUES (p_tx_hash, v_referrer.id, p_profile_id, p_amount, v_referral_bonus);

          UPDATE public.referrals
          SET bonus_paid = true
          WHERE id = v_referral.id;

          v_referral_event_key := 'referral:' || p_tx_hash || ':bonus';
          v_referrer_id := v_referrer.id;
          v_referrer_tg_id := v_referrer.tg_id;

          IF v_referred_profile.username IS NOT NULL AND btrim(v_referred_profile.username) <> '' THEN
            v_referred_display := '@' || v_referred_profile.username;
          ELSIF v_referred_profile.first_name IS NOT NULL AND btrim(v_referred_profile.first_name) <> '' THEN
            v_referred_display := v_referred_profile.first_name;
          ELSE
            v_referred_display := 'Your referral';
          END IF;

          v_referral_title := 'Referral Reward Credited';
          v_referral_message := v_referred_display || ' made an eligible deposit and your 15% referral reward of ' || trim(to_char(v_referral_bonus, '999999990.0000')) || ' TON has been credited to your balance.';

          INSERT INTO public.notifications (profile_id, title, message, type, delivery_channel, event_key)
          VALUES (v_referrer.id, v_referral_title, v_referral_message, 'reward', 'both', v_referral_event_key)
          ON CONFLICT (event_key) WHERE event_key IS NOT NULL DO NOTHING;
        END IF;
      END IF;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'amount', p_amount,
    'token', p_token,
    'plan', v_plan_name,
    'deposit_event_key', v_deposit_event_key,
    'deposit_title', v_deposit_title,
    'deposit_message', v_deposit_message,
    'notification_tg_id', v_profile.tg_id,
    'referral_event_key', v_referral_event_key,
    'referral_title', v_referral_title,
    'referral_message', v_referral_message,
    'notification_profile_id', v_referrer_id,
    'notification_referrer_tg_id', CASE WHEN v_referrer_tg_id IS NOT NULL THEN v_referrer_tg_id ELSE NULL END,
    'bonus_amount', CASE WHEN v_referral_bonus IS NOT NULL THEN v_referral_bonus ELSE NULL END
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.credit_verified_deposit(uuid, text, text, numeric, text, bigint, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.credit_verified_deposit(uuid, text, text, numeric, text, bigint, uuid, text) TO service_role;

-- ============================================================
-- 8. Update admin_list_users so Admin user referral counts honor setting
-- ============================================================
CREATE OR REPLACE FUNCTION public.admin_list_users(
  p_search text DEFAULT NULL,
  p_sort text DEFAULT 'newest',
  p_direction text DEFAULT 'desc',
  p_limit integer DEFAULT 200,
  p_offset integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  WITH params AS (
    SELECT
      NULLIF(btrim(p_search), '') AS term,
      '%' || replace(replace(replace(NULLIF(btrim(p_search), ''), '\', '\\'), '%', '\%'), '_', '\_') || '%' AS pattern,
      COALESCE((SELECT rs.wallet_connection_required FROM public.referral_settings rs WHERE rs.id = 1), false) AS wallet_required
  ),
  filtered AS (
    SELECT
      p.*,
      (
        SELECT count(*)
        FROM public.referrals r
        LEFT JOIN public.profiles rp ON rp.id = r.referred_id
        WHERE r.referrer_id = p.id
          AND (
            NOT params.wallet_required
            OR rp.first_wallet_connected_at IS NOT NULL
            OR (rp.wallet_address IS NOT NULL AND btrim(rp.wallet_address) <> '')
          )
      ) AS referral_count
    FROM public.profiles p
    CROSS JOIN params
    WHERE params.term IS NULL
      OR p.username ILIKE params.pattern
      OR p.first_name ILIKE params.pattern
      OR p.referral_code ILIKE params.pattern
      OR (params.term ~ '^[0-9]{1,18}$' AND p.tg_id = params.term::bigint)
  ),
  sort_keyed AS (
    SELECT
      f.*,
      CASE p_sort
        WHEN 'referrals' THEN f.referral_count::numeric
        WHEN 'mnx' THEN COALESCE(f.balance, 0)
        WHEN 'ton' THEN COALESCE(f.ton_balance, 0)
        ELSE extract(epoch FROM f.created_at)
      END AS sort_value
    FROM filtered f
  ),
  ordered AS (
    SELECT s.*
    FROM sort_keyed s
    ORDER BY
      CASE WHEN p_direction = 'asc' THEN s.sort_value END ASC NULLS LAST,
      CASE WHEN p_direction IS DISTINCT FROM 'asc' THEN s.sort_value END DESC NULLS LAST,
      s.created_at DESC,
      s.id ASC
  ),
  page AS (
    SELECT o.*
    FROM ordered o
    OFFSET GREATEST(COALESCE(p_offset, 0), 0)
    LIMIT LEAST(GREATEST(COALESCE(p_limit, 200), 1), 200)
  )
  SELECT jsonb_build_object(
    'total', (SELECT count(*) FROM filtered),
    'users', COALESCE((
      SELECT jsonb_agg(
        (to_jsonb(pg) - 'sort_value')
        || jsonb_build_object(
          'plan_name', (SELECT ip.name FROM public.investment_plans ip WHERE ip.id = pg.plan_id),
          'referrer', (
            SELECT jsonb_build_object('id', rp.id, 'username', rp.username, 'first_name', rp.first_name, 'tg_id', rp.tg_id)
            FROM public.profiles rp WHERE rp.id = pg.referred_by
          )
        )
      )
      FROM page pg
    ), '[]'::jsonb)
  );
$$;

REVOKE ALL ON FUNCTION public.admin_list_users(text, text, text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_users(text, text, text, integer, integer) TO service_role;
